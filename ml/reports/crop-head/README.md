# Crop head report

Features: `/Flatten_output_0` (576). Logistic regression, C=0.01, classes and sources weighted equally, seed 0.
Temperature 0.570 (fitted on the validation split). Thresholds: {"otherMin": 0.9, "switchMin": 0.8, "detectMin": 0.8}.

Train photos 5206, validation 1296, test 1501. Test sources are different from training sources except where the source name is the same (a held-out part of that source).

## How to read this

- **Good at:** telling corn, wheat and cotton apart. A wheat photo scanned as Corn is switched to wheat about 95% of the time; a correct choice is wrongly switched about 2% of the time (the farmer can switch back with one tap).
- **Weak at:** other broad-leaf plants (tomato, potato, apple ...) often look like cotton to it; only some are turned away. Rice is partly turned away and partly taken for wheat or corn. A real fix needs a retrained main model with an `other` class (v5).
- Cotton from Bangladesh (a source not used in training) is recognised 68% of the time; 12% is turned away as other (the farmer can still choose 'show a result anyway').
- Thresholds were chosen from the trade-off table at the end, which uses the test photos, so the test numbers for the chosen thresholds are slightly optimistic.
- The PlantDoc corn test photos are not in the crop head's training photos, but most of them are in the disease model's training source.

### Validation (same sources as training) (1296 photos)

| True crop | Source | n | Top-1 crop correct | Turned away as other | Wrongly switched (right crop picked) | Switched to the right crop (another crop picked) |
|---|---|---|---|---|---|---|
| maize | ccmt_maize | 88 | 92.0% | 1.1% | 1.1% | 89.8% |
| maize | corn_maize_src | 77 | 98.7% | 0.0% | 0.0% | 98.7% |
| maize | maize_kenya | 24 | 100.0% | 0.0% | 0.0% | 100.0% |
| maize | plantvillage | 40 | 97.5% | 0.0% | 0.0% | 97.5% |
| wheat | wheat_henan | 160 | 99.4% | 0.6% | 0.0% | 97.5% |
| cotton | cotton_ld | 145 | 100.0% | 0.0% | 0.0% | 97.9% |
| cotton | cotton_small | 26 | 100.0% | 0.0% | 0.0% | 100.0% |
| cotton | kaggle_cotton | 341 | 98.2% | 0.3% | 0.0% | 94.4% |
| other | ccmt_cashew | 22 | 95.5% | 72.7% |  |  |
| other | ccmt_cassava | 22 | 81.8% | 68.2% |  |  |
| other | ccmt_tomato | 21 | 90.5% | 76.2% |  |  |
| other | deepweeds | 63 | 98.4% | 96.8% |  |  |
| other | paddy | 45 | 97.8% | 86.7% |  |  |
| other | plantvillage | 122 | 98.4% | 91.0% |  |  |
| other | plantvillage_bg | 24 | 87.5% | 75.0% |  |  |
| other | rice_bd | 38 | 94.7% | 92.1% |  |  |
| other | sugarcane | 38 | 97.4% | 78.9% |  |  |

### Test (held-out photos) (1501 photos)

| True crop | Source | n | Top-1 crop correct | Turned away as other | Wrongly switched (right crop picked) | Switched to the right crop (another crop picked) |
|---|---|---|---|---|---|---|
| maize | ccmt_maize | 156 | 93.6% | 1.3% | 0.0% | 89.1% |
| maize | extra:plantdoc_corn | 228 | 86.0% | 2.6% | 4.4% | 77.6% |
| maize | maize_kenya | 36 | 100.0% | 0.0% | 0.0% | 100.0% |
| wheat | wheat_henan | 250 | 96.4% | 1.6% | 0.4% | 94.8% |
| cotton | extra:cotton_bd | 280 | 67.9% | 11.8% | 2.1% | 56.1% |
| other | ccmt_cashew | 40 | 97.5% | 90.0% |  |  |
| other | ccmt_cassava | 39 | 94.9% | 89.7% |  |  |
| other | ccmt_tomato | 44 | 90.9% | 68.2% |  |  |
| other | extra:plantdoc_other_plants | 122 | 36.9% | 17.2% |  |  |
| other | potato_field | 105 | 29.5% | 12.4% |  |  |
| other | rice_leaf | 120 | 76.7% | 40.8% |  |  |
| other | sugarcane | 81 | 95.1% | 87.7% |  |  |

Test top-1 crop accuracy: 77.9%. Calibration error (ECE): 0.135.

### Threshold trade-off (test photos)

| otherMin | switchMin | Crop leaves turned away | Wrongly switched | Wrong-crop photos switched to the right crop | Other plants turned away |
|---|---|---|---|---|---|
| 0.6 | 0.7 | 8.6% | 2.2% | 81.8% | 61.5% |
| 0.6 | 0.8 | 8.6% | 1.8% | 78.5% | 61.5% |
| 0.6 | 0.9 | 8.6% | 1.1% | 72.6% | 61.5% |
| 0.7 | 0.7 | 7.3% | 2.2% | 81.8% | 58.1% |
| 0.7 | 0.8 | 7.3% | 1.8% | 78.5% | 58.1% |
| 0.7 | 0.9 | 7.3% | 1.1% | 72.6% | 58.1% |
| 0.8 | 0.7 | 6.3% | 2.2% | 81.8% | 53.7% |
| 0.8 | 0.8 | 6.3% | 1.8% | 78.5% | 53.7% |
| 0.8 | 0.9 | 6.3% | 1.1% | 72.6% | 53.7% |
| 0.9 | 0.7 | 4.7% | 2.2% | 81.8% | 46.3% |
| 0.9 | 0.8 **(used)** | 4.7% | 1.8% | 78.5% | 46.3% |
| 0.9 | 0.9 | 4.7% | 1.1% | 72.6% | 46.3% |
