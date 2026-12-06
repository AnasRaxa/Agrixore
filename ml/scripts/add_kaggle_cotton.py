"""Add the Kaggle cotton leaf set (seroshkarim/cotton-leaf-disease-dataset, the disease model's cotton source) to the
crop-head training photos, skipping near-duplicates of any test photo.

Usage: python -I ml/scripts/add_kaggle_cotton.py <zip> <crop_data_dir> <test_dir> [<test_dir> ...]
Download the zip from https://www.kaggle.com/datasets/seroshkarim/cotton-leaf-disease-dataset (license: see
ml/DATASETS.md). Output: <crop_data_dir>/train/cotton/kaggle_cotton/*.jpg, shorter side capped at 512 px.
"""
import io, pathlib, sys, zipfile
import numpy as np
from PIL import Image


def dhash(im: Image.Image) -> np.ndarray:
    a = np.asarray(im.convert("L").resize((17, 16), Image.BILINEAR), np.int16)
    return np.packbits((a[:, 1:] > a[:, :-1]).ravel())


def main():
    zpath, data, tests = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), [pathlib.Path(p) for p in sys.argv[3:]]
    test_hashes = []
    for d in tests:
        for f in d.rglob("*.jpg"):
            try:
                test_hashes.append(dhash(Image.open(f)))
            except Exception:  # noqa: BLE001
                pass
    T = np.array(test_hashes) if test_hashes else None
    out = data / "train" / "cotton" / "kaggle_cotton"
    out.mkdir(parents=True, exist_ok=True)
    kept = skipped = 0
    with zipfile.ZipFile(zpath) as z:
        for name in sorted(z.namelist()):
            if not name.lower().endswith((".jpg", ".jpeg", ".png")):
                continue
            try:
                im = Image.open(io.BytesIO(z.read(name))).convert("RGB")
            except Exception:  # noqa: BLE001
                continue
            if T is not None and np.unpackbits(T ^ dhash(im), axis=1).sum(1).min() <= 8:
                skipped += 1
                continue
            s = min(im.size)
            if s > 512:
                im = im.resize((round(im.size[0] * 512 / s), round(im.size[1] * 512 / s)), Image.BICUBIC)
            label = pathlib.PurePosixPath(name).parent.name
            im.save(out / f"{label}_{kept:05d}.jpg", quality=92)
            kept += 1
    print(f"kept {kept}, skipped {skipped} near-duplicates of test photos")


if __name__ == "__main__":
    main()
