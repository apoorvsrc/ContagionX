<p align="left">
  <img src="frontend/public/favicon.svg" alt="ContagionX Logo" width="44" height="44" />
</p>

# ContagionX — Systemic Financial Risk Digital Twin

ContagionX is an interactive systemic financial risk simulation and crisis-containment workstation. It models a calibrated 28-node Core-Periphery financial ecosystem (~$6.8T total assets, 24 institutions across 4 tiers + 4 shared tradable asset pools), simulates multi-round financial contagion across solvency, liquidity, and fire-sale channels, optimizes central-bank containment strategies by Containment ROI, and produces live grounded risk briefings via the Google Gemini Interactions API (`gemini-helium`).

## Live Demo (Google Cloud Run)

- **Hosted Workstation URL:** `https://contagionx-832782098310.asia-south1.run.app/` *(update with your deployed Cloud Run URL)*
- **Health Check:** `GET /api/health`
- **API Docs:** `GET /docs`

---

## Architecture

```text
contagionx/
├── backend/
│   ├── main.py                # FastAPI REST gateway (7 endpoints, CORS-hardened, in-memory NetworkStore)
│   ├── schemas.py             # Strict Pydantic v2 balance-sheet, shock, intervention, and telemetry models
│   ├── network_generator.py   # Seeded 28-node Core-Periphery twin + DebtRank & betweenness centrality
│   ├── contagion_engine.py    # Multi-round loop: Rates/Crashes -> Deposit Runs -> Fire-Sales -> Eisenberg-Noe -> DebtRank
│   ├── interventions.py       # 4 policy levers, A/B Containment ROI comparator, Greedy Optimizer, 200-run Monte Carlo VaR
│   ├── agents.py              # Live Google Gemini Interactions API tool-calling agent (gemini-helium)
│   ├── presets.py             # 3 calibrated showcase crisis presets
│   ├── test_engine.py         # Accounting invariants, analytical clearing, monotonicity, and preset tests
│   ├── test_stage2_api.py     # API, Monte Carlo, agent, and security bounds test suite
│   ├── .env.example           # Safe environment variable template (never commit .env)
│   └── requirements.txt
└── frontend/
    ├── package.json           # Vite + React + TypeScript + Tailwind CSS + Cytoscape.js + Recharts
    └── src/
        ├── App.tsx            # Refined slate-charcoal workstation layout (44px masthead + 3-column hairline grid)
        ├── api.ts             # Typed REST client
        ├── types.ts           # TypeScript schema mirror
        └── components/
            ├── NetworkCanvas.tsx     # Concentric Cytoscape.js digital twin + Cascade Timeline Scrubber
            ├── ShockStudio.tsx       # Scenario query, macro sliders, and direct node shock rail
            ├── MetricsDeck.tsx       # KPI strip, 1st/2nd/3rd-order attribution, asset prices, Monte Carlo VaR/CVaR
            ├── InterventionDeck.tsx  # A/B containment sandbox, Auto-Optimize, Loss Waterfall & MBS stabilization
            └── AgentCopilot.tsx      # Risk Attribution & Brief with clickable node citations & Markdown export
```

---

## Quick Start

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt

# Optional: configure backend/.env from the template (never commit backend/.env)
cp .env.example .env

uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- Interactive Swagger API docs: `http://127.0.0.1:8000/docs`
- Live Risk Attribution & Brief (`POST /api/agents/analyze`) invokes the Google Gemini Interactions API (`gemini-helium`, configurable via `GEMINI_MODEL`) with real Python engine tool calls and stateful multi-turn follow-up (`previous_interaction_id`). If `GEMINI_API_KEY` is omitted from `backend/.env`, `/api/agents/analyze` honestly returns HTTP `503` (zero fake AI), while all pure quantitative endpoints (`/api/simulate`, `/api/compare`, `/api/optimize`, `/api/monte-carlo`) remain 100% operational.

### 2. Frontend (Vite + React + TypeScript)

```bash
cd frontend
npm install
npm run dev
```

- Workstation UI: `http://localhost:5173`

---

## Verification & Tests

```bash
# Backend unit, accounting-invariant, API, and security-bounds tests
cd backend
pytest test_engine.py test_stage2_api.py -v

# Frontend TypeScript & production build check
cd ../frontend
npm run build
```

---

## Deploy to Google Cloud Run (Single Container)

The root [Dockerfile](Dockerfile) uses a two-stage build (`node:20-slim` → `python:3.11-slim`, non-root `appuser`) to bundle the compiled Vite SPA into `/app/static` and serve both the UI and `/api/*` from the exact same Cloud Run origin (zero CORS issues, zero secrets baked into the image via `.dockerignore`).

```bash
# 1. Authenticate and select your Google Cloud project
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

# 2. One-command build & deploy to Cloud Run (pass GEMINI_API_KEY at runtime only)
gcloud run deploy contagionx \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --port 8080 \
  --memory 1Gi \
  --set-env-vars "GEMINI_MODEL=gemini-helium,GEMINI_API_KEY=YOUR_REAL_GEMINI_API_KEY"
```

> **Production Secret Manager alternative:** Store `GEMINI_API_KEY` in Google Cloud Secret Manager and replace `--set-env-vars` with `--set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest" --set-env-vars "GEMINI_MODEL=gemini-helium"`.

### Local Single-Container Simulation (Port 8080)

```bash
# Build frontend once, then serve both UI + API from FastAPI on :8080
cd frontend && npm run build && cd ../backend
uvicorn main:app --host 127.0.0.1 --port 8080
# Open http://127.0.0.1:8080
```

---

## Security & Configuration Notes
- **API Keys:** All secrets belong strictly in `backend/.env` (excluded via `.gitignore`). Never place API keys in `frontend/` or `VITE_*` variables.
- **CORS:** Restricted via `ALLOWED_ORIGINS` (defaults to `http://localhost:5173,http://127.0.0.1:5173`).
- **Input Validation:** Strict Pydantic bounds enforce `max_rounds <= 25`, `n_runs <= 1000`, `budget >= 0`, bounded shock magnitudes, and prompt length `<= 1000` characters.
