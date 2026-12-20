"""Real Google Gemini Interactions API Agent with Live Function Calling.

Zero mockups, zero canned responses, zero silent fake-AI fallbacks.
Every quantitative claim is computed by Gemini invoking the real Python contagion,
intervention-optimization, and Monte Carlo engines via Interactions API tool calls.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Callable, Optional

from pydantic import BaseModel, Field

from contagion_engine import run_simulation
from interventions import (
    CompareResponse,
    compare_interventions,
    optimize_intervention,
    run_monte_carlo,
)
from schemas import (
    EdgeLayer,
    FinancialNetwork,
    InterventionItem,
    InterventionSpec,
    InterventionType,
    RunResult,
    ShockItem,
    ShockSpec,
    ShockType,
)

DEFAULT_GEMINI_MODEL = "gemini-helium"


class GeminiNotConfiguredError(RuntimeError):
    """Raised when GEMINI_API_KEY is missing or unset."""


class ToolCallRecord(BaseModel):
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    summary: str
    duration_ms: float


class GeminiTelemetry(BaseModel):
    model: str
    interaction_id: str
    tools_called: list[ToolCallRecord] = Field(default_factory=list)
    latency_ms: float
    total_tokens: int


class NodeCitation(BaseModel):
    run_id: str
    round: int
    node_id: str
    node_name: str
    channel: str
    order: int
    amount: float
    note: str


class AgentAnalysisResponse(BaseModel):
    prompt: str
    interaction_id: str
    narrative_markdown: str
    briefing_markdown: str
    telemetry: GeminiTelemetry
    citations: list[NodeCitation] = Field(default_factory=list)
    baseline_run: Optional[RunResult] = None
    optimization: Optional[CompareResponse] = None


def get_configured_model() -> str:
    return os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL


def is_gemini_configured() -> bool:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return bool(key) and key != "your_key_here"


def _build_system_instruction(network: FinancialNetwork) -> str:
    inst_lines = ", ".join(
        f"{n.id} ({n.name}, {n.tier.value}, Assets ${n.total_assets:.0f}B, Eq ${n.equity:.1f}B, DR {n.debtrank_score:.2f})"
        for n in network.nodes
    )
    asset_lines = ", ".join(
        f"{a.id} (dur={a.duration}y, gamma={a.gamma})" for a in network.assets.values()
    )
    return (
        "You are ContagionX's Senior Systemic Financial Risk Analyst & Crisis Strategist. "
        "You have direct access to live quantitative simulation tools over a 28-node Core-Periphery "
        "financial network digital twin.\n\n"
        f"INSTITUTIONS (24): {inst_lines}\n"
        f"SHARED ASSET POOLS (4): {asset_lines}\n\n"
        "STRICT RULES:\n"
        "1. NEVER invent, estimate, or calculate balance-sheet losses, defaults, VaR, or ROI in prose. "
        "ALWAYS call the provided simulation tools to compute exact numbers.\n"
        "2. For any stress scenario request, call `run_stress_simulation` and `optimize_containment_budget` "
        "(or `compare_policy_interventions` for specific policy counterfactuals).\n"
        "3. Cite exact institution IDs (e.g. `REG_1`, `CCP_1`, `GSIB_1`), round numbers (`t=1`, `t=2`), "
        "channels (`FIRE_SALE`, `INTERBANK_CREDIT`, `LIQUIDITY_RUN`, `FUNDING_FREEZE`, `DEBTRANK`), "
        "and exact dollar/percentage figures returned by the tools.\n"
        "4. Present your final brief in crisp institutional Markdown with sections: "
        "Executive Summary, Multi-Order Contagion Pathways, Policy Containment & ROI Comparison, "
        "and Risk Audit & Caveats."
    )


TOOLS_SCHEMA: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "run_stress_simulation",
        "description": (
            "Run the exact multi-round financial contagion engine (rates/crashes -> deposit runs -> "
            "fire-sales -> Eisenberg-Noe clearing -> DebtRank) for a list of exogenous shocks."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Short descriptive scenario name"},
                "shocks": {
                    "type": "array",
                    "description": "List of exogenous shocks to apply",
                    "items": {
                        "type": "object",
                        "properties": {
                            "shock_type": {
                                "type": "string",
                                "enum": [t.value for t in ShockType],
                            },
                            "target_ids": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "Optional institution IDs (e.g. ['REG_1', 'REG_2'])",
                            },
                            "target_tiers": {
                                "type": "array",
                                "items": {"type": "string", "enum": ["GSIB", "REGIONAL", "NBFI", "CCP_HUB"]},
                            },
                            "target_assets": {
                                "type": "array",
                                "items": {
                                    "type": "string",
                                    "enum": [
                                        "US_TREASURY_LONG",
                                        "AGENCY_MBS",
                                        "COMMERCIAL_REAL_ESTATE",
                                        "TECH_CORP_CREDIT",
                                    ],
                                },
                            },
                            "magnitude": {
                                "type": "number",
                                "description": "Decimal rate hike (0.03 = +300 bps) or fraction in (0, 1]; 1.0 for NODE_DEFAULT",
                            },
                            "trigger_round": {"type": "integer", "description": "Round to trigger shock (default 0)"},
                        },
                        "required": ["shock_type", "magnitude"],
                    },
                },
            },
            "required": ["name", "shocks"],
        },
    },
    {
        "type": "function",
        "name": "optimize_containment_budget",
        "description": (
            "Run the budget-constrained policy optimizer comparing ELA, Equity Recapitalization, "
            "Deposit Backstop, Asset Purchase QE, and Surgical Rescue under a capital budget ($B)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "shock_name": {"type": "string"},
                "shocks": {
                    "type": "array",
                    "items": {"type": "object"},
                    "description": "Same shocks array used in run_stress_simulation",
                },
                "budget": {"type": "number", "description": "Public capital budget cap in $B (e.g. 50.0)"},
            },
            "required": ["shock_name", "shocks", "budget"],
        },
    },
    {
        "type": "function",
        "name": "compare_policy_interventions",
        "description": (
            "Run an exact counterfactual A/B comparison for a specific custom crisis-containment "
            "policy (with custom activation_round, targets, and budget) against unmitigated baseline."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "shock_name": {"type": "string"},
                "shocks": {"type": "array", "items": {"type": "object"}},
                "policy_name": {"type": "string"},
                "interventions": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "intervention_type": {
                                "type": "string",
                                "enum": [t.value for t in InterventionType],
                            },
                            "target_ids": {"type": "array", "items": {"type": "string"}},
                            "target_tiers": {"type": "array", "items": {"type": "string"}},
                            "target_assets": {"type": "array", "items": {"type": "string"}},
                            "budget": {"type": "number"},
                            "activation_round": {"type": "integer"},
                        },
                        "required": ["intervention_type", "budget"],
                    },
                },
            },
            "required": ["shock_name", "shocks", "policy_name", "interventions"],
        },
    },
    {
        "type": "function",
        "name": "run_monte_carlo_var",
        "description": (
            "Run perturbed Monte Carlo stress simulations around a shock scenario to compute "
            "mean loss, 95% Systemic VaR, 99% CVaR, and per-node default probabilities."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "shocks": {"type": "array", "items": {"type": "object"}},
                "n_runs": {"type": "integer", "description": "Number of Monte Carlo rollouts (20-200)"},
            },
            "required": ["shocks"],
        },
    },
    {
        "type": "function",
        "name": "inspect_institution_balance_sheet",
        "description": (
            "Inspect the exact balance sheet, liquidity ratios, DebtRank, centrality, and top "
            "bilateral credit/funding counterparties for a specific institution ID."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "institution_id": {"type": "string", "description": "Institution ID, e.g. 'CCP_1' or 'REG_1'"},
            },
            "required": ["institution_id"],
        },
    },
]


def _extract_citations(run: RunResult, network: FinancialNetwork) -> list[NodeCitation]:
    node_names = {n.id: n.name for n in network.nodes}
    events = sorted(
        [e for e in run.edge_losses if e.channel != "INTERVENTION" and e.target in node_names],
        key=lambda e: e.amount,
        reverse=True,
    )[:8]
    return [
        NodeCitation(
            run_id=run.run_id,
            round=ev.round,
            node_id=ev.target,
            node_name=node_names[ev.target],
            channel=ev.channel,
            order=ev.order,
            amount=round(ev.amount, 2),
            note=ev.note,
        )
        for ev in events
    ]


def _parse_shocks(raw_shocks: list[dict[str, Any]]) -> list[ShockItem]:
    items: list[ShockItem] = []
    for s in raw_shocks:
        items.append(
            ShockItem(
                shock_type=ShockType(s["shock_type"]),
                target_ids=s.get("target_ids") or [],
                target_tiers=s.get("target_tiers") or [],
                target_assets=s.get("target_assets") or [],
                magnitude=float(s["magnitude"]),
                trigger_round=int(s.get("trigger_round", 0)),
                description=str(s.get("description", "")),
            )
        )
    return items


def _summarize_run(run: RunResult) -> dict[str, Any]:
    m = run.metrics
    return {
        "run_id": run.run_id,
        "scenario": run.shock_spec.name,
        "initial_system_equity_B": m.initial_system_equity,
        "total_equity_destroyed_B": m.total_equity_destroyed,
        "equity_loss_pct": m.equity_loss_pct,
        "contagion_amplification_factor": m.contagion_amplification_factor,
        "default_count": m.default_count,
        "distressed_count": m.distressed_count,
        "undercapitalized_count": m.undercapitalized_count,
        "cascade_depth_rounds": m.cascade_depth,
        "total_fire_sale_volume_B": m.total_fire_sale_volume,
        "loss_by_order_B": m.loss_by_order,
        "loss_by_channel_B": m.loss_by_channel,
        "final_asset_prices": {aid: hist[-1] for aid, hist in run.asset_price_history.items()},
        "top_impacted_nodes": [
            {
                "id": r.id,
                "name": r.name,
                "tier": r.tier.value,
                "equity_loss_B": r.equity_loss,
                "equity_loss_pct": r.equity_loss_pct,
                "status": r.status.value,
                "loss_transmitted_B": r.loss_transmitted,
            }
            for r in m.node_rankings[:6]
        ],
    }


def run_gemini_agent(
    network: FinancialNetwork,
    prompt: str,
    save_run_fn: Callable[[RunResult], None],
    existing_run: Optional[RunResult] = None,
    previous_interaction_id: Optional[str] = None,
    budget: float = 50.0,
) -> AgentAnalysisResponse:
    """Execute a live Google Gemini Interactions API session with real Python tool calls."""
    if not is_gemini_configured():
        raise GeminiNotConfiguredError("GEMINI_API_KEY is not configured on the server.")

    from google import genai

    t_start = time.perf_counter()
    model = get_configured_model()
    client = genai.Client()
    sys_instruction = _build_system_instruction(network)

    latest_baseline: Optional[RunResult] = existing_run
    latest_optimization: Optional[CompareResponse] = None
    citations: list[NodeCitation] = (
        _extract_citations(existing_run, network) if existing_run is not None else []
    )
    tools_called: list[ToolCallRecord] = []
    total_tokens = 0

    def _execute_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
        nonlocal latest_baseline, latest_optimization, citations
        t0 = time.perf_counter()

        try:
            if name == "run_stress_simulation":
                shocks = _parse_shocks(args.get("shocks", []))
                spec = ShockSpec(name=args.get("name", "Gemini Stress Scenario"), shocks=shocks)
                res = run_simulation(network, spec)
                save_run_fn(res)
                latest_baseline = res
                citations = _extract_citations(res, network)
                out = _summarize_run(res)
                summary = f"Loss ${res.metrics.total_equity_destroyed:.1f}B ({res.metrics.default_count} defaults, CAF {res.metrics.contagion_amplification_factor:.2f}x)"

            elif name == "optimize_containment_budget":
                shocks = _parse_shocks(args.get("shocks", []))
                spec = ShockSpec(name=args.get("shock_name", "Scenario"), shocks=shocks)
                b = float(args.get("budget", budget))
                opt = optimize_intervention(network, spec, budget=b)
                save_run_fn(opt.baseline)
                for c in opt.candidates:
                    save_run_fn(c)
                if latest_baseline is None:
                    latest_baseline = opt.baseline
                    citations = _extract_citations(opt.baseline, network)
                latest_optimization = opt
                out = {
                    "best_policy_name": opt.best_policy_name,
                    "best_roi": opt.best_roi,
                    "baseline_loss_B": opt.baseline.metrics.total_equity_destroyed,
                    "baseline_defaults": opt.baseline.metrics.default_count,
                    "strategies": [d.model_dump() for d in opt.deltas],
                }
                summary = f"Best '{opt.best_policy_name}' (ROI {opt.best_roi:.2f}x under ${b:.0f}B)"

            elif name == "compare_policy_interventions":
                shocks = _parse_shocks(args.get("shocks", []))
                spec = ShockSpec(name=args.get("shock_name", "Scenario"), shocks=shocks)
                pol_items = [
                    InterventionItem(
                        intervention_type=InterventionType(it["intervention_type"]),
                        target_ids=it.get("target_ids") or [],
                        target_tiers=it.get("target_tiers") or [],
                        target_assets=it.get("target_assets") or [],
                        budget=float(it.get("budget", budget)),
                        activation_round=int(it.get("activation_round", 0)),
                    )
                    for it in args.get("interventions", [])
                ]
                pol = InterventionSpec(name=args.get("policy_name", "Custom Policy"), interventions=pol_items)
                cmp_res = compare_interventions(network, spec, [pol])
                save_run_fn(cmp_res.baseline)
                for c in cmp_res.candidates:
                    save_run_fn(c)
                latest_optimization = cmp_res
                if latest_baseline is None:
                    latest_baseline = cmp_res.baseline
                    citations = _extract_citations(cmp_res.baseline, network)
                d = cmp_res.deltas[0]
                out = d.model_dump()
                summary = f"Saved ${d.losses_prevented:.1f}B ({d.defaults_prevented} defaults, ROI {d.containment_roi:.2f}x)"

            elif name == "run_monte_carlo_var":
                shocks = _parse_shocks(args.get("shocks", []))
                spec = ShockSpec(name="MC Probe", shocks=shocks)
                n_runs = max(20, min(200, int(args.get("n_runs", 100))))
                mc = run_monte_carlo(network, spec, n_runs=n_runs, seed=42)
                out = {
                    "n_runs": mc.n_runs,
                    "mean_loss_B": mc.mean_loss,
                    "var_95_B": mc.var_95,
                    "cvar_99_B": mc.cvar_99,
                    "mean_defaults": mc.mean_defaults,
                    "top_default_prob_nodes": [p.model_dump() for p in mc.node_default_probs[:5]],
                }
                summary = f"{mc.n_runs} runs: 95% VaR ${mc.var_95:.1f}B, 99% CVaR ${mc.cvar_99:.1f}B"

            elif name == "inspect_institution_balance_sheet":
                iid = str(args.get("institution_id", ""))
                node = next((n for n in network.nodes if n.id == iid), None)
                if node is None:
                    out = {"error": f"Institution '{iid}' not found."}
                    summary = f"Not found: {iid}"
                else:
                    credit_out = [
                        {"to": e.target, "amount_B": e.weight}
                        for e in network.edges
                        if e.source == iid and e.layer == EdgeLayer.INTERBANK_CREDIT
                    ]
                    credit_in = [
                        {"from": e.source, "amount_B": e.weight}
                        for e in network.edges
                        if e.target == iid and e.layer == EdgeLayer.INTERBANK_CREDIT
                    ]
                    out = {
                        "id": node.id,
                        "name": node.name,
                        "tier": node.tier.value,
                        "total_assets_B": round(node.total_assets, 2),
                        "equity_B": round(node.equity, 2),
                        "leverage_ratio": round(node.leverage_ratio, 4),
                        "lcr": round(node.lcr, 3),
                        "uninsured_deposits_B": round(node.uninsured_deposits, 2),
                        "wholesale_funding_B": round(node.wholesale_funding, 2),
                        "securities_B": node.securities,
                        "debtrank_score": node.debtrank_score,
                        "betweenness_centrality": node.betweenness_centrality,
                        "top_credit_exposures_out": sorted(credit_out, key=lambda x: x["amount_B"], reverse=True)[:5],
                        "top_credit_exposures_in": sorted(credit_in, key=lambda x: x["amount_B"], reverse=True)[:5],
                    }
                    summary = f"{node.id}: Assets ${node.total_assets:.0f}B, Eq ${node.equity:.1f}B, DR {node.debtrank_score:.2f}"
            else:
                out = {"error": f"Unknown tool: {name}"}
                summary = f"Unknown tool: {name}"
        except Exception as exc:
            out = {"error": f"{type(exc).__name__}: {exc}"}
            summary = f"Tool input error ({type(exc).__name__}); returned to model for self-correction"

        tools_called.append(
            ToolCallRecord(
                name=name,
                arguments=args,
                summary=summary,
                duration_ms=round((time.perf_counter() - t0) * 1000.0, 1),
            )
        )
        return out

    # Build initial input (anchoring to existing_run telemetry when analyzing a completed run)
    if existing_run is not None and previous_interaction_id is None:
        initial_input = (
            f"Analyze the completed stress simulation `{existing_run.run_id}` ({existing_run.shock_spec.name}). "
            f"Baseline telemetry: {json.dumps(_summarize_run(existing_run))}. "
            f"Shocks used: {json.dumps([s.model_dump() for s in existing_run.shock_spec.shocks])}. "
            f"Call `optimize_containment_budget` with budget=${budget:.1f}B to find the best crisis-containment "
            f"policy, then write a concise, grounded executive Risk Attribution & Brief. "
            f"User focus: {prompt}"
        )
    else:
        initial_input = f"{prompt}\n(Default containment budget cap if optimizing: ${budget:.1f}B.)"

    kwargs: dict[str, Any] = {
        "model": model,
        "system_instruction": sys_instruction,
        "tools": TOOLS_SCHEMA,
        "input": initial_input,
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id

    interaction = client.interactions.create(**kwargs)
    if getattr(interaction, "usage", None) and getattr(interaction.usage, "total_tokens", None):
        total_tokens += int(interaction.usage.total_tokens)

    # Tool-calling execution loop (up to 8 consecutive tool turns)
    for _ in range(8):
        steps = getattr(interaction, "steps", None) or []
        fn_calls = [st for st in steps if getattr(st, "type", None) == "function_call"]
        if not fn_calls:
            break

        tool_results = []
        for call in fn_calls:
            call_args = getattr(call, "arguments", None) or {}
            if isinstance(call_args, str):
                call_args = json.loads(call_args)
            result_obj = _execute_tool(call.name, dict(call_args))
            tool_results.append(
                {
                    "type": "function_result",
                    "call_id": call.id,
                    "name": call.name,
                    "result": json.dumps(result_obj),
                }
            )

        interaction = client.interactions.create(
            model=model,
            system_instruction=sys_instruction,
            tools=TOOLS_SCHEMA,
            previous_interaction_id=interaction.id,
            input=tool_results,
        )
        if getattr(interaction, "usage", None) and getattr(interaction.usage, "total_tokens", None):
            total_tokens += int(interaction.usage.total_tokens)

    narrative = (getattr(interaction, "output_text", None) or "").strip()
    if not narrative:
        narrative = "Analysis completed with no text output from model."

    latency_ms = round((time.perf_counter() - t_start) * 1000.0, 1)
    telemetry = GeminiTelemetry(
        model=model,
        interaction_id=str(interaction.id),
        tools_called=tools_called,
        latency_ms=latency_ms,
        total_tokens=total_tokens,
    )

    briefing_md = (
        f"{narrative}\n\n---\n"
        f"*Generated live via Google Gemini Interactions API (`{model}`) · "
        f"Interaction `{interaction.id}` · {len(tools_called)} tool call(s) · "
        f"{latency_ms:.0f} ms · {total_tokens} tokens*\n"
    )

    return AgentAnalysisResponse(
        prompt=prompt,
        interaction_id=str(interaction.id),
        narrative_markdown=narrative,
        briefing_markdown=briefing_md,
        telemetry=telemetry,
        citations=citations,
        baseline_run=latest_baseline,
        optimization=latest_optimization,
    )
