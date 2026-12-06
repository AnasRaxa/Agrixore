"""Fit the disease-head temperature on held-out field-style photos and report calibration before and after.

The training notebook did not save validation logits, so the shipped manifest uses temperature 1.0 (raw softmax,
which is overconfident). This script fits one temperature on half of a labelled photo set that the model never saw
(split by a hash of the file name) and reports on the other half, using the crop-restricted softmax exactly as the
app does (the farmer picked the right crop).

Layout: <photos>/<group>/<class_id>/*.jpg where class_id is a manifest class id (e.g. maize_common_rust).
Folders whose name is not a class id are ignored.

Usage:
    python -I ml/scripts/calibrate_disease.py --model apps/web/public/models/v1 --photos <dir> --out ml/reports/calibration [--write]
With --write the fitted temperature is stored in manifest.json.

--exclude-fit <class_id> (repeatable) leaves a class out of the fit, not out of the report. Use it for a class the
model gets confidently wrong on these photos (v4: cotton_leaf_curl_virus). Temperature scaling assumes the model
ranks classes reasonably; one systematically wrong class would otherwise push the temperature up for every class
(cotton alone wanted T=10). Such classes are flagged `fieldCheck: "weak"` in the manifest instead.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))  # also works with python -I
from crop_head import ece, softmax, to_tensor  # noqa: E402  same preprocessing and helpers

THRESHOLDS = {"confident": 0.8, "possible": 0.5}  # packages/shared CONFIDENCE_THRESHOLDS


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", type=pathlib.Path, required=True)
    ap.add_argument("--photos", type=pathlib.Path, required=True)
    ap.add_argument("--out", type=pathlib.Path, required=True)
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--exclude-fit", action="append", default=[])
    a = ap.parse_args()
    man_path = a.model / "manifest.json"
    man = json.loads(man_path.read_text(encoding="utf-8"))
    sess = ort.InferenceSession(str(a.model / man["modelFile"]), providers=["CPUExecutionProvider"])
    out_name = (man.get("outputs") or {}).get("logits", sess.get_outputs()[0].name)
    classes = {c["id"]: c for c in man["classes"]}

    rows = []  # (crop-restricted logits, true index within the crop, half, class id)
    for f in sorted(a.photos.rglob("*.jpg")):
        cid = f.parent.name
        if cid not in classes:
            continue
        crop = classes[cid]["crop"]
        allowed = [c for c in man["classes"] if c["crop"] == crop]
        try:
            im = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
        except Exception:  # noqa: BLE001
            continue
        z = sess.run([out_name], {sess.get_inputs()[0].name: to_tensor(im, man["input"])})[0][0]
        half = int(hashlib.sha1(f.name.encode()).hexdigest(), 16) % 2
        rows.append((np.array([z[c["index"]] for c in allowed]), [c["id"] for c in allowed].index(cid), half, cid))
    print(f"{len(rows)} labelled photos")

    def stats(sel, t):
        conf, corr, conf80 = [], [], []
        for z, y, _, _ in sel:
            p = softmax(z[None], t)[0]
            conf.append(p.max()); corr.append(p.argmax() == y)
        conf, corr = np.array(conf), np.array(corr)
        hi = conf >= THRESHOLDS["confident"]
        return {"n": len(sel), "accuracy": float(corr.mean()), "ece": ece(conf, corr),
                "shownConfident": float(hi.mean()), "rightWhenConfident": float(corr[hi].mean()) if hi.any() else None}

    fit_rows = [r for r in rows if r[2] == 0 and r[3] not in a.exclude_fit]
    eval_rows = [r for r in rows if r[2] == 1]
    # Each photo has its own crop-restricted class count, so fit by pooling the NLL per photo.
    best = (1.0, np.inf)
    for t in np.exp(np.linspace(np.log(0.5), np.log(10), 300)):
        nll = -np.mean([np.log(max(softmax(z[None], t)[0][y], 1e-12)) for z, y, _, _ in fit_rows])
        if nll < best[1]:
            best = (float(t), nll)
    T = round(best[0], 3)
    res = {"temperature": T, "fitPhotos": len(fit_rows), "evalPhotos": len(eval_rows), "excludedFromFit": a.exclude_fit,
           "before": stats(eval_rows, 1.0), "after": stats(eval_rows, T)}
    for cid in sorted({r[3] for r in eval_rows}):
        sel = [r for r in eval_rows if r[3] == cid]
        res[f"class:{cid}"] = {"before": stats(sel, 1.0), "after": stats(sel, T)}
    kept = [r for r in eval_rows if r[3] not in a.exclude_fit]
    if a.exclude_fit:
        res["withoutExcluded"] = {"before": stats(kept, 1.0), "after": stats(kept, T)}
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "calibration.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    print(json.dumps(res, indent=1))
    if a.write:
        man["temperature"] = T
        man["calibration"] = {"method": "temperature scaling, crop-restricted softmax", "fitPhotos": len(fit_rows),
                              "excludedFromFit": a.exclude_fit, "report": "ml/reports/field-test/README.md"}
        man_path.write_text(json.dumps(man, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("wrote temperature", T, "to", man_path)


if __name__ == "__main__":
    main()
