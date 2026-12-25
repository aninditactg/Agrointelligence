# Crop Health Scanner — Disease Detection Module (Prototype)

## Scope
Small-data proof of concept for YSSE Innovation 1.0, Problem 03 (AgriTech). **Not a field-validated production disease diagnosis system.** Predictions can be wrong; the UI and API require human/expert confirmation.

## Dataset (verified, 100 images)
- Source manifest: `datasets/crop_disease_100/dataset_manifest.csv` (100 rows, SHA-256 per file, source URL per image).
- Summary: `datasets/crop_disease_100/dataset_summary.json` (100 total, 10/class, 0 duplicate SHA-256).
- Attribution: `datasets/crop_disease_100/SOURCE_ATTRIBUTION.md`.
- Reproducible acquisition: `scripts/prepare_crop_disease_dataset.py`.

| Class | Crop | Disease | Count | Source |
|---|---|---:|---:|---|
| rice_healthy | Rice | healthy | 10 | ai-agriculture-circuits-and-systems/rice_leaf_disease_classification (CC BY 4.0) |
| rice_brown_spot | Rice | brown_spot | 10 | ai-agriculture-circuits-and-systems/rice_leaf_disease_classification (CC BY 4.0) |
| tomato_healthy | Tomato | healthy | 10 | spMohanty/PlantVillage-Dataset |
| tomato_early_blight | Tomato | early_blight | 10 | spMohanty/PlantVillage-Dataset |
| potato_healthy | Potato | healthy | 10 | spMohanty/PlantVillage-Dataset |
| potato_late_blight | Potato | late_blight | 10 | spMohanty/PlantVillage-Dataset |
| maize_healthy | Maize | healthy | 10 | spMohanty/PlantVillage-Dataset |
| maize_common_rust | Maize | common_rust | 10 | spMohanty/PlantVillage-Dataset |
| chili_healthy | Chili | healthy | 10 | ulfa03/Chili-Leaf-Disease-Dataset (Kaggle/Roboflow-sourced; verify upstream license) |
| chili_leaf_curl | Chili | leaf_curl | 10 | ulfa03/Chili-Leaf-Disease-Dataset (Kaggle/Roboflow-sourced; verify upstream license) |

Validation: JPEG/PNG signature checks, global SHA-256 dedupe, deterministic filename-sorted selection, 100/100 downloaded.

## Model (genuine, trained locally)
- Backbone: frozen ImageNet-pretrained EfficientNet-B0 (`timm efficientnet_b0_ra-3dd342df.pth`, Apache-2.0), exported as ONNX in ZIP V2; reused as feature extractor (1280-d pooled features). Preprocessing matches training/inference: `224x224` bicubic, ImageNet mean/std.
- Classifier comparison (5-fold stratified CV on training split only; validation for tie/selection; test untouched): Linear SVM (C=0.01/0.1), RBF SVM (C=1/10), Logistic Regression (C=0.01/0.1), KNN (k=1/3), with/without fold-safe augmentation.
- Selected: **EfficientNet-B0 features + KNN (k=1, cosine) + fold-safe augmentation**.
- Split: stratified 70 train / 10 validation / 20 test (2 per class). Augmentation applied only inside training folds/copies (3 augmented copies per training image = 210 training samples when selected).
- Held-out test (20 images, 2/class, used once): **Accuracy 90.0%** (95% Wilson CI 69.9%–97.2%), **Balanced accuracy 90.0%**, **Macro precision 95.0%**, **Macro recall 90.0%**, **Macro F1 90.0%**.
- Confusion: 2 misses in held-out set — `tomato_early_blight -> Tomato___healthy` (uncertain margin) and `potato_healthy -> Tomato___healthy` (crop mismatch by selected-crop guard in API flow; raw class also visible). Wide CI reflects tiny test set.
- Model size: 17.8 MB (`backbone.onnx` 16.0 MB + `classifier.joblib` 1.5 MB + metadata).
- CPU latency (local Windows, ONNX Runtime, 20 samples): median 147 ms, p95 521 ms/image (includes feature extraction + classifier; warm worker avoids reload).

Artifacts:
- `server/disease/models/backbone.onnx`
- `server/disease/models/classifier.joblib`
- `server/disease/models/metadata.json`
- `server/disease/evaluation/metrics.json`
- `server/disease/evaluation/model_comparison.csv`
- `server/disease/evaluation/confusion_matrix.png`
- `server/disease/evaluation/model_comparison.png`

Training script: `scripts/train_crop_disease_10class.py`.

## Backend (Express, integrated)
Mounted at `/api/v1/disease` (`server/src/routes/v1/index.js`).

Routes:
- `POST /api/v1/disease/predict` — multipart field `image` + `crop` + optional `lang` (`en`/`bn`). Optional auth, rate-limited. Returns genuine model result + advisory.
- `GET /api/v1/disease/classes` — supported crops/classes.
- `GET /api/v1/disease/model-info` — model availability, metadata, real evaluation.

Safety/behavior:
- Validates crop (Rice/Tomato/Potato/Maize/Chili), file presence/type (JPEG/PNG/WebP magic bytes), size (<=8 MB).
- Real inference via long-lived Python worker (`server/disease/backend/inference/worker.py`) loading ONNX + joblib once.
- Statuses: `ok`, `uncertain` (small margin), `crop_mismatch` (predicted crop differs from selected crop), `poor_quality`, `unsupported`.
- Structured API errors: `UNSUPPORTED_CROP`, `NO_IMAGE`, `FILE_TOO_LARGE`, `INVALID_FILE`, `BAD_IMAGE`, `MODEL_MISSING`, `INFERENCE_UNAVAILABLE`, `INFERENCE_TIMEOUT`.
- Gemini advisory (`server/disease/backend/services/advisory.js`) explains only verified KB facts in EN/BN; never changes label/status/score; deterministic KB fallback when Gemini unavailable.

## Frontend (Next.js)
- Page: `client/app/disease-detection/page.js` (`/disease-detection`).
- Component: `client/components/disease/CropHealthScanner.js`.
- API client: `client/services/api.js` (`fetchCropDiseaseStatus`, `fetchCropDiseaseClasses`, `analyzeCropDisease`).
- Integration points: Homepage Quick Services, Farmer Dashboard quick action, Farm Management “Scan My Crop”, mobile nav “More tools”, AI Assistant quick link. No new desktop navbar item.
- UI: 5 crops, camera/gallery upload, preview/retake, Analyze button, loading/error/model-unavailable states, predicted label + healthy/diseased/uncertain/mismatch/quality states, actual model score + score type + margin + top class scores, symptoms/recommendations/advisory, model info card, experimental disclaimer, EN/BN, light/dark.

## Production notes
- Frontend uses existing `NEXT_PUBLIC_API_BASE_URL=https://agrointelligence-api.onrender.com/api/v1`.
- Render must install Python deps: `pip install -r server/science/requirements.txt` (includes pillow/onnxruntime) or `server/disease/models/requirements.txt`.
- Model artifacts must be present in deploy (`server/disease/models/*`). Do not store secrets in repo.
- CORS/auth use existing middleware/rate limiting.
- `onnxruntime` + small ONNX model is CPU-friendly; worker keeps model loaded.

## Limitations
- 100-image dataset, 2 test images/class: statistically weak; metrics are genuine but not proof of field performance.
- PlantVillage-style/plain backgrounds dominate; real field photos may fail or be uncertain.
- Chili source repo aggregates Kaggle/Roboflow images; upstream license should be re-verified before redistribution.
- Knowledge-base management advice is general and not a substitute for local agronomist diagnosis; no pesticide dosages.
- Gemini may be unavailable; KB fallback is deterministic.