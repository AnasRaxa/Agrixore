"""Download labelled field-style TEST photos (never use them for training) from public Hugging Face datasets via the datasets-server API.
Output: OUT/<group>/<our_label>/<n>.jpg and OUT/sources.json. Keep the photos outside the repository (never commit them)."""
import json, pathlib, sys, time, urllib.parse, urllib.request

OUT = pathlib.Path(sys.argv[1])
UA = {"User-Agent": "leaf-model-sanity-test/0.1"}
API = "https://datasets-server.huggingface.co"

# (dataset, config, source label index, source label name, group, our label, max images)
PLANTDOC = "Project-AgML/plant_doc_classification"
PD_NAMES = ['Apple Scab Leaf', 'Apple leaf', 'Apple rust leaf', 'Bell_pepper leaf', 'Bell_pepper leaf spot', 'Blueberry leaf', 'Cherry leaf', 'Corn Gray leaf spot', 'Corn leaf blight', 'Corn rust leaf', 'Peach leaf', 'Potato leaf early blight', 'Potato leaf late blight', 'Raspberry leaf', 'Soyabean leaf', 'Squash Powdery mildew leaf', 'Strawberry leaf', 'Tomato Early blight leaf', 'Tomato Septoria leaf spot', 'Tomato leaf', 'Tomato leaf bacterial spot', 'Tomato leaf late blight', 'Tomato leaf mosaic virus', 'Tomato leaf yellow virus', 'Tomato mold leaf', 'Tomato two spotted spider mites leaf', 'grape leaf', 'grape leaf black rot']
COTTON_BD = "Project-AgML/cotton_leaf_disease_classification_bangladesh_2"
BD_NAMES = ['Bacterial Blight', 'Curl Virus', 'Healthy Leaf', 'Herbicide Growth Damage', 'Leaf Hopper Jassids', 'Leaf Redding', 'Leaf Variegation']
COTTON_SM = "Project-AgML/cotton_disease_classification"
SM_NAMES = ['Alternaria', 'Bacterial Blight', 'Cercospora', 'Grey Mildew', 'Healthy']
CORN_TRAIN = "Project-AgML/corn_maize_leaf_disease"

JOBS = []
corn_map = {'Corn Gray leaf spot': 'maize_gray_leaf_spot', 'Corn leaf blight': 'maize_blight', 'Corn rust leaf': 'maize_common_rust'}
for i, n in enumerate(PD_NAMES):
    if n in corn_map:
        JOBS.append((PLANTDOC, 'default', i, n, 'plantdoc_corn', corn_map[n], 80))
    else:
        JOBS.append((PLANTDOC, 'default', i, n, 'plantdoc_other_plants', 'other_plant', 5))
bd_map = {'Bacterial Blight': 'cotton_bacterial_blight', 'Curl Virus': 'cotton_leaf_curl_virus', 'Healthy Leaf': 'cotton_healthy'}
for i, n in enumerate(BD_NAMES):
    JOBS.append((COTTON_BD, 'raw', i, n, 'cotton_bd', bd_map.get(n, 'cotton_untaught'), 40))
sm_map = {'Bacterial Blight': 'cotton_bacterial_blight', 'Healthy': 'cotton_healthy'}
for i, n in enumerate(SM_NAMES):
    JOBS.append((COTTON_SM, 'default', i, n, 'cotton_small', sm_map.get(n, 'cotton_untaught'), 30))


def get(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            time.sleep(2 + attempt * 3)


def rows_for(dataset, config, label_idx, limit):
    q = urllib.parse.urlencode({"dataset": dataset, "config": config, "split": "train", "where": f'"label"={label_idx}', "offset": 0, "length": min(limit, 100)})
    return json.loads(get(f"{API}/filter?{q}"))["rows"]


def rows_plain(dataset, config, offset, length):
    q = urllib.parse.urlencode({"dataset": dataset, "config": config, "split": "train", "offset": offset, "length": length})
    return json.loads(get(f"{API}/rows?{q}"))


sources = {}
for dataset, config, idx, name, group, ours, limit in JOBS:
    d = OUT / group / ours
    d.mkdir(parents=True, exist_ok=True)
    try:
        rows = rows_for(dataset, config, idx, limit)
    except Exception as e:  # noqa: BLE001
        print(f"FAIL {dataset} {name}: {e}")
        continue
    saved = 0
    for r in rows[:limit]:
        src = r["row"]["image"]["src"]
        fname = f"{name.replace(' ', '_')}_{r['row_idx']}.jpg"
        try:
            (d / fname).write_bytes(get(src))
            sources[f"{group}/{ours}/{fname}"] = {"dataset": dataset, "label": name}
            saved += 1
        except Exception as e:  # noqa: BLE001
            print(f"  skip {fname}: {e}")
    print(f"{group:22} {ours:26} <- {name:32} {saved}")

# Small in-distribution sample from the corn training source, for preprocessing parity and robustness checks only.
info = rows_plain(CORN_TRAIN, "default", 0, 1)
names = info["features"][1]["type"].get("names") if len(info["features"]) > 1 else None
print("corn training source labels:", names)
d = OUT / "corn_trainsource"
d.mkdir(parents=True, exist_ok=True)
for off in (0, 1000, 2000, 3000):
    try:
        page = rows_plain(CORN_TRAIN, "default", off, 10)
    except Exception as e:  # noqa: BLE001
        print("corn source fail", e)
        continue
    for r in page["rows"]:
        row = r["row"]
        lab = names[row["label"]] if names else str(row.get("label"))
        fname = f"{lab}_{r['row_idx']}.jpg".replace(' ', '_')
        (d / fname).write_bytes(get(row["image"]["src"]))
        sources[f"corn_trainsource/{fname}"] = {"dataset": CORN_TRAIN, "label": lab}

(OUT / "sources.json").write_text(json.dumps(sources, indent=1))
print("total", len(sources))
