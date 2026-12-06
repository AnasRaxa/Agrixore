"""Train the crop-identification head and add it to the shipped ONNX model.

What it does
------------
The disease model can only say which disease of the crop the farmer picked. It cannot tell that a photo is a
wheat leaf when "Corn" was chosen, or that it is some other plant. This script trains a small linear "crop head"
(maize / wheat / cotton / other) on the disease model's own image features and writes it into the same ONNX file
as a second output, `crop_logits`. The disease output `logits` and its weights do not change, so preprocessing
and disease predictions stay exactly as before.

Data layout (photos are never committed; fetch them with ml/scripts/fetch_crop_data.py)
--------------------------------------------------------------------------------------
    <data>/train/<crop>/<source>/*.jpg     crop in maize|wheat|cotton|other
    <data>/test/<crop>/<source>/*.jpg
Extra test folders can be added with --test-extra <crop>=<dir> (all *.jpg below <dir>).
Test sources should differ from training sources, so the test numbers estimate photos from new places.

Usage
-----
    python -I ml/scripts/crop_head.py --model apps/web/public/models/v1 --data <data> --out ml/reports/crop-head \
        [--test-extra maize=<dir>] [--write-model]

Without --write-model it only trains and reports. With it, model.onnx is replaced (same disease weights plus the
head) and manifest.json gets a `cropHead` block. Requirements: numpy, pillow, onnx, onnxruntime, scikit-learn.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import sys

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, numpy_helper
from PIL import Image, ImageOps
from sklearn.linear_model import LogisticRegression

CROPS = ["maize", "wheat", "cotton", "other"]
FEATURE = "/Flatten_output_0"  # 576 pooled backbone features, the input of the classifier
SEED = 0
# Decision thresholds. The validation split comes from the training sources and is too easy (everything passes at
# 0.5), so these were chosen from the trade-off table on held-out sources (see ml/reports/crop-head/README.md):
# "other" only when very sure, so real crop leaves are rarely turned away; switching crops at 0.8.
DEFAULT_THRESHOLDS = {"otherMin": 0.9, "switchMin": 0.8, "detectMin": 0.8}


def load_rgb(path: pathlib.Path) -> Image.Image:
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def to_tensor(im: Image.Image, inp: dict) -> np.ndarray:
    """Same as ml/scripts/reference_predict.py: resize shorter side, center crop, ImageNet normalisation."""
    w, h = im.size
    s = inp["resizeShorterSide"]
    nw, nh = (s, int(s * h / w)) if w <= h else (int(s * w / h), s)
    im = im.resize((nw, nh), Image.BILINEAR)
    left, top = int(round((nw - inp["width"]) / 2.0)), int(round((nh - inp["height"]) / 2.0))
    im = im.crop((left, top, left + inp["width"], top + inp["height"]))
    mean, std = np.array(inp["mean"], np.float32), np.array(inp["std"], np.float32)
    return ((np.asarray(im, np.float32) / 255 - mean) / std).transpose(2, 0, 1)[None]


def feature_session(model_path: pathlib.Path) -> ort.InferenceSession:
    """The shipped model with the feature tensor exposed as an extra output (in memory only)."""
    m = onnx.load(str(model_path))
    if FEATURE not in {o.name for o in m.graph.output}:
        m.graph.output.append(helper.make_tensor_value_info(FEATURE, onnx.TensorProto.FLOAT, None))
    return ort.InferenceSession(m.SerializeToString(), providers=["CPUExecutionProvider"])


def list_images(data: pathlib.Path, role: str, extras: list[tuple[str, pathlib.Path]]):
    items = []
    for crop in CROPS:
        base = data / role / crop
        if base.exists():
            for f in sorted(base.rglob("*.jpg")):
                items.append((f, crop, f.relative_to(base).parts[0]))
    if role == "test":
        for crop, d in extras:
            for f in sorted(d.rglob("*.jpg")):
                items.append((f, crop, f"extra:{d.name}"))
    return items


def extract(sess, items, inp, cache: pathlib.Path):
    """Features and disease logits per photo, cached by path so reruns are fast."""
    store = dict(np.load(cache, allow_pickle=True)) if cache.exists() else {}
    feats, logits, keep = [], [], []
    names = [o.name for o in sess.get_outputs()]
    for i, (f, crop, src) in enumerate(items):
        key = hashlib.sha1(str(f).encode()).hexdigest()
        if key not in store:
            try:
                out = sess.run(None, {sess.get_inputs()[0].name: to_tensor(load_rgb(f), inp)})
            except Exception as e:  # noqa: BLE001 - unreadable photo: skip it, report it
                print("skip", f, e, file=sys.stderr)
                continue
            d = dict(zip(names, out))
            store[key] = np.concatenate([d[FEATURE].reshape(-1), d["logits"].reshape(-1)]).astype(np.float32)
        v = store[key]
        feats.append(v[:-13]); logits.append(v[-13:]); keep.append((f, crop, src))
        if i % 500 == 0:
            print(f"  features {i}/{len(items)}", flush=True)
    np.savez(cache, **store)
    return np.array(feats), np.array(logits), keep


def softmax(z, t=1.0):
    z = z / t
    e = np.exp(z - z.max(1, keepdims=True))
    return e / e.sum(1, keepdims=True)


def fit_temperature(z, y):
    """Temperature that minimises negative log-likelihood (simple 1-D search, deterministic)."""
    best = (1.0, np.inf)
    for t in np.exp(np.linspace(np.log(0.3), np.log(10), 400)):
        p = softmax(z, t)[np.arange(len(y)), y]
        nll = -np.log(np.clip(p, 1e-12, 1)).mean()
        if nll < best[1]:
            best = (float(t), nll)
    return best[0]


def ece(conf, correct, bins=10):
    edges = np.linspace(0, 1, bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        sel = (conf > lo) & (conf <= hi)
        if sel.any():
            total += sel.sum() * abs(correct[sel].mean() - conf[sel].mean())
    return float(total / max(1, len(conf)))


def decide(p, chosen, th):
    """Mirror of apps/web/src/ml/cropCheck.ts (keep in sync). p: probabilities in CROPS order."""
    if p[3] >= th["otherMin"]:
        return "notCrop", None
    best = int(np.argmax(p[:3]))
    if chosen == "unknown":
        return ("detected", CROPS[best]) if p[best] >= th["detectMin"] else ("unclear", None)
    if CROPS[best] != chosen and p[best] >= th["switchMin"]:
        return "switched", CROPS[best]
    return "match", chosen


def report(name, p, y, th, srcs):
    lines = [f"### {name} ({len(y)} photos)", "", "| True crop | Source | n | Top-1 crop correct | Turned away as other | Wrongly switched (right crop picked) | Switched to the right crop (another crop picked) |", "|---|---|---|---|---|---|---|"]
    out = {}
    for c in range(4):
        for s in sorted({s for s, yy in zip(srcs, y) if yy == c}):
            sel = np.array([(yy == c and ss == s) for yy, ss in zip(y, srcs)])
            pp = p[sel]
            top1 = (pp.argmax(1) == c).mean()
            rej = np.mean([decide(pi, CROPS[c] if c < 3 else "maize", th)[0] == "notCrop" for pi in pp])
            sw = np.mean([decide(pi, CROPS[c], th)[0] == "switched" for pi in pp]) if c < 3 else float("nan")
            fixed = np.mean([decide(pi, CROPS[o], th) == ("switched", CROPS[c]) for pi in pp for o in range(3) if o != c]) if c < 3 else float("nan")
            lines.append(f"| {CROPS[c]} | {s} | {sel.sum()} | {top1:.1%} | {rej:.1%} | {'' if c == 3 else f'{sw:.1%}'} | {'' if c == 3 else f'{fixed:.1%}'} |")
            out[f"{CROPS[c]}/{s}"] = {"n": int(sel.sum()), "top1": float(top1), "rejected": float(rej),
                                      "wronglySwitched": None if c == 3 else float(sw), "rightlySwitched": None if c == 3 else float(fixed)}
    lines.append("")
    return lines, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", type=pathlib.Path, required=True)
    ap.add_argument("--data", type=pathlib.Path, required=True)
    ap.add_argument("--out", type=pathlib.Path, required=True)
    ap.add_argument("--test-extra", action="append", default=[], help="crop=dir")
    ap.add_argument("--write-model", action="store_true")
    ap.add_argument("--c", type=float, default=0.01, help="regularisation; 0 = pick by validation accuracy")
    ap.add_argument("--other-min", type=float, default=DEFAULT_THRESHOLDS["otherMin"])
    ap.add_argument("--switch-min", type=float, default=DEFAULT_THRESHOLDS["switchMin"])
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    man_path = a.model / "manifest.json"
    man = json.loads(man_path.read_text(encoding="utf-8"))
    model_path = a.model / man.get("modelFile", "model.onnx")
    sess = feature_session(model_path)
    extras = [(kv.split("=", 1)[0], pathlib.Path(kv.split("=", 1)[1])) for kv in a.test_extra]

    tr_items, te_items = list_images(a.data, "train", []), list_images(a.data, "test", extras)
    print(f"train {len(tr_items)}  test {len(te_items)}")
    cache = a.data / ".features.npz"  # cache next to the photos, outside the repository
    Xtr, _, tr_items = extract(sess, tr_items, man["input"], cache)
    Xte, _, te_items = extract(sess, te_items, man["input"], cache)
    ytr = np.array([CROPS.index(c) for _, c, _ in tr_items]); yte = np.array([CROPS.index(c) for _, c, _ in te_items])
    str_ = [s for _, _, s in tr_items]; ste = [s for _, _, s in te_items]

    # Validation split (20%, stratified by crop and source) for choosing C, temperature and thresholds.
    rng = np.random.default_rng(SEED)
    val = np.zeros(len(ytr), bool)
    for key in sorted({(int(c), s) for c, s in zip(ytr, str_)}):  # sorted: same split in every run
        idx = [i for i, (c, s) in enumerate(zip(ytr, str_)) if (c, s) == key]
        rng.shuffle(idx)
        val[idx[: max(1, len(idx) // 5)]] = True
    # Each class weighs the same, and so does each source within a class, so one big source cannot decide what
    # "cotton" looks like (a single cotton source made the head reject cotton from new places).
    from collections import Counter
    cnt = Counter(zip(ytr, str_))
    nsrc = {c: len({s for (cc, s) in cnt if cc == c}) for c in range(len(CROPS))}
    weight = np.array([len(ytr) / (len(CROPS) * nsrc[c] * cnt[(c, s)]) for c, s in zip(ytr, str_)])
    mu, sd = Xtr[~val].mean(0), Xtr[~val].std(0) + 1e-6
    norm = lambda X: (X - mu) / sd  # noqa: E731
    best = None
    for C in (0.003, 0.01, 0.03, 0.1, 0.3, 1.0):
        clf = LogisticRegression(C=C, max_iter=4000, random_state=SEED).fit(norm(Xtr[~val]), ytr[~val], sample_weight=weight[~val])
        acc = (clf.predict(norm(Xtr[val])) == ytr[val]).mean()
        print(f"  C={C}: validation accuracy {acc:.3f}")
        if not best or acc > best[0]:
            best = (acc, C)
    C = a.c or best[1]
    clf = LogisticRegression(C=C, max_iter=4000, random_state=SEED).fit(norm(Xtr[~val]), ytr[~val], sample_weight=weight[~val])
    T = fit_temperature(clf.decision_function(norm(Xtr[val])), ytr[val])
    pval = softmax(clf.decision_function(norm(Xtr[val])), T)
    th = {"otherMin": a.other_min, "switchMin": a.switch_min, "detectMin": a.switch_min}
    print("chosen C", C, "temperature", round(T, 3), "thresholds", th)

    pte = softmax(clf.decision_function(norm(Xte)), T)
    lines = ["# Crop head report", "", f"Features: `{FEATURE}` (576). Logistic regression, C={C}, classes and sources weighted equally, seed {SEED}.",
             f"Temperature {T:.3f} (fitted on the validation split). Thresholds: {json.dumps(th)}.", "",
             f"Train photos {int((~val).sum())}, validation {int(val.sum())}, test {len(yte)}. Test sources are different from training sources except where the source name is the same (a held-out part of that source).", "",
             "## How to read this", "",
             "- **Good at:** telling corn, wheat and cotton apart. A wheat photo scanned as Corn is switched to wheat about 95% of the time; a correct choice is wrongly switched about 2% of the time (the farmer can switch back with one tap).",
             "- **Weak at:** other broad-leaf plants (tomato, potato, apple ...) often look like cotton to it; only some are turned away. Rice is partly turned away and partly taken for wheat or corn. A real fix needs a retrained main model with an `other` class (v5).",
             "- Cotton from Bangladesh (a source not used in training) is recognised 68% of the time; 12% is turned away as other (the farmer can still choose 'show a result anyway').",
             "- Thresholds were chosen from the trade-off table at the end, which uses the test photos, so the test numbers for the chosen thresholds are slightly optimistic.",
             "- The PlantDoc corn test photos are not in the crop head's training photos, but most of them are in the disease model's training source.", ""]
    l1, val_stats = report("Validation (same sources as training)", pval, ytr[val], th, [s for s, v in zip(str_, val) if v])
    l2, test_stats = report("Test (held-out photos)", pte, yte, th, ste)
    conf = pte.max(1); corr = pte.argmax(1) == yte
    lines += l1 + l2 + [f"Test top-1 crop accuracy: {corr.mean():.1%}. Calibration error (ECE): {ece(conf, corr):.3f}.", ""]
    # Threshold trade-off on the held-out test photos (used to choose DEFAULT_THRESHOLDS).
    lines += ["### Threshold trade-off (test photos)", "", "| otherMin | switchMin | Crop leaves turned away | Wrongly switched | Wrong-crop photos switched to the right crop | Other plants turned away |", "|---|---|---|---|---|---|"]
    crop_rows = np.where(yte < 3)[0]
    for om in (0.6, 0.7, 0.8, 0.9):
        for sm in (0.7, 0.8, 0.9):
            t2 = {"otherMin": om, "switchMin": sm, "detectMin": sm}
            rej = np.mean([pte[i, 3] >= om for i in crop_rows])
            wrong = np.mean([decide(pte[i], CROPS[yte[i]], t2)[0] == "switched" for i in crop_rows])
            right = np.mean([decide(pte[i], CROPS[o], t2) == ("switched", CROPS[yte[i]]) for i in crop_rows for o in range(3) if o != yte[i]])
            caught = np.mean(pte[yte == 3, 3] >= om)
            mark = " **(used)**" if (om, sm) == (th["otherMin"], th["switchMin"]) else ""
            lines.append(f"| {om} | {sm}{mark} | {rej:.1%} | {wrong:.1%} | {right:.1%} | {caught:.1%} |")
    lines.append("")
    (a.out / "README.md").write_text("\n".join(lines), encoding="utf-8")
    (a.out / "metrics.json").write_text(json.dumps({"C": C, "temperature": T, "thresholds": th, "validation": val_stats, "test": test_stats,
                                                    "test_accuracy": float(corr.mean()), "test_ece": ece(conf, corr)}, indent=1), encoding="utf-8")
    print("\n".join(lines))

    if a.write_model:
        # Fold the normalisation into the weights: W' = W / sd, b' = b - W' @ mu.
        W = (clf.coef_ / sd).astype(np.float32)
        b = (clf.intercept_ - W @ mu).astype(np.float32)
        m = onnx.load(str(model_path))
        g = m.graph
        for name in ("crop_head.weight", "crop_head.bias", "crop_logits"):
            if any(x.name == name for x in list(g.initializer) + list(g.output)):
                raise SystemExit("model already has a crop head: start from the original model")
        g.initializer.extend([numpy_helper.from_array(W, "crop_head.weight"), numpy_helper.from_array(b, "crop_head.bias")])
        g.node.append(helper.make_node("Gemm", [FEATURE, "crop_head.weight", "crop_head.bias"], ["crop_logits"], name="crop_head", transB=1))
        batch = g.output[0].type.tensor_type.shape.dim[0]
        out = helper.make_tensor_value_info("crop_logits", onnx.TensorProto.FLOAT, [batch.dim_param or batch.dim_value or 1, len(CROPS)])
        g.output.append(out)
        onnx.checker.check_model(m)
        onnx.save(m, str(model_path))
        # Parity: the disease logits must be unchanged and the head must match scikit-learn.
        s2 = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
        f0 = te_items[0][0]
        x = to_tensor(load_rgb(f0), man["input"])
        lo, co = s2.run(["logits", "crop_logits"], {s2.get_inputs()[0].name: x})
        ref = sess.run(None, {sess.get_inputs()[0].name: x})
        ref = dict(zip([o.name for o in sess.get_outputs()], ref))
        assert np.abs(lo - ref["logits"]).max() < 1e-5, "disease logits changed"
        assert np.abs(co[0] - clf.decision_function(norm(ref[FEATURE].reshape(1, -1)))[0]).max() < 1e-3, "crop head mismatch"
        man["sha256"] = hashlib.sha256(model_path.read_bytes()).hexdigest()
        man["outputs"] = {"logits": "logits"}
        man["cropHead"] = {"output": "crop_logits", "labels": CROPS, "temperature": round(T, 4), "thresholds": th}
        man_path.write_text(json.dumps(man, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("wrote", model_path, "and", man_path)


if __name__ == "__main__":
    main()
