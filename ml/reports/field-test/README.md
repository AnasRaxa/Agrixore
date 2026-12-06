# Field-style test of model v4 (December 2026)

The v4 report (`../model-v4/README.md`) measured 94.5% accuracy on a split of its own training sources. This test
uses **photos from other public datasets that the model never saw**, run exactly the way the app runs them
(photo pre-check, crop-restricted softmax, result states). Scripts: `ml/scripts/fetch_field_test.py` (download),
`ml/scripts/field_eval.py` (run), `ml/scripts/field_summary.py` (tables).

**⚠️ Corn overlap found afterwards.** 176 of the 228 PlantDoc corn photos are also in the corn training source
(`corn_maize_leaf_disease` contains PlantDoc images; found with perceptual hashing of all 4,188 source images). On
the **52 corn photos the model really never saw**: 80.8% correct, 7.7% confidently wrong (blight 91.7% of 24,
common rust 73.3% of 15, gray leaf spot 69.2% of 13). The overall conclusions below do not change, but the corn
rows mix seen and unseen photos. Calibration (below) uses only unseen photos.

**Limits.** These are still public-dataset photos, not photos from Punjab. Labels come from the dataset authors
and were not checked by an expert. The cotton photos come from Bangladesh. No labelled wheat photos from a
different source were found, so **wheat diseases are untested here**. Phone speed was not measured.

## Sources (test only, never used for training)

| Group | Dataset (Hugging Face) | Used for |
|---|---|---|
| plantdoc_corn | `Project-AgML/plant_doc_classification` (PlantDoc) | corn blight, common rust, gray leaf spot |
| plantdoc_other_plants | same, non-corn classes | other plants (tomato, apple, potato, grape, ...) |
| cotton_bd | `Project-AgML/cotton_leaf_disease_classification_bangladesh_2` | cotton bacterial blight, curl virus, healthy, untaught problems |
| cotton_small | `Project-AgML/cotton_disease_classification` | untaught cotton problems |

## Results with model 0.4.0 (temperature 1.0), farmer picked the right crop

| Photos | n | Correct | Confident and right | **Confident and wrong** |
|---|---|---|---|---|
| Cotton bacterial blight | 40 | 87.5% | 85.0% | 7.5% |
| Cotton healthy | 40 | 92.5% | 92.5% | 7.5% |
| **Cotton leaf curl virus** | 40 | **15.4%** | 7.7% | **74.4%** |
| Corn blight | 80 | 83.5% | 77.2% | 10.1% |
| Corn common rust | 80 | 84.2% | 73.7% | 3.9% |
| Corn gray leaf spot | 68 | 80.6% | 74.6% | 10.4% |
| **All** | 348 | **76.8%** | 70.7% | **15.5%** |

- Most common mistakes: curl virus called healthy (22 of 40) or bacterial blight (9); corn gray leaf spot and blight confused with each other.
- The photo pre-check rejected 2.0% of these real photos.
- **Calibration (temperature 1.0):** when the app said 99-100% it was right 86% of the time; at 80-90% it was right 56% of the time. Expected calibration error about 16 points.
- **Problems the model was not taught** (179 cotton photos: jassids, herbicide damage, Alternaria, ...): 80.7% got a confident diagnosis. **Other plants** (122 photos): 78.2% got a confident diagnosis, mostly a cotton class.
- **Synthetic images:** the photo pre-check stopped black, white, grey, noise, plain green, skin-coloured, sky and soil images; a smooth green gradient passed it.
- **Robustness** (60 correctly classified photos): rotated 90° 56/60 still right, darker 55/60, brighter 54/60, blur 58/60, JPEG quality 20 55/60, 320 px 59/60, mirrored and zoomed out 60/60.
- Speed: median 17 ms per photo on a laptop CPU (Python, onnxruntime). Not measured on a phone.

## What changed because of this test (model 0.4.1-experimental)

1. **Calibration.** `ml/scripts/calibrate_disease.py` fitted temperature **2.033** on half of the photos the model
   never saw (the 52 unseen corn photos and the Bangladesh cotton photos; curl virus left out of the fit, see below)
   and was checked on the other half (79 photos). The sample is small; a first fit that still included seen corn
   photos gave a similar 1.749.

   | Held-out half (79 photos) | Shown as "confident" | Right when "confident" | Calibration error |
   |---|---|---|---|
   | Before (T = 1.0), without curl virus | 86.4% | 91.2% | 0.086 |
   | **After (T = 2.033), without curl virus** | 77.3% | **92.2%** | **0.062** |
   | Before (T = 1.0), all classes | 87.3% | 76.8% | 0.216 |
   | After (T = 2.033), all classes | 77.2% | 77.0% | 0.188 |

   Curl virus was left out of the fit because temperature scaling cannot fix a class that is confidently wrong:
   fitted on cotton alone it wanted T = 10, which would have made every corn and wheat result "possible". The
   "all classes" rows show what is left: curl virus results stay wrong, so they get the caution below.
2. **Weak classes.** `cotton_leaf_curl_virus` and `cotton_healthy` are marked `fieldCheck: "weak"` in the
   manifest. The app shows "Check this result carefully" on those results.
3. **Healthy needs 80%.** A healthy result below the confident threshold is shown as "possibly healthy".
4. **Crop check.** A crop head now says which crop the photo shows and turns away other plants. See
   `../crop-head/README.md`.

## Still needed (model v5)
- Real field photos from Punjab for testing, especially cotton leaf curl virus, and labelled wheat photos.
- A `not_a_leaf` / other-plant class in the main model, and retraining with field-like photos.
- Phone speed measurement.
