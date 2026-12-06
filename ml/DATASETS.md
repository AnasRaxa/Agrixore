# Datasets

Datasets are never committed. Licenses below are **not verified**: confirm each one on its source page before the FYP report, the viva, or any public release, and cite them. Dataset redistribution and deploying a model trained on the data are separate permission questions.

| Dataset | Crop | Source | License | Images used | Notes |
|---|---|---|---|---|---|
| corn_maize_leaf_disease | corn (maize) | Hugging Face: `Project-AgML/corn_maize_leaf_disease` | Unknown, check the dataset card | 4,184 | 3,852 of the 4,184 are 256x256, the usual size of lab-style PlantVillage photos. Expect optimistic accuracy |
| cotton-leaf-disease-dataset | cotton | Kaggle: `seroshkarim/cotton-leaf-disease-dataset` (via kagglehub) | Unknown, check the dataset page | 1,591 | 63-96% of images sit in near-duplicate groups (likely augmented copies); many different image sources |
| Long 2023 Plant Pathology, 999 photos | wheat | Zenodo record 7573133 | Check the Zenodo record | 999 | Field photos; the only set that resembles real use. Tiny test counts per class |

Counts come from `ml/reports/model-v4/class_distribution.csv` (6,774 images after cleaning).

## Crop head (model 0.4.1): which crop is in the photo

Used by `ml/scripts/crop_head.py` to train the small crop-identification layer (maize / wheat / cotton / other) on top
of the disease model's features. Fetched by `ml/scripts/fetch_crop_data.py` through the Hugging Face datasets-server
API. Licenses below are what the dataset cards say (not yet verified at the original source). Counts are photos
actually used; the exact numbers are in `ml/reports/crop-head/README.md`.

| Dataset (Hugging Face) | Card license | Crop label | Role |
|---|---|---|---|
| `Project-AgML/corn_maize_leaf_disease` | not stated | maize | train |
| `Project-AgML/plant_village_classification` (corn classes) | not stated (PlantVillage) | maize | train |
| `Project-AgML/crop_pest_disease_classification` (CCMT, Ghana: maize) | CC BY 4.0 | maize | train + held-out test |
| `Project-AgML/wheat_disease_detection` (field photos, Henan, China; GDFC-YOLO, Qian et al. 2025) | CC BY 4.0 | wheat | train (its train split) + test (its test split) |
| `Project-AgML/cotton_leaf_disease_classification` | **CC BY-NC 4.0 (non-commercial)** | cotton | train |
| `Project-AgML/plant_village_classification` (other plants and "background without leaves") | not stated (PlantVillage) | other | train |
| `Project-AgML/rangeland_weeds_australia` (DeepWeeds) | CC BY-SA 4.0 | other | train |
| `Project-AgML/crop_pest_disease_classification` (tomato, cassava, cashew) | CC BY 4.0 | other | train + held-out test |
| `Project-AgML/rice_disease_classification_bangladesh` | CC BY 4.0 | other | train |
| `Project-AgML/sugarcane_leaf_disease_classification` | CC BY 4.0 | other | train + held-out test |
| `Project-AgML/rice_leaf_disease_classification` | not stated | other | test only |
| `Project-AgML/potato_leaf_disease_classification` | CC BY 4.0 | other | test only |
| Kaggle `seroshkarim/cotton-leaf-disease-dataset` (also the disease model's cotton source; `add_kaggle_cotton.py`) | Unknown | cotton | train |
| `Project-AgML/cotton_disease_classification` (round 2) | CC BY 4.0 | cotton | train |
| `Project-AgML/paddy_disease_classification` (Paddy Doctor, round 2) | not stated | other | train |
| `Project-AgML/maize_disease_classification` (round 2) | CC BY 4.0 | maize | train + held-out test |

⚠️ **Non-commercial data:** the cotton source is CC BY-NC 4.0. That is fine for the FYP; before any commercial use,
replace it or get permission, and retrain the crop head (`crop_head.py` takes a few minutes on a laptop CPU).

The field-style test sets in `ml/reports/field-test/` (PlantDoc corn and other plants, cotton Bangladesh) are also
used as **test only** for the crop head, so its main numbers come from sources it was not trained on. Training photos
that are near-duplicates of a test photo are removed first (perceptual hash).

⚠️ `corn_maize_leaf_disease` contains PlantDoc photos: 176 of the 228 PlantDoc corn test photos are in it. See
`ml/reports/field-test/README.md`.

## Still needed
- A `not_a_leaf` set (soil, hands, other plants, weeds, fruit, random objects) with a clear license
- Real field photos of corn, wheat and cotton from Punjab, kept out of training and used only for testing
