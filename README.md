# ContagionX — Systemic Financial Risk Digital Twin

ContagionX is an interactive systemic financial risk simulation and crisis-containment workstation. It models a calibrated 28-node Core-Periphery financial ecosystem (~$6.8T total assets, 24 institutions across 4 tiers + 4 shared tradable asset pools), simulates multi-round financial contagion across solvency, liquidity, and fire-sale channels, optimizes central-bank containment strategies by Containment ROI, and produces grounded causal risk briefings.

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
│   ├── agents.py              # 4-stage grounded Risk Attribution pipeline (Gemini API + deterministic fallback)
│   ├── presets.py             # 3 calibrated showcase crisis presets
│   ├── test_engine.py         # Accounting invariants, analytical clearing, monotonicity, and preset tests
│   ├── test_stage2_api.py     # API, Monte Carlo, agent, and security bounds test suite
│   ├── .env.example           # Safe environment variable template (never commit .env)
│   └── requirements.txt
└── frontend/
    ├── package.json           # Vite + React + TypeScript + Tailwind CSS + Cytoscape.js + Recharts
    └── src/
        ├── App.tsx            # Institutional light workstation layout (48px command bar + 3-column grid)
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
- If `GEMINI_API_KEY` is omitted from `backend/.env`, the 4-stage Risk Attribution pipeline automatically uses its grounded deterministic fallback computed strictly from simulation telemetry.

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

## Security & Configuration Notes
- **API Keys:** All secrets belong strictly in `backend/.env` (excluded via `.gitignore`). Never place API keys in `frontend/` or `VITE_*` variables.
- **CORS:** Restricted via `ALLOWED_ORIGINS` (defaults to `http://localhost:5173,http://127.0.0.1:5173`).
- **Input Validation:** Strict Pydantic bounds enforce `max_rounds <= 25`, `n_runs <= 1000`, `budget >= 0`, bounded shock magnitudes, and prompt length `<= 1000` characters.
