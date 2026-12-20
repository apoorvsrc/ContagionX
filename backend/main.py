"""ContagionX Lean FastAPI Server (7 REST endpoints + in-memory NetworkStore)."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agents import (
    AgentAnalysisResponse,
    GeminiNotConfiguredError,
    get_configured_model,
    is_gemini_configured,
    run_gemini_agent,
)
from contagion_engine import run_simulation
from interventions import (
    CompareResponse,
    MonteCarloResponse,
    compare_interventions,
    optimize_intervention,
    run_monte_carlo,
)
from network_generator import build_core_periphery_network
from presets import get_presets
from schemas import (
    FinancialNetwork,
    InterventionSpec,
    RunResult,
    ShockSpec,
    SimulationConfig,
)

# Load backend/.env if present (never committed)
load_dotenv(Path(__file__).resolve().parent / ".env")
logger = logging.getLogger("contagionx")

app = FastAPI(
    title="ContagionX API",
    description="Systemic Financial Risk Digital Twin & Crisis Containment Engine",
    version="1.0.0",
)

# Strictly restrict CORS origins to ALLOWED_ORIGINS (never ["*"] with credentials)
_raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
ALLOWED_ORIGINS = [
    o.strip() for o in _raw_origins.split(",") if o.strip() and o.strip() != "*"
] or ["http://localhost:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
    logger.warning("Validation/value error: %s", exc)
    return JSONResponse(status_code=400, content={"detail": "Invalid simulation input parameters."})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server exception: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error while executing simulation."},
    )


class NetworkStore:
    """Zero-latency in-memory store for the 28-node network and recent simulation runs."""

    def __init__(self) -> None:
        self.network: FinancialNetwork = build_core_periphery_network(seed=42)
        self.runs: dict[str, RunResult] = {}

    def save(self, run: RunResult) -> None:
        self.runs[run.run_id] = run
        # Keep memory bounded to last 100 runs
        if len(self.runs) > 100:
            oldest = next(iter(self.runs))
            del self.runs[oldest]


STORE = NetworkStore()
_KNOWN_NODE_IDS = {nd.id for nd in STORE.network.nodes}
_KNOWN_ASSET_IDS = set(STORE.network.assets.keys())


def _validate_entities(
    shock_spec: Optional[ShockSpec] = None,
    policies: Optional[list[InterventionSpec]] = None,
) -> None:
    """Return 422 on unknown institution or asset IDs instead of silently ignoring them."""
    unknown_nodes: set[str] = set()
    unknown_assets: set[str] = set()
    if shock_spec:
        for sh in shock_spec.shocks:
            unknown_nodes.update(set(sh.target_ids) - _KNOWN_NODE_IDS)
            unknown_assets.update(set(sh.target_assets) - _KNOWN_ASSET_IDS)
    if policies:
        for pol in policies:
            for item in pol.interventions:
                unknown_nodes.update(set(item.target_ids) - _KNOWN_NODE_IDS)
                unknown_assets.update(set(item.target_assets) - _KNOWN_ASSET_IDS)
    if unknown_nodes or unknown_assets:
        parts = []
        if unknown_nodes:
            parts.append(f"Unknown institution ID(s): {sorted(unknown_nodes)}")
        if unknown_assets:
            parts.append(f"Unknown asset ID(s): {sorted(unknown_assets)}")
        raise HTTPException(status_code=422, detail="; ".join(parts))


# ---------- Request Models ----------


class SimulateRequest(BaseModel):
    shock_spec: ShockSpec
    intervention_spec: Optional[InterventionSpec] = None
    config: Optional[SimulationConfig] = None


class CompareRequest(BaseModel):
    shock_spec: ShockSpec
    policies: list[InterventionSpec] = Field(min_length=1, max_length=10)
    config: Optional[SimulationConfig] = None


class OptimizeRequest(BaseModel):
    shock_spec: ShockSpec
    budget: float = Field(default=50.0, ge=0.0, le=2000.0)
    config: Optional[SimulationConfig] = None


class MonteCarloRequest(BaseModel):
    shock_spec: Optional[ShockSpec] = None
    n_runs: int = Field(default=200, ge=10, le=1000)
    seed: int = Field(default=42, ge=0, le=10_000_000)


class AgentAnalyzeRequest(BaseModel):
    prompt: Optional[str] = Field(default=None, min_length=1, max_length=1000)
    run_id: Optional[str] = Field(default=None, max_length=64)
    previous_interaction_id: Optional[str] = Field(default=None, max_length=128)
    budget: float = Field(default=50.0, ge=0.0, le=2000.0)


# ---------- Core REST Endpoints ----------


@app.get("/api/health")
def health() -> dict:
    """Health & live Gemini configuration probe."""
    return {
        "status": "ok",
        "gemini_configured": is_gemini_configured(),
        "model": get_configured_model(),
    }


@app.get("/api/network")
def get_network() -> dict:
    """1. Returns initial 28-node graph, asset classes, and baseline DebtRank/centrality rankings."""
    net = STORE.network
    rankings = sorted(
        [
            {
                "id": nd.id,
                "name": nd.name,
                "tier": nd.tier.value,
                "total_assets": round(nd.total_assets, 2),
                "equity": round(nd.equity, 2),
                "leverage_ratio": round(nd.leverage_ratio, 4),
                "debtrank_score": nd.debtrank_score,
                "betweenness_centrality": nd.betweenness_centrality,
                "fire_sale_vulnerability": nd.fire_sale_vulnerability,
            }
            for nd in net.nodes
        ],
        key=lambda x: (x["debtrank_score"], x["betweenness_centrality"]),
        reverse=True,
    )
    return {
        "network": net.model_dump(),
        "system_assets": round(sum(nd.total_assets for nd in net.nodes), 2),
        "system_equity": round(sum(nd.equity for nd in net.nodes), 2),
        "vulnerability_rankings": rankings,
    }


@app.get("/api/presets")
def list_presets() -> dict:
    """2. Returns the 3 calibrated crisis presets + suggested comparison policies."""
    raw = get_presets()
    return {
        k: {
            "id": v["id"],
            "label": v["label"],
            "shock_spec": v["shock_spec"].model_dump(),
            "suggested_policy": v["suggested_policy"].model_dump(),
        }
        for k, v in raw.items()
    }


@app.post("/api/simulate", response_model=RunResult)
def simulate(req: SimulateRequest) -> RunResult:
    """3. Runs ShockSpec (+ optional InterventionSpec) and returns full round-by-round replay."""
    _validate_entities(
        req.shock_spec,
        [req.intervention_spec] if req.intervention_spec else None,
    )
    res = run_simulation(
        network=STORE.network,
        shock_spec=req.shock_spec,
        intervention_spec=req.intervention_spec,
        config=req.config,
    )
    STORE.save(res)
    return res


@app.post("/api/compare", response_model=CompareResponse)
def compare(req: CompareRequest) -> CompareResponse:
    """4. Runs Baseline vs. Policy Intervention(s) side-by-side returning Containment ROI."""
    _validate_entities(req.shock_spec, req.policies)
    report = compare_interventions(
        network=STORE.network,
        shock_spec=req.shock_spec,
        policies=req.policies,
        config=req.config,
    )
    STORE.save(report.baseline)
    for c in report.candidates:
        STORE.save(c)
    return report


@app.post("/api/optimize", response_model=CompareResponse)
def optimize(req: OptimizeRequest) -> CompareResponse:
    """5. Finds highest-ROI intervention allocation under user-specified budget cap."""
    _validate_entities(req.shock_spec)
    report = optimize_intervention(
        network=STORE.network,
        shock_spec=req.shock_spec,
        budget=req.budget,
        config=req.config,
    )
    STORE.save(report.baseline)
    for c in report.candidates:
        STORE.save(c)
    return report


@app.post("/api/monte-carlo", response_model=MonteCarloResponse)
def monte_carlo(req: MonteCarloRequest) -> MonteCarloResponse:
    """6. Runs 200 perturbed shock rollouts returning loss histogram, 95% VaR, and 99% CVaR."""
    _validate_entities(req.shock_spec)
    return run_monte_carlo(
        network=STORE.network,
        shock_spec=req.shock_spec,
        n_runs=req.n_runs,
        seed=req.seed,
    )


@app.post("/api/agents/analyze", response_model=AgentAnalysisResponse)
def agents_analyze(req: AgentAnalyzeRequest) -> AgentAnalysisResponse:
    """Runs live Google Gemini Interactions API function-calling investigation."""
    if not is_gemini_configured():
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured on the server.",
        )
    existing: RunResult | None = None
    if req.run_id:
        existing = STORE.runs.get(req.run_id)
        if existing is None:
            raise HTTPException(status_code=404, detail=f"Run ID '{req.run_id}' not found in memory")
    prompt_text = (
        req.prompt
        or (
            f"Analyze completed run {existing.run_id} ({existing.shock_spec.name}) and optimize containment."
            if existing is not None
            else None
        )
    )
    if not prompt_text:
        raise HTTPException(status_code=422, detail="Either 'prompt' or 'run_id' is required.")
    try:
        return run_gemini_agent(
            network=STORE.network,
            prompt=prompt_text,
            save_run_fn=STORE.save,
            existing_run=existing,
            previous_interaction_id=req.previous_interaction_id,
            budget=req.budget,
        )
    except GeminiNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
        exc_name = type(exc).__name__
        logger.warning("Upstream Gemini API failure (%s, status=%s)", exc_name, status_code)
        if status_code == 429 or "RateLimit" in exc_name or "ResourceExhausted" in exc_name:
            raise HTTPException(
                status_code=429,
                detail="Gemini API rate limit or quota exceeded. Please retry shortly.",
            ) from exc
        raise HTTPException(
            status_code=502,
            detail="Upstream Gemini API request failed. Please retry.",
        ) from exc


# ---------- Same-Origin Production Frontend Serving (Cloud Run / Single Container) ----------


def _resolve_static_dir() -> Optional[Path]:
    """Locate built Vite frontend dist/ (Docker /app/static or local ../frontend/dist)."""
    candidates = [
        Path(__file__).resolve().parent / "static",
        Path(__file__).resolve().parent.parent / "frontend" / "dist",
    ]
    for path in candidates:
        if (path / "index.html").is_file():
            return path.resolve()
    return None


_STATIC_DIR = _resolve_static_dir()
if _STATIC_DIR is not None:
    _assets_dir = _STATIC_DIR / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        """Serve built Vite SPA for non-/api routes on the same Cloud Run origin."""
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="API endpoint not found")
        if full_path:
            candidate = (_STATIC_DIR / full_path).resolve()
            if candidate.is_relative_to(_STATIC_DIR) and candidate.is_file():
                return FileResponse(str(candidate))
        return FileResponse(str(_STATIC_DIR / "index.html"))
