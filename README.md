<p align="left">
  <img src="frontend/public/favicon.svg" alt="ContagionX Logo" width="44" height="44" />
</p>

# ContagionX — Systemic Financial Risk Digital Twin

ContagionX is an interactive systemic financial risk simulation and crisis-containment workstation. It models a calibrated 28-node Core-Periphery financial ecosystem (~$6.8T total assets, 24 institutions across 4 tiers + 4 shared tradable asset pools), simulates multi-round financial contagion across solvency, liquidity, and fire-sale channels, optimizes central-bank containment strategies by Containment ROI, and produces live grounded risk briefings via the Google Gemini Interactions API (`gemini-helium`).

## Live Demo (Google Cloud Run)

- **Hosted Workstation URL:** [https://contagionx-832782098310.asia-south1.run.app/](https://contagionx-832782098310.asia-south1.run.app/)
- **Health Check:** [GET /api/health](https://contagionx-832782098310.asia-south1.run.app/api/health)
- **Interactive API Docs:** [GET /docs](https://contagionx-832782098310.asia-south1.run.app/docs)

---

## System Architecture & Data Flow

ContagionX separates **deterministic/stochastic financial mathematics** from **AI reasoning**. Google Gemini never fabricates financial figures—it orchestrates live Python simulation tools via the Interactions API and synthesizes grounded, citation-backed risk briefs.

```mermaid
flowchart TB
    subgraph Client["Workstation UI (Vite + React + Cytoscape.js + Recharts)"]
        UI_Ctrl["Shock Studio & NL Scenario Query"]
        UI_Graph["28-Node Core-Periphery Canvas & Replay"]
        UI_Inspect["Telemetry, A/B Containment & Risk Brief"]
    end

    subgraph CloudRun["Single-Container FastAPI Server (Google Cloud Run :8080)"]
        API["FastAPI Gateway (/api/* + Same-Origin Static SPA)"]
        Store["In-Memory NetworkStore (24 Institutions + 4 Asset Pools)"]
    end

    subgraph Quant["Quantitative Contagion & Optimization Core (Python / NumPy)"]
        Twin["Core-Periphery Digital Twin (seed=42)"]
        Sim["Multi-Channel Contagion Engine"]
        Opt["Counterfactual A/B & Greedy ROI Optimizer"]
        MC["200-Run Monte Carlo VaR / CVaR Engine"]
    end

    subgraph Gemini["Google Gemini Interactions API (google-genai >= 3.8.0)"]
        Agent["gemini-helium Tool-Calling Analyst (Stateful previous_interaction_id)"]
    end

    UI_Ctrl & UI_Graph & UI_Inspect <--> API
    API <--> Store
    API <--> Quant
    API <--> Agent
    Agent -- "Live function_call / function_result" --> Sim
    Agent -- "Live function_call / function_result" --> Opt
    Agent -- "Live function_call / function_result" --> MC
    Twin --> Sim
    Opt --> Sim
    MC --> Sim
```

### Multi-Channel Contagion Simulation Loop

Each stress run executes discrete rounds $r = 1, \dots, T_{\max}$ until clearing equilibrium, decomposing losses into **1st-order (exogenous)**, **2nd-order (immediate spillover)**, and **3rd+-order (cascading feedback)** channels while asserting exact balance-sheet conservation at every step.

```mermaid
flowchart TD
    Start["t = 0: Calibrated 28-Node Network (A = L + E)"] --> Round["Start Round r"]
    Round --> Exog["1. Exogenous Shocks (Rates, Asset Crash, Default, Run, Freeze)"]
    Exog --> Recap["Policy Hook: Equity Recapitalization"]
    Recap --> Runs["2. Endogenous Uninsured Deposit Runs & Wholesale Funding Freeze"]
    Runs --> Liq["3. Pecking-Order Asset Liquidation (Policy Hook: Central Bank ELA)"]
    Liq --> FireSale["4. Exponential Fire-Sale Price Spiral (Policy Hook: Asset Purchase QE)"]
    FireSale --> Clear["5. Eisenberg-Noe Interbank Clearing (Rogers-Veraart alpha = beta = 0.85)"]
    Clear --> DebtRank["6. Pre-Default Distress Propagation (Differential DebtRank CVA)"]
    DebtRank --> Invariant["Assert Accounting Identity (Assets = Liabilities + Equity)"]
    Invariant --> Check{"New Defaults, Distress, or Equity Delta > eps?"}
    Check -- "Yes (r < T_max)" --> Round
    Check -- "No (Equilibrium Reached)" --> Out["Output Round Snapshots, Cascade Paths & Systemic KPIs"]
```

### Live Google Gemini Tool-Calling Workflow

```mermaid
sequenceDiagram
    participant User as Risk Analyst
    participant UI as Workstation UI
    participant API as FastAPI (/api/agents/analyze)
    participant Gem as Gemini Interactions API (gemini-helium)
    participant Eng as Quantitative Python Engine

    User->>UI: Enter stress scenario or click Generate Brief
    UI->>API: POST /api/agents/analyze (prompt / run_id / previous_interaction_id)
    API->>Gem: client.interactions.create(model, tools, input)
    loop Up to 8 Autonomous Tool Turns
        Gem-->>API: function_call (run_stress_simulation / optimize_containment_budget / ...)
        API->>Eng: Execute exact NumPy clearing, fire-sale & ROI math
        Eng-->>API: Verified JSON telemetry & node rankings
        API->>Gem: function_result (linked via previous_interaction_id)
    end
    Gem-->>API: Grounded Executive Risk Brief + causal citations
    API-->>UI: Narrative, clickable node citations & live token/latency telemetry
```

---

## Quantitative Risk Formulations

### 1. Balance-Sheet Conservation Invariant
Every institution $i \in \{1, \dots, 24\}$ satisfies strict accounting conservation at every round $t$:

$$A_i(t) = L_i(t) + E_i(t)$$

$$A_i = C_i + \sum_{j} L_{ij} + \sum_{k} A_{i,k} + R_i, \qquad L_i = D_i^{\text{ins}} + D_i^{\text{unins}} + \sum_{j} L_{ji} + F_i$$

where $C_i$ is liquid cash, $L_{ij}$ is bilateral interbank lending, $A_{i,k}$ is holdings in shared tradable asset class $k$, $R_i$ is retail/corporate loans, $D_i^{\text{ins}} / D_i^{\text{unins}}$ are insured/uninsured deposits, and $F_i$ is wholesale repo funding.

### 2. Interest-Rate Duration Shock
An exogenous interest-rate increase $\Delta r$ inflicts mark-to-market duration losses on marketable securities $A_{i,k}$ scaled by modified duration $D_k$ and tier unhedged exposure factor $\eta_{\text{tier}(i)}$:

$$\Delta A_{i,k} = -A_{i,k} \cdot \min\!\Big(0.48,\; D_k \cdot \Delta r \cdot \eta_{\text{tier}(i)}\Big)$$

### 3. Equity-Linked Uninsured Deposit Runs
Relative equity impairment $h_i(t)$ triggers endogenous uninsured deposit outflows once confidence crosses threshold $\tau_{\text{run}}$ (unless halted by a central-bank Deposit Backstop):

$$h_i(t) = \operatorname{clip}\!\left(\frac{E_i(0) - E_i(t)}{E_i(0)},\; 0,\; 1\right), \qquad \rho_i(h_i) = \min\!\Big(0.85,\; \lambda \cdot \max\!\big(0,\; h_i - \tau_{\text{run}}\big)\Big)$$

### 4. Indirect Contagion — Exponential Fire-Sale Price Spiral
When outflows exceed cash $C_i$ and Emergency Liquidity Assistance (ELA), institutions liquidate shared securities in pecking order. Net forced sales $Q_k^{\text{net}}(t)$ (after any central-bank Asset Purchase QE absorption $Q_k^{\text{QE}}$) depress asset $k$'s market price and immediately impair **all** institutions holding asset $k$:

$$Q_k^{\text{net}}(t) = \max\!\big(0,\; Q_k(t) - Q_k^{\text{QE}}(t)\big)$$

$$P_k(t+1) = P_k(t) \cdot \max\!\left(0.45,\; \exp\!\left(-\gamma_k \cdot \frac{Q_k^{\text{net}}(t)}{\text{ADV}_k}\right)\right)$$

$$\Delta E_j^{\text{FS}}(t) = A_{j,k}(t) \cdot \left(\frac{P_k(t+1)}{P_k(t)} - 1\right)$$

### 5. Direct Solvency Clearing — Eisenberg–Noe & Rogers–Veraart
Given interbank obligation matrix $O_{ij} = L_{ji}$, total obligations $\bar{p}_i = \sum_j O_{ij}$, relative liability matrix $\Pi_{ij} = O_{ij}/\bar{p}_i$, and external net assets $e_i$, the fixed-point clearing payment vector $p^*$ incorporates bankruptcy deadweight friction ($\alpha = \beta = 0.85$):

$$p_i^* = \begin{cases} \bar{p}_i & \text{if } e_i + \sum_{j} \Pi_{ji} p_j^* \ge \bar{p}_i \\ \min\!\Big(\bar{p}_i,\; \max\!\big(0,\; \alpha \max(e_i, 0) + \beta \sum_{j} \Pi_{ji} p_j^*\big)\Big) & \text{otherwise} \end{cases}$$

### 6. Pre-Default Distress Propagation — Differential DebtRank
To capture credit valuation deterioration before outright insolvency, incremental counterparty distress propagates through the interbank leverage matrix $W_{ij} = \min(1, L_{ij} / E_i(0))$:

$$h_i(t+1) = \min\!\left(1,\; h_i(t) + \sum_{j} W_{ij} \cdot \max\!\big(0,\; h_j(t) - h_j(t-1)\big)\right)$$

### 7. Systemic Risk & Crisis-Containment KPIs

$$\text{Contagion Amplification Factor (CAF)} = \frac{\text{Total Systemic Equity Destroyed}}{\text{Initial Exogenous Shock Loss}}$$

$$\text{Containment ROI} = \frac{\text{Systemic Loss}_{\text{baseline}} - \text{Systemic Loss}_{\text{policy}}}{\text{Public Capital Deployed}}$$

$$\text{VaR}_{95} = \operatorname{Quantile}_{0.95}(\mathcal{L}), \qquad \text{CVaR}_{99} = \mathbb{E}\!\left[\mathcal{L} \;\middle|\; \mathcal{L} \ge \text{VaR}_{99}\right]$$

---

## Repository Structure

```text
contagionx/
├── backend/
│   ├── main.py                # FastAPI REST gateway (8 endpoints, CORS-hardened, in-memory NetworkStore)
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
            ├── LogoMark.tsx          # Minimalist geometric ContagionX SVG mark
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

# Configure backend/.env from the template (never commit backend/.env)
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
  --region asia-south1 \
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
