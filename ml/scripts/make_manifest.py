"""Builds apps/web/public/models/v1/manifest.json from the training outputs (class_names.json + model_config.json).

Usage: python ml/scripts/make_manifest.py [--reports ml/reports/model-v4] [--out apps/web/public/models/v1]

The training notebook names classes corn_* / cotton_curl_virus; the app uses maize_* / cotton_leaf_curl_virus.
That renaming lives here (APP_IDS) so the ONNX file never has to change. Class ORDER must stay exactly as trained.

Values added later by other scripts are kept when the manifest is rebuilt: `temperature` and `calibration`
(ml/scripts/calibrate_disease.py), `outputs` and `cropHead` (ml/scripts/crop_head.py).
"""
import argparse, hashlib, json, pathlib

APP_IDS = {
    "corn_blight": ("maize_blight", "maize", "disease"),
    "corn_common_rust": ("maize_common_rust", "maize", "disease"),
    "corn_gray_leaf_spot": ("maize_gray_leaf_spot", "maize", "disease"),
    "corn_healthy": ("maize_healthy", "maize", "healthy"),
    "cotton_bacterial_blight": ("cotton_bacterial_blight", "cotton", "disease"),
    "cotton_curl_virus": ("cotton_leaf_curl_virus", "cotton", "virus"),
    "cotton_fusarium_wilt": ("cotton_fusarium_wilt", "cotton", "disease"),
    "cotton_healthy": ("cotton_healthy", "cotton", "healthy"),
    "wheat_brown_rust": ("wheat_brown_rust", "wheat", "disease"),
    "wheat_healthy": ("wheat_healthy", "wheat", "healthy"),
    "wheat_mildew": ("wheat_mildew", "wheat", "disease"),
    "wheat_septoria": ("wheat_septoria", "wheat", "disease"),
    "wheat_yellow_rust": ("wheat_yellow_rust", "wheat", "disease"),
}

# Classes that field-style test photos showed to be unreliable (ml/reports/field-test/README.md). The app shows a
# "check this result carefully" notice for them. v4: curl virus was found 8-15% of the time and was mostly called
# healthy, so a "healthy cotton" result cannot be trusted either.
FIELD_WEAK = {"cotton_leaf_curl_virus", "cotton_healthy"}
KEEP = ("temperature", "calibration", "outputs", "cropHead")

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--reports", default="ml/reports/model-v4")
    ap.add_argument("--out", default="apps/web/public/models/v1")
    ap.add_argument("--version", default="0.4.1-experimental")
    args = ap.parse_args()
    reports, out = pathlib.Path(args.reports), pathlib.Path(args.out)

    names = json.loads((reports / "class_names.json").read_text())
    cfg = json.loads((reports / "model_config.json").read_text())
    metrics = json.loads((reports / "evaluation_metrics.json").read_text())
    unknown = [n for n in names if n not in APP_IDS]
    if unknown:
        raise SystemExit(f"No app id for trained classes: {unknown}. Update APP_IDS.")

    model_bytes = (out / cfg["model_file"]).read_bytes()
    manifest = {
        "version": args.version,
        "experimental": True,
        "architecture": "mobilenetv3-small",
        "modelFile": cfg["model_file"],
        "input": {
            "width": cfg["input_size"][0],
            "height": cfg["input_size"][1],
            "layout": "CHW",
            "mean": cfg["normalization"]["mean"],
            "std": cfg["normalization"]["std"],
            "resizeShorterSide": cfg["resize_shorter_side"],
        },
        # 1.0 = uncalibrated, until ml/scripts/calibrate_disease.py writes a fitted value (kept on rebuild).
        "temperature": 1.0,
        "classes": [
            {"index": i, "id": APP_IDS[n][0], "crop": APP_IDS[n][1], "kind": APP_IDS[n][2], **({"fieldCheck": "weak"} if APP_IDS[n][0] in FIELD_WEAK else {})}
            for i, n in enumerate(names)
        ],
        "sha256": hashlib.sha256(model_bytes).hexdigest(),
        "metrics": {
            "testAccuracy": round(metrics["test_accuracy"], 4),
            "testMacroF1": round(metrics["test_macro_f1"], 4),
            "note": "Public-dataset test split, not field photos. See ml/reports/model-v4/README.md",
        },
    }
    old_path = out / "manifest.json"
    if old_path.exists():
        previous = json.loads(old_path.read_text(encoding="utf-8"))
        manifest.update({k: previous[k] for k in KEEP if k in previous})
    old_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out / 'manifest.json'} with {len(names)} classes")

if __name__ == "__main__":
    main()
