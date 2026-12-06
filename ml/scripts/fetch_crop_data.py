"""Download photos for the crop-identification head (ml/scripts/crop_head.py). Usage: python -I fetch_crop_data.py <out_dir>

Photos come from public Hugging Face datasets through the datasets-server API (no account needed). They stay
outside the repository: never commit them. Sources and licenses are listed in ml/DATASETS.md.
Layout: <out>/<role>/<crop>/<source>/<label>_<row>.jpg, role train|test, crop maize|wheat|cotton|other.
The shorter side is capped at 512 px. Every saved photo is listed in <out>/sources.json (dataset, label, row).
Random choices use a fixed seed, but a dataset that changes upstream gives a different sample.
Round 2 (--round 2) adds more cotton, rice and maize sources. The Kaggle cotton set (the disease model's own cotton
training source) is added by ml/scripts/add_kaggle_cotton.py."""
import io, json, pathlib, random, sys, threading, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

OUT = pathlib.Path(sys.argv[1]); API = "https://datasets-server.huggingface.co"; UA = {"User-Agent": "leaf-crop-head-data/0.1"}
random.seed(7)

def get(url, tries=4):
    for a in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r: return r.read()
        except Exception:
            if a == tries - 1: raise
            time.sleep(3 + 4 * a)

def page(ds, cfg, where, offset, length):
    q = {"dataset": ds, "config": cfg, "split": "train", "offset": offset, "length": length}
    if where:
        q["where"] = where; return json.loads(get(f"{API}/filter?{urllib.parse.urlencode(q)}"))
    return json.loads(get(f"{API}/rows?{urllib.parse.urlencode(q)}"))

def sample(ds, cfg, where, n):
    """n rows spread over the filtered table: a few pages at random offsets."""
    first = page(ds, cfg, where, 0, 1); total = first.get("num_rows_total", 0)
    if not total: return []
    want = min(n, total); rows = {}; per = min(100, want)
    starts = sorted(random.sample(range(0, max(1, total - per + 1)), k=min(max(1, (want + per - 1) // per * 2), max(1, total - per + 1))))
    for s in starts:
        for r in page(ds, cfg, where, s, per)["rows"]: rows[r["row_idx"]] = r["row"]
        if len(rows) >= want * 1.5: break
    keys = random.sample(sorted(rows), k=min(want, len(rows)))
    return [(k, rows[k]) for k in keys]

JOBS = []  # (dataset, config, where, n, crop, source_tag, label_name, role or 'split:<test_fraction>')
def add(*a): JOBS.append(a)
PV = "Project-AgML/plant_village_classification"
pv_names = json.loads(get(f"{API}/info?dataset={PV}"))["dataset_info"]["default"]["features"]["label"]["names"]
for i, n in enumerate(pv_names):
    if n.startswith("Corn"): add(PV, "default", f'"label"={i}', 50, "maize", "plantvillage", n, "train")
    elif n == "Background_without_leaves": add(PV, "default", f'"label"={i}', 120, "other", "plantvillage_bg", n, "train")
    else: add(PV, "default", f'"label"={i}', 18, "other", "plantvillage", n, "train")
add("Project-AgML/corn_maize_leaf_disease", "default", None, 400, "maize", "corn_maize_src", "mixed", "train")
CP = "Project-AgML/crop_pest_disease_classification"
add(CP, "raw", "\"crop\"='Maize'", 600, "maize", "ccmt_maize", "maize", "split:0.25")
for c in ("Tomato", "Cassava", "Cashew"): add(CP, "raw", f"\"crop\"='{c}'", 150, "other", f"ccmt_{c.lower()}", c, "split:0.25")
WD = "Project-AgML/wheat_disease_detection"
add(WD, "default", "\"split\"='train'", 800, "wheat", "wheat_henan", "train", "train")
add(WD, "default", "\"split\"='test'", 250, "wheat", "wheat_henan", "test", "test")
CL = "Project-AgML/cotton_leaf_disease_classification"
for i in range(5): add(CL, "raw", f'"label"={i}', 150, "cotton", "cotton_ld", str(i), "train")
RW = "Project-AgML/rangeland_weeds_australia"
for i in range(9): add(RW, "default", f'"label"={i}', 35, "other", "deepweeds", str(i), "train")
for i in range(8): add("Project-AgML/rice_disease_classification_bangladesh", "raw", f'"label"={i}', 25, "other", "rice_bd", str(i), "train")
for i in range(6): add("Project-AgML/rice_leaf_disease_classification", "default", f'"label"={i}', 20, "other", "rice_leaf", str(i), "test")
for i in range(11): add("Project-AgML/sugarcane_leaf_disease_classification", "default", f'"label"={i}', 25, "other", "sugarcane", str(i), "split:0.3")
for i in range(7): add("Project-AgML/potato_leaf_disease_classification", "default", f'"label"={i}', 15, "other", "potato_field", str(i), "test")

# Round 2 (added after the first test showed cotton and rice from new places were not recognised).
# Each job has its own seed, so this round does not depend on round 1. Run with: --round 2
JOBS2 = []
for i in range(5): JOBS2.append(("Project-AgML/cotton_disease_classification", "default", f'"label"={i}', 40, "cotton", "cotton_small", str(i), "train"))
for i in range(10): JOBS2.append(("Project-AgML/paddy_disease_classification", "default", f'"label"={i}', 25, "other", "paddy", str(i), "train"))
for i in range(3): JOBS2.append(("Project-AgML/maize_disease_classification", "default", f'"label"={i}', 80, "maize", "maize_kenya", str(i), "split:0.25"))
if "--round" in sys.argv and sys.argv[sys.argv.index("--round") + 1] == "2":
    JOBS = JOBS2

sources, lock = {}, threading.Lock()
def save(task):
    ds, crop, src, label, role, k, row = task
    d = OUT / role / crop / src; d.mkdir(parents=True, exist_ok=True)
    f = d / f"{label.replace(' ', '_').replace('/', '-')}_{k}.jpg"
    if f.exists(): return
    try:
        im = Image.open(io.BytesIO(get(row["image"]["src"]))).convert("RGB")
        s = min(im.size)
        if s > 512: im = im.resize((round(im.size[0] * 512 / s), round(im.size[1] * 512 / s)), Image.BICUBIC)
        im.save(f, quality=92)
        with lock: sources[f.relative_to(OUT).as_posix()] = {"dataset": ds, "label": label, "row": k}
    except Exception as e:
        print("skip", f.name, e, flush=True)

tasks = []
for ds, cfg, where, n, crop, src, label, role in JOBS:
    if JOBS is JOBS2: random.seed(f"{ds}|{where}")
    try: rows = sample(ds, cfg, where, n)
    except Exception as e: print("FAIL", ds, where, e, flush=True); continue
    for k, row in rows:
        r = role
        if role.startswith("split:"): r = "test" if random.random() < float(role[6:]) else "train"
        tasks.append((ds, crop, src, label, r, k, row))
    print(f"listed {src:18} {label[:30]:30} {len(rows)}", flush=True)
print("downloading", len(tasks), flush=True)
with ThreadPoolExecutor(8) as ex:
    for i, _ in enumerate(ex.map(save, tasks)):
        if i % 250 == 0: print("done", i, flush=True)
old = json.loads((OUT / "sources.json").read_text()) if (OUT / "sources.json").exists() else {}
(OUT / "sources.json").write_text(json.dumps({**old, **sources}, indent=1))
print("total", len(sources), flush=True)
