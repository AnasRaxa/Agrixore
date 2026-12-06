"""Evaluate the shipped Agrixore model the way the app uses it.

Usage: python -I ml/scripts/field_eval.py <repo_root> <images_dir> <out_json>   (photos: ml/scripts/fetch_field_test.py)

Mirrors:
- photo pre-check: apps/web/src/features/scan/photoCheck.ts (64x64 downscale here uses PIL BOX, the browser's
  drawImage may differ slightly -> approximate)
- preprocessing: ml/scripts/reference_predict.py (Resize shorter side 256 + CenterCrop 224, ImageNet norm)
- post-processing: apps/web/src/ml/worker.ts (softmax over the chosen crop's classes, temperature from manifest)
- result state: packages/shared/src/scanState.ts (confident >= 0.8, possible >= 0.5, healthy, unsure)
"""
import io, json, pathlib, sys, time
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

REPO, IMGS, OUT = (pathlib.Path(a) for a in sys.argv[1:4])
MODEL_DIR = REPO / "apps/web/public/models/v1"
MAN = json.loads((MODEL_DIR / "manifest.json").read_text())
SESS = ort.InferenceSession(str(MODEL_DIR / MAN["modelFile"]), providers=["CPUExecutionProvider"])
INP = MAN["input"]
MEAN, STD = np.array(INP["mean"], np.float32), np.array(INP["std"], np.float32)
CLASSES = MAN["classes"]
CONF, POSS = 0.8, 0.5
PHOTO_T = dict(minMeanLuma=25, maxMeanLuma=235, minStdLuma=10, maxRoughness=32, minPlantFraction=0.1)


# ---------- photo pre-check (port of photoCheck.ts) ----------
def photo_check(im: Image.Image):
    a = np.asarray(im.convert("RGB").resize((64, 64), Image.BOX), np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    y = 0.299 * r + 0.587 * g + 0.114 * b
    mx, mn = a.max(-1), a.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    nz = d > 0
    rm = nz & (mx == r)
    gm = nz & (mx == g) & ~rm
    bm = nz & ~rm & ~gm
    h[rm] = np.fmod((g[rm] - b[rm]) / d[rm], 6)
    h[gm] = (b[gm] - r[gm]) / d[gm] + 2
    h[bm] = (r[bm] - g[bm]) / d[bm] + 4
    h *= 60
    h[h < 0] += 360
    s = np.where(mx == 0, 0, d / np.maximum(mx, 1e-9))
    v = mx / 255
    plant = ((h >= 40) & (h <= 170) & (s >= 0.18) & (v >= 0.2)).mean()
    stats = dict(meanLuma=float(y.mean()), stdLuma=float(y.std()), roughness=float(np.abs(np.diff(y, axis=1)).mean()), plantFraction=float(plant))
    t = PHOTO_T
    if stats["meanLuma"] < t["minMeanLuma"]: return "tooDark", stats
    if stats["meanLuma"] > t["maxMeanLuma"]: return "tooBright", stats
    if stats["stdLuma"] < t["minStdLuma"]: return "blank", stats
    if stats["roughness"] > t["maxRoughness"]: return "noisy", stats
    if stats["plantFraction"] < t["minPlantFraction"]: return "noPlant", stats
    return None, stats


# ---------- model ----------
def to_tensor(im: Image.Image):
    im = im.convert("RGB")
    w, h = im.size
    s = INP["resizeShorterSide"]
    nw, nh = (s, int(s * h / w)) if w <= h else (int(s * w / h), s)
    im = im.resize((nw, nh), Image.BILINEAR)
    left, top = int(round((nw - INP["width"]) / 2.0)), int(round((nh - INP["height"]) / 2.0))
    im = im.crop((left, top, left + INP["width"], top + INP["height"]))
    return ((np.asarray(im, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]


def logits_of(im):
    t0 = time.perf_counter()
    z = SESS.run(None, {SESS.get_inputs()[0].name: to_tensor(im)})[0][0] / MAN["temperature"]
    return z, (time.perf_counter() - t0) * 1000


def predict(z, crop):
    allowed = [c for c in CLASSES if crop == "unknown" or c["crop"] == crop or c["kind"] == "negative"]
    zz = np.array([z[c["index"]] for c in allowed])
    p = np.exp(zz - zz.max()); p /= p.sum()
    order = np.argsort(-p)
    return [(allowed[i]["id"], allowed[i]["kind"], float(p[i])) for i in order[:3]]


def state(top):
    cid, kind, p = top
    if p < POSS: return "unsure"
    if kind == "negative": return "not_a_leaf"
    if kind == "healthy": return "healthy"
    return "confident" if p >= CONF else "possible"


def crop_of(label):
    for c in ("maize", "wheat", "cotton"):
        if label.startswith(c): return c
    return None


def load(p):
    return ImageOps.exif_transpose(Image.open(p)).convert("RGB")


results = {"model": MAN["version"], "temperature": MAN["temperature"], "groups": {}, "synthetic": [], "robustness": {}, "latency_ms": []}

# ---------- real photos ----------
for group_dir in sorted(p for p in IMGS.iterdir() if p.is_dir()):
    rows = []
    files = sorted(group_dir.rglob("*.jpg"))
    for f in files:
        if f.parent != group_dir:
            label = f.parent.name
        else:
            raw = f.stem.rsplit("_", 1)[0].lower()
            label = {"blight": "maize_blight", "common_rust": "maize_common_rust", "gray_leaf_spot": "maize_gray_leaf_spot", "healthy": "maize_healthy"}.get(raw, raw)
        try:
            im = load(f)
        except Exception as e:  # noqa: BLE001
            rows.append({"file": str(f.relative_to(IMGS)), "error": str(e)}); continue
        problem, stats = photo_check(im)
        z, ms = logits_of(im)
        results["latency_ms"].append(ms)
        crop = crop_of(label)
        row = {"file": str(f.relative_to(IMGS)), "label": label, "w": im.size[0], "h": im.size[1], "photoCheck": problem, "stats": stats,
               "all": predict(z, "unknown")}
        if crop:
            row["withCrop"] = predict(z, crop)
        rows.append(row)
    results["groups"][group_dir.name] = rows
    print(f"{group_dir.name}: {len(rows)} photos")

# ---------- synthetic images ----------
rng = np.random.default_rng(0)
def solid(rgb): return Image.new("RGB", (640, 480), rgb)
def gradient(c1, c2):
    t = np.linspace(0, 1, 640)[None, :, None]
    a = (np.array(c1)[None, None] * (1 - t) + np.array(c2)[None, None] * t) * np.ones((480, 1, 1))
    return Image.fromarray(a.astype(np.uint8))
def blobs():
    a = np.zeros((480, 640, 3), np.uint8); a[:] = (60, 140, 50)
    for _ in range(40):
        x, y, r = rng.integers(0, 640), rng.integers(0, 480), rng.integers(5, 25)
        yy, xx = np.ogrid[:480, :640]; a[(xx - x) ** 2 + (yy - y) ** 2 < r * r] = (150, 100, 40)
    return Image.fromarray(a)
SYN = {
    "black": solid((0, 0, 0)), "white": solid((255, 255, 255)), "grey": solid((128, 128, 128)),
    "noise": Image.fromarray(rng.integers(0, 256, (480, 640, 3), dtype=np.uint8)),
    "plain_green": solid((60, 140, 50)), "green_gradient": gradient((20, 80, 20), (150, 200, 90)),
    "green_with_brown_spots": blobs(), "skin_tone": solid((224, 172, 140)), "sky_blue": gradient((120, 170, 230), (200, 225, 250)),
    "brown_soil": gradient((90, 60, 35), (140, 100, 60)), "yellow": solid((220, 200, 40)),
}
for name, im in SYN.items():
    problem, stats = photo_check(im)
    z, _ = logits_of(im)
    results["synthetic"].append({"name": name, "photoCheck": problem, "stats": stats, "all": predict(z, "unknown"),
                                 "maize": predict(z, "maize"), "wheat": predict(z, "wheat"), "cotton": predict(z, "cotton")})

# ---------- robustness on correctly classified, taught-class photos ----------
def jpeg(im, q):
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); b.seek(0); return Image.open(b).convert("RGB")
PERTURB = {
    "rotate_90": lambda im: im.rotate(90, expand=True),
    "flip_lr": lambda im: ImageOps.mirror(im),
    "darker_50pct": lambda im: ImageEnhance.Brightness(im).enhance(0.5),
    "brighter_150pct": lambda im: ImageEnhance.Brightness(im).enhance(1.5),
    "blur_r2": lambda im: im.filter(ImageFilter.GaussianBlur(2)),
    "jpeg_q20": lambda im: jpeg(im, 20),
    "small_320px": lambda im: im.resize((320, int(320 * im.size[1] / im.size[0]))),
    "zoom_out_pad": lambda im: ImageOps.pad(im, (int(im.size[0] * 1.6), int(im.size[1] * 1.6)), color=(120, 110, 90)),
}
pool = []
for g, rows in results["groups"].items():
    for r in rows:
        if "withCrop" in r and r["label"] != "cotton_untaught" and r["withCrop"][0][0] == r["label"]:
            pool.append(r)
pool = pool[:: max(1, len(pool) // 60)][:60]
for name, fn in PERTURB.items():
    same = 0; drop = []
    for r in pool:
        im = fn(load(IMGS / r["file"]))
        z, _ = logits_of(im)
        top = predict(z, crop_of(r["label"]))[0]
        same += top[0] == r["label"]
        drop.append(r["withCrop"][0][2] - (top[2] if top[0] == r["label"] else 0))
    results["robustness"][name] = {"n": len(pool), "still_correct": same, "mean_conf_drop": float(np.mean(drop)) if drop else None}

OUT.write_text(json.dumps(results, indent=1))
print("saved", OUT)
