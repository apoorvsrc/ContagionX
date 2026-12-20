"""Crisis-Containment A/B Comparator, Greedy Budget Optimizer, and Fast 200-Run Monte Carlo VaR."""

from __future__ import annotations

import copy
import time

import numpy as np
from pydantic import BaseModel, Field

from contagion_engine import run_simulation
from schemas import (
    FinancialNetwork,
    InstitutionStatus,
    InstitutionTier,
    InterventionItem,
    InterventionSpec,
    InterventionType,
    RunResult,
    ShockItem,
    ShockSpec,
    ShockType,
    SimulationConfig,
)


class CounterfactualDelta(BaseModel):
    baseline_run_id: str
    policy_run_id: str
    policy_name: str
    baseline_equity_loss: float
    policy_equity_loss: float
    losses_prevented: float
    equity_loss_reduction_pct: float
    baseline_defaults: int
    policy_defaults: int
    defaults_prevented: int
    public_capital_deployed: float
    containment_roi: float
    order_savings: dict[str, float] = Field(default_factory=dict)
    asset_price_protection: dict[str, float] = Field(default_factory=dict)


class CompareResponse(BaseModel):
    baseline: RunResult
    candidates: list[RunResult]
    deltas: list[CounterfactualDelta]
    best_policy_name: str
    best_roi: float


class HistogramBin(BaseModel):
    bin_start: float
    bin_end: float
    count: int


class NodeDefaultProb(BaseModel):
    id: str
    name: str
    tier: InstitutionTier
    default_probability: float
    expected_equity_loss_pct: float


class MonteCarloResponse(BaseModel):
    n_runs: int
    elapsed_ms: float
    mean_loss: float
    std_loss: float
    var_95: float
    cvar_99: float
    mean_defaults: float
    max_defaults: int
    histogram: list[HistogramBin] = Field(default_factory=list)
    node_default_probs: list[NodeDefaultProb] = Field(default_factory=list)


def compute_delta(baseline: RunResult, policy_run: RunResult) -> CounterfactualDelta:
    """Compute counterfactual A/B delta and Containment ROI."""
    b_loss = baseline.metrics.total_equity_destroyed
    p_loss = policy_run.metrics.total_equity_destroyed
    saved = max(0.0, b_loss - p_loss)
    red_pct = (saved / b_loss * 100.0) if b_loss > 1e-9 else 0.0
    cap = policy_run.metrics.public_capital_deployed
    roi = (saved / cap) if cap > 1e-6 else (saved if saved > 0 else 0.0)

    order_savings = {
        k: round(
            baseline.metrics.loss_by_order.get(k, 0.0)
            - policy_run.metrics.loss_by_order.get(k, 0.0),
            4,
        )
        for k in ("1st_order", "2nd_order", "3rd_plus_order")
    }
    price_prot = {
        aid: round(
            policy_run.asset_price_history.get(aid, hist)[-1] - hist[-1],
            4,
        )
        for aid, hist in baseline.asset_price_history.items()
    }

    return CounterfactualDelta(
        baseline_run_id=baseline.run_id,
        policy_run_id=policy_run.run_id,
        policy_name=(
            policy_run.intervention_spec.name if policy_run.intervention_spec else "Policy"
        ),
        baseline_equity_loss=round(b_loss, 4),
        policy_equity_loss=round(p_loss, 4),
        losses_prevented=round(saved, 4),
        equity_loss_reduction_pct=round(red_pct, 2),
        baseline_defaults=baseline.metrics.default_count,
        policy_defaults=policy_run.metrics.default_count,
        defaults_prevented=baseline.metrics.default_count - policy_run.metrics.default_count,
        public_capital_deployed=round(cap, 4),
        containment_roi=round(roi, 4),
        order_savings=order_savings,
        asset_price_protection=price_prot,
    )


def compare_interventions(
    network: FinancialNetwork,
    shock_spec: ShockSpec,
    policies: list[InterventionSpec],
    config: SimulationConfig | None = None,
) -> CompareResponse:
    """Run deterministic paired Baseline vs. Policy simulations."""
    cfg = config or SimulationConfig()
    baseline = run_simulation(network, shock_spec, intervention_spec=None, config=cfg)

    candidates: list[RunResult] = []
    deltas: list[CounterfactualDelta] = []
    for pol in policies:
        res = run_simulation(network, shock_spec, intervention_spec=pol, config=cfg)
        candidates.append(res)
        deltas.append(compute_delta(baseline, res))

    if deltas:
        best = max(deltas, key=lambda d: (d.containment_roi, d.losses_prevented))
        best_name, best_roi = best.policy_name, best.containment_roi
    else:
        best_name, best_roi = "None", 0.0

    return CompareResponse(
        baseline=baseline,
        candidates=candidates,
        deltas=deltas,
        best_policy_name=best_name,
        best_roi=best_roi,
    )


def optimize_intervention(
    network: FinancialNetwork,
    shock_spec: ShockSpec,
    budget: float = 50.0,
    config: SimulationConfig | None = None,
) -> CompareResponse:
    """Greedy budget-constrained optimizer over top-6 vulnerable/DebtRank nodes.

    Evaluates ELA, Equity Recapitalization, Deposit Backstop, Asset Purchase QE,
    and Hybrid strategies under `budget`, ranking by Containment ROI.
    """
    cfg = config or SimulationConfig()
    baseline = run_simulation(network, shock_spec, intervention_spec=None, config=cfg)

    # Identify top-6 vulnerable / highest-DebtRank bottlenecks
    ranked = sorted(
        baseline.metrics.node_rankings,
        key=lambda r: (r.equity_loss + r.loss_transmitted * 0.7 + r.debtrank_score * 30.0),
        reverse=True,
    )
    top_6_ids = [r.id for r in ranked[:6]]
    top_3_ids = top_6_ids[:3]

    # Identify hardest-hit tradable assets for QE targeting
    asset_drops = sorted(
        [
            (aid, hist[0] - hist[-1])
            for aid, hist in baseline.asset_price_history.items()
            if len(hist) >= 2
        ],
        key=lambda x: x[1],
        reverse=True,
    )
    top_assets = [aid for aid, d in asset_drops[:2] if d > 0.005] or [
        "AGENCY_MBS",
        "COMMERCIAL_REAL_ESTATE",
    ]

    # Candidate policy suite under budget cap
    policies: list[InterventionSpec] = [
        InterventionSpec(
            name=f"Targeted ELA (Top-6 Bottlenecks, ${budget:.0f}B)",
            description="Emergency Liquidity Assistance to top-6 vulnerable/DebtRank nodes to halt forced fire-sales.",
            interventions=[
                InterventionItem(
                    intervention_type=InterventionType.LIQUIDITY_INJECTION,
                    target_ids=top_6_ids,
                    budget=budget,
                    activation_round=0,
                )
            ],
        ),
        InterventionSpec(
            name=f"Targeted Equity Recap (Top-3 Hubs, ${budget:.0f}B)",
            description="Concentrated Tier-1 equity recapitalization on top-3 systemic nodes.",
            interventions=[
                InterventionItem(
                    intervention_type=InterventionType.EQUITY_RECAPITALIZATION,
                    target_ids=top_3_ids,
                    budget=budget,
                    activation_round=0,
                )
            ],
        ),
        InterventionSpec(
            name=f"Deposit Backstop + Targeted ELA (${budget:.0f}B)",
            description="Uninsured deposit guarantee on top-6 nodes plus ELA liquidity buffer.",
            interventions=[
                InterventionItem(
                    intervention_type=InterventionType.DEPOSIT_BACKSTOP,
                    target_ids=top_6_ids,
                    budget=round(budget * 0.25, 2),
                    activation_round=0,
                ),
                InterventionItem(
                    intervention_type=InterventionType.LIQUIDITY_INJECTION,
                    target_ids=top_6_ids,
                    budget=round(budget * 0.75, 2),
                    activation_round=0,
                ),
            ],
        ),
        InterventionSpec(
            name=f"Asset Purchase Facility / QE ({', '.join(top_assets)}, ${budget:.0f}B)",
            description="Central bank market-maker absorbs forced fire-sales in distressed asset classes.",
            interventions=[
                InterventionItem(
                    intervention_type=InterventionType.ASSET_PURCHASE_QE,
                    target_assets=top_assets,
                    budget=budget,
                    activation_round=0,
                )
            ],
        ),
        InterventionSpec(
            name=f"Hybrid Backstop + QE + Recap (${budget:.0f}B)",
            description="Multi-lever containment combining deposit backstop, targeted recap, and asset QE.",
            interventions=[
                InterventionItem(
                    intervention_type=InterventionType.DEPOSIT_BACKSTOP,
                    target_ids=top_6_ids,
                    budget=round(budget * 0.20, 2),
                    activation_round=0,
                ),
                InterventionItem(
                    intervention_type=InterventionType.EQUITY_RECAPITALIZATION,
                    target_ids=top_3_ids,
                    budget=round(budget * 0.40, 2),
                    activation_round=0,
                ),
                InterventionItem(
                    intervention_type=InterventionType.ASSET_PURCHASE_QE,
                    target_assets=top_assets,
                    budget=round(budget * 0.40, 2),
                    activation_round=0,
                ),
            ],
        ),
    ]

    # Greedy single-node + pair refinement over top-6 nodes for maximum ROI
    best_greedy_policy: InterventionSpec | None = None
    best_greedy_roi = -1.0
    for nid in top_6_ids:
        cand = InterventionSpec(
            name=f"Precision Single-Node Backstop+Recap ({nid}, ${min(budget, 30.0):.0f}B)",
            description=f"Surgical containment targeting highest-marginal-gain node {nid}.",
            interventions=[
                InterventionItem(
                    intervention_type=InterventionType.DEPOSIT_BACKSTOP,
                    target_ids=[nid],
                    budget=round(min(budget, 30.0) * 0.25, 2),
                    activation_round=0,
                ),
                InterventionItem(
                    intervention_type=InterventionType.EQUITY_RECAPITALIZATION,
                    target_ids=[nid],
                    budget=round(min(budget, 30.0) * 0.75, 2),
                    activation_round=0,
                ),
            ],
        )
        res = run_simulation(network, shock_spec, intervention_spec=cand, config=cfg)
        d = compute_delta(baseline, res)
        if d.containment_roi > best_greedy_roi and d.losses_prevented > 1.0:
            best_greedy_roi = d.containment_roi
            best_greedy_policy = cand

    if best_greedy_policy is not None:
        policies.append(best_greedy_policy)

    return compare_interventions(network, shock_spec, policies, config=cfg)


def run_monte_carlo(
    network: FinancialNetwork,
    shock_spec: ShockSpec | None = None,
    n_runs: int = 200,
    seed: int = 42,
) -> MonteCarloResponse:
    """Fast 200-run perturbed Monte Carlo stress runner returning VaR (95%) and CVaR (99%)."""
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    n_nodes = len(network.nodes)
    id_to_idx = {nd.id: i for i, nd in enumerate(network.nodes)}
    cfg = SimulationConfig(max_rounds=6)

    base_shocks = shock_spec.shocks if (shock_spec and shock_spec.shocks) else [
        ShockItem(shock_type=ShockType.INTEREST_RATE_HIKE, magnitude=0.025, trigger_round=0),
        ShockItem(
            shock_type=ShockType.DEPOSIT_RUN,
            target_ids=["REG_1", "REG_2"],
            magnitude=0.35,
            trigger_round=0,
        ),
    ]

    losses = np.zeros(n_runs, dtype=float)
    defaults = np.zeros(n_runs, dtype=int)
    node_defaults = np.zeros((n_runs, n_nodes), dtype=float)
    node_loss_pct = np.zeros((n_runs, n_nodes), dtype=float)

    for s in range(n_runs):
        # Perturb shock severities log-normally (sigma ~ 0.25) and fire-sale elasticity
        perturbed_shocks: list[ShockItem] = []
        for sh in base_shocks:
            scale = float(np.clip(rng.normal(1.0, 0.25), 0.35, 1.75))
            if sh.shock_type == ShockType.NODE_DEFAULT:
                mag = 1.0
            elif sh.shock_type == ShockType.INTEREST_RATE_HIKE:
                mag = round(float(np.clip(sh.magnitude * scale, 0.005, 0.06)), 4)
            else:
                mag = round(float(np.clip(sh.magnitude * scale, 0.05, 0.80)), 3)
            perturbed_shocks.append(sh.model_copy(update={"magnitude": mag}))

        fs_mult = float(np.clip(rng.normal(1.0, 0.20), 0.55, 1.65))
        run_cfg = cfg.model_copy(update={"fire_sale_multiplier": fs_mult})
        spec = ShockSpec(name=f"MC_{s}", shocks=perturbed_shocks, seed=seed + s)
        res = run_simulation(network, spec, config=run_cfg)

        losses[s] = res.metrics.total_equity_destroyed
        defaults[s] = res.metrics.default_count
        for nd in res.rounds[-1].nodes:
            idx = id_to_idx[nd.id]
            node_loss_pct[s, idx] = nd.equity_loss_pct
            if nd.status == InstitutionStatus.DEFAULTED:
                node_defaults[s, idx] = 1.0

    var_95 = float(np.percentile(losses, 95))
    var_99 = float(np.percentile(losses, 99))
    tail_99 = losses[losses >= var_99]
    cvar_99 = float(tail_99.mean()) if len(tail_99) > 0 else var_99

    counts, edges = np.histogram(losses, bins=12)
    hist = [
        HistogramBin(
            bin_start=round(float(edges[i]), 2),
            bin_end=round(float(edges[i + 1]), 2),
            count=int(counts[i]),
        )
        for i in range(len(counts))
    ]

    node_probs = [
        NodeDefaultProb(
            id=nd.id,
            name=nd.name,
            tier=nd.tier,
            default_probability=round(float(node_defaults[:, i].mean()), 4),
            expected_equity_loss_pct=round(float(node_loss_pct[:, i].mean()), 2),
        )
        for i, nd in enumerate(network.nodes)
    ]
    node_probs.sort(key=lambda x: (x.default_probability, x.expected_equity_loss_pct), reverse=True)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return MonteCarloResponse(
        n_runs=n_runs,
        elapsed_ms=round(elapsed_ms, 1),
        mean_loss=round(float(losses.mean()), 2),
        std_loss=round(float(losses.std()), 2),
        var_95=round(var_95, 2),
        cvar_99=round(cvar_99, 2),
        mean_defaults=round(float(defaults.mean()), 2),
        max_defaults=int(defaults.max()),
        histogram=hist,
        node_default_probs=node_probs,
    )
