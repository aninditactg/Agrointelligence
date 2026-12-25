<div align="center">

# 🌾 AgroIntelligence

### AI-Driven Agricultural Risk Prediction & Smart Farming Platform

**YSSE Innovation 1.0 — Problem 03: AgriTech**

*Helping Bangladeshi farmers make safer, data-grounded decisions with satellite intelligence, smart advisories, and crop health scanning.*

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![ONNX Runtime](https://img.shields.io/badge/ONNX_Runtime-CPU-005CED?style=for-the-badge&logo=onnx)](https://onnxruntime.ai/)

</div>

---

## 📌 Overview

**AgroIntelligence** is a full-stack AgriTech platform built to support farmers with practical, evidence-aware agricultural decision support. It combines climate/satellite data, crop planning tools, market intelligence, an AI assistant, SMS alert workflows, and a **Crop Health Scanner** for leaf-image disease screening.

The platform is designed for real-world Bangladeshi farming contexts: bilingual support (**English / বাংলা**), mobile-friendly UX, low-bandwidth-conscious interfaces, and clear uncertainty/provenance messaging.

> **Important:** Crop disease detection is a small-data proof of concept and is **not** a field-validated diagnosis system. Outputs must be confirmed by local agricultural experts.

---

## ✨ Core Features

| Area | What it does |
|---|---|
| 🛰️ **Satellite & Climate Intelligence** | NASA POWER, GPM IMERG, SMAP soil moisture, MODIS vegetation (NDVI/EVI), district/division insights |
| 🌱 **Crop Planning & Lifecycle** | Crop calendar alignment, lifecycle tracking, farm activities, input planning, rotation/handoff guidance |
| 🔍 **Crop Health Scanner** | Upload/capture a leaf photo and get a genuine trained-model prediction (healthy/diseased/uncertain) with advisory |
| 🤖 **AI Assistant (Gemini)** | Grounded agricultural chat, voice input/transcription, Bangla/English responses, tool-backed context |
| 🏪 **Marketplace** | Farmer product listings, moderation flow, orders/checkout preview, market visibility |
| 📈 **Market Intelligence** | Market price references/history/forecast, alerts, import/analysis workflows |
| 🌦️ **Weather & Risk Alerts** | Forecast/outlook, weather alerts, crop-weather planning, SMS subscription/outbox pipeline |
| 🗺️ **GIS & Maps** | District boundaries/layers/upazilas and map-based exploration |
| 👤 **Auth & Profiles** | Email/phone/password auth, Google sign-in, profile/preferences, role-aware access |
| 📱 **Farmer-friendly UX** | Responsive UI, dark/light mode, Bangla/English, mobile navigation, accessibility-minded components |

---

## 🔬 Crop Health Scanner (Genuine ML)

A dedicated `/disease-detection` page powered by a real trained model (no fabricated predictions).

### Supported crops & classes (10)
`Rice` (healthy, brown spot) · `Tomato` (healthy, early blight) · `Potato` (healthy, late blight) · `Maize` (healthy, common rust) · `Chili` (healthy, leaf curl)

### How it works
1. User selects crop and uploads/captures a leaf image.
2. Backend validates crop/file type/size (JPEG/PNG/WebP, magic-byte checked, max 8 MB).
3. A long-lived Python worker runs **ONNX EfficientNet-B0** feature extraction + trained classifier.
4. API returns structured result: label, healthy/diseased, real score, margin, top class scores, status (`ok` / `uncertain` / `crop_mismatch` / `poor_quality` / `unsupported`).
5. Gemini explains the result using verified knowledge-base facts (EN/BN); if Gemini is unavailable, deterministic KB fallback is used. **Gemini never overrides the model prediction.**

### Actual held-out evaluation (real run)
| Metric | Value |
|---|---:|
| Dataset | 100 genuine images (10/class, 5 crops) |
| Split | Stratified 70 train / 10 val / 20 test (2/class) |
| Selected model | EfficientNet-B0 (frozen, ONNX) + KNN (k=1, cosine), augmented |
| Test accuracy | **90.0%** |
| 95% Wilson CI | **69.9% – 97.2%** |
| Balanced accuracy | 90.0% |
| Macro precision | 95.0% |
| Macro recall | 90.0% |
| Macro F1 | 90.0% |
| Model size | 17.8 MB |
| Local CPU latency | ~147 ms median / ~521 ms p95 (warm worker) |

> Small test set (20 images) means confidence interval is wide. Treat as prototype evidence, not clinical/field accuracy.

---

## 🧱 Tech Stack

### Frontend (`client/`)
- **Next.js 16** (App Router), **React 19**
- **Tailwind CSS 4**, Lucide icons
- Recharts, Leaflet / React-Leaflet
- Custom i18n (English/Bangla), theme support (light/dark)

### Backend (`server/`)
- **Node.js + Express 5** (ESM)
- **MongoDB + Mongoose**
- JWT/cookie auth, Google OAuth, rate limiting
- Gemini (`@google/genai`) for assistant/advisory explanation
- SMS/outbox/alert services, market/weather/crop/assistant APIs

### ML / Data
- **Python** worker for inference & science pipelines
- **ONNX Runtime**, **scikit-learn**, NumPy, Pillow, joblib
- Dataset manifests with SHA-256 provenance

---

## 🗂️ Project Structure

```text
AgroIntelligence/
├── client/                     # Next.js frontend
│   ├── app/                    # App Router pages (dashboard, disease-detection, etc.)
│   ├── components/             # UI, layout, disease scanner, dashboard, maps
│   ├── services/api.js         # Centralized API client (NEXT_PUBLIC_API_BASE_URL)
│   ├── lib/i18n/               # EN/BN translations
│   └── tests/                  # Frontend node:test suites
├── server/                     # Express backend
│   ├── src/
│   │   ├── app.js              # App setup, CORS, middleware, /api/v1 mount
│   │   ├── routes/v1/          # API routes (auth, weather, market, disease, etc.)
│   │   ├── controllers/        # Request handlers
│   │   ├── services/           # Business logic (AI, alerts, market, SMS, etc.)
│   │   ├── models/             # Mongoose models
│   │   ├── middleware/         # Auth, error, logging
│   │   └── disease/            # (mounted via routes) disease module entry
│   ├── disease/                # Crop disease module
│   │   ├── backend/            # routes/services/inference/tests
│   │   ├── models/             # ONNX + classifier + metadata
│   │   ├── evaluation/         # metrics, confusion matrix, comparison
│   │   └── knowledge_base/     # verified disease guidance (EN/BN)
│   └── tests/                  # Backend unit/integration/offline tests
├── datasets/                   # Generated dataset (ignored by git; reproducible)
├── scripts/                    # Dataset/training scripts
├── docs/                       # Module documentation
└── README.md
```

---

## 🚀 Local Setup

### Prerequisites
- **Node.js** >= 18.18
- **npm**
- **MongoDB** (local or Atlas)
- **Python** 3.10+ (for disease inference / science pipelines)

### 1) Clone
```bash
git clone https://github.com/aninditactg/Agrointelligence.git
cd Agrointelligence
```

### 2) Backend setup
```bash
cd server
npm install
cp .env.example .env
```

Install Python deps for disease/science inference:
```bash
pip install -r science/requirements.txt
# or: pip install -r disease/models/requirements.txt
```

Run backend:
```bash
npm run dev
```
Backend default: `http://localhost:5000` (or configured port) and API at `/api/v1`.

### 3) Frontend setup
```bash
cd ../client
npm install
cp .env.example .env.local
npm run dev
```
Frontend default: `http://localhost:3000`.

---

## 🔐 Environment Variables

### Client (`client/.env.local`)
```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api/v1
```

### Server (`server/.env`)
Use `server/.env.example` as the source of truth. Typical keys include:

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb://...
JWT_SECRET=...
CLIENT_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3000

# Google OAuth (optional)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=...

# Gemini (optional but recommended for AI/advisory)
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash

# Disease module (optional)
PYTHON_BIN=python
DISEASE_MODEL_DIR=server/disease/models
```

> Never commit real `.env` files or secrets.

---

## 🧪 Testing

### Backend
```bash
cd server
npm run test:unit
npm run test:offline
npm run test:integration
```

Disease module test (real inference smoke):
```bash
node --test server/disease/backend/tests/service.test.js
```

### Frontend
```bash
cd client
npm run lint
npm run test
npm run build
```

---

## 🌐 API Highlights

Base: `/api/v1`

- `GET /health` — service health
- `POST /auth/*` — authentication/profile
- `GET /weather/*` — forecast/outlook/alerts/planning
- `GET /market/*` — market data/forecast/alerts
- `GET /crop-calendar/*` — crop calendar/catalog/guidance
- `POST /assistant/chat` — AI assistant
- `GET/POST /disease/*` — crop disease scanner
  - `GET /disease/classes`
  - `GET /disease/model-info`
  - `POST /disease/predict` (multipart: `image`, `crop`, `lang`)

---

## ☁️ Deployment Notes

- **Frontend (Vercel):** set `NEXT_PUBLIC_API_BASE_URL=https://<backend-domain>/api/v1`
- **Backend (Render/Node host):** install Node deps + Python deps; ensure `server/disease/models/*` is deployed.
- **CORS:** allow the production frontend origin.
- **Model runtime:** ONNX Runtime CPU, no separate ML service required.

---

## ⚠️ Limitations & Responsible Use

- Disease scanner is a **prototype** trained on a small dataset (100 images). Do not use as sole basis for pesticide/treatment decisions.
- Some data sources are historical/region-limited and may be unavailable; UI/API should communicate uncertainty.
- Chili dataset upstream license should be re-verified before redistribution.
- Follow local agricultural extension/DAE guidance for real-world interventions.

---

## 👥 Team

Built by the AgroIntelligence team for **YSSE Innovation 1.0 (AgriTech)**.

- Repository: [aninditactg/Agrointelligence](https://github.com/aninditactg/Agrointelligence)

---

## 📄 License

This project is licensed under the **MIT License** (see `server/package.json`).

---

<div align="center">

**🌾 AgroIntelligence — smarter farming decisions, grounded in data.**

</div>
