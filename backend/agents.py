"""4-Agent Explainable Multi-Agent Pipeline for ContagionX.

Stages (Zero Freehand Math — every figure read directly from simulation telemetry):
1. Scenario Translator Agent -> NL query to validated ShockSpec (Gemini API + deterministic fallback)
2. Contagion Analyst Agent   -> Exact round/node/channel causal narrative + clickable UI citations
3. Crisis Strategist Agent   -> Invokes optimize_intervention & compare_interventions to rank policies by ROI
4. Risk Auditor Agent        -> Runs 1.5x fire-sale elasticity sensitivity test & flags fragility/moral hazard
"""

from __future__ import annotations

import os
import re
from typing import Any

from pydantic import BaseModel, Field

from contagion_engine import run_simulation
from interventions import CompareResponse, optimize_intervention
from schemas import (
    FinancialNetwork,
    InstitutionTier,
    RunResult,
    ShockItem,
    ShockSpec,
    ShockType,
    SimulationConfig,
)


class NodeCitation(BaseModel):
    run_id: str
    round: int
    node_id: str
    node_name: str
    channel: str
    order: int
    amount: float
    note: str


class AgentStageOutput(BaseModel):
    agent: str
    tool_used: str
    summary: str
    bullets: list[str] = Field(default_factory=list)
    metrics: dict[str, Any] = Field(default_factory=dict)


class AgentAnalysisResponse(BaseModel):
    llm_mode: str  # "gemini" | "grounded_deterministic"
    prompt: str
    shock_spec: ShockSpec
    baseline_run: RunResult
    optimization: CompareResponse
    sensitivity_audit: dict[str, Any]
    citations: list[NodeCitation] = Field(default_factory=list)
    stages: list[AgentStageOutput] = Field(default_factory=list)
    briefing_markdown: str


def _fallback_translate(prompt: str, network: FinancialNetwork) -> ShockSpec:
    """Deterministic NLP fallback turning natural-language stress queries into typed ShockSpec."""
    text = prompt.lower()
    shocks: list[ShockItem] = []

    # 1. Interest-rate hike (bps or %)
    bps_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:bps|bp|basis\s*points?)", text)
    pct_m = re.search(r"(\d+(?:\.\d+)?)\s*%\s*(?:rate|interest|yield|hike)", text)
    if bps_m:
        bps = float(bps_m.group(1))
        shocks.append(
            ShockItem(
                shock_type=ShockType.INTEREST_RATE_HIKE,
                magnitude=round(min(0.06, max(0.0025, bps / 10000.0)), 4),
                trigger_round=0,
                description=f"+{int(round(bps))} bps interest rate shock",
            )
        )
    elif pct_m or "rate hike" in text or "yield spike" in text:
        val = float(pct_m.group(1)) / 100.0 if pct_m else 0.025
        shocks.append(
            ShockItem(
                shock_type=ShockType.INTEREST_RATE_HIKE,
                magnitude=round(min(0.06, max(0.005, val)), 4),
                trigger_round=0,
                description=f"+{int(round(val * 10000))} bps interest rate shock",
            )
        )

    # Match explicit institution IDs or distinctive first words
    matched_ids: list[str] = []
    for nd in network.nodes:
        first_word = nd.name.split()[0].lower()
        if nd.id.lower() in text or nd.name.lower() in text or (len(first_word) >= 5 and first_word in text):
            matched_ids.append(nd.id)

    matched_tiers: list[InstitutionTier] = []
    if "regional" in text:
        matched_tiers.append(InstitutionTier.REGIONAL)
    if "gsib" in text or "core bank" in text or "tier-1" in text:
        matched_tiers.append(InstitutionTier.GSIB)
    if "nbfi" in text or "shadow" in text or "hedge" in text or "investment" in text:
        matched_tiers.append(InstitutionTier.NBFI)
    if "ccp" in text or "clearing" in text or "payment hub" in text:
        matched_tiers.append(InstitutionTier.CCP_HUB)

    # 2. Deposit run
    if "run" in text or "withdrawal" in text or "deposit" in text:
        rm = re.search(r"(\d+(?:\.\d+)?)\s*%\s*(?:uninsured\s*)?(?:deposit\s*)?(?:run|withdrawal)", text)
        mag = float(rm.group(1)) / 100.0 if rm else 0.40
        t_ids = matched_ids if matched_ids else (["REG_1", "REG_2"] if not matched_tiers else [])
        shocks.append(
            ShockItem(
                shock_type=ShockType.DEPOSIT_RUN,
                target_ids=t_ids,
                target_tiers=[] if t_ids else matched_tiers,
                magnitude=round(min(0.80, max(0.10, mag)), 3),
                trigger_round=0,
                description=f"{int(round(mag * 100))}% uninsured deposit run",
            )
        )

    # 3. Asset price crash
    asset_kw = {
        "treasur": "US_TREASURY_LONG",
        "mbs": "AGENCY_MBS",
        "mortgage": "AGENCY_MBS",
        "cre": "COMMERCIAL_REAL_ESTATE",
        "real estate": "COMMERCIAL_REAL_ESTATE",
        "tech": "TECH_CORP_CREDIT",
        "corp": "TECH_CORP_CREDIT",
        "credit": "TECH_CORP_CREDIT",
    }
    matched_assets = list({aid for kw, aid in asset_kw.items() if kw in text})
    if matched_assets or "crash" in text or "selloff" in text:
        cm = re.search(r"(\d+(?:\.\d+)?)\s*%\s*(?:crash|drop|fall|decline)", text)
        mag = float(cm.group(1)) / 100.0 if cm else 0.15
        shocks.append(
            ShockItem(
                shock_type=ShockType.ASSET_PRICE_CRASH,
                target_assets=matched_assets or ["AGENCY_MBS", "COMMERCIAL_REAL_ESTATE"],
                magnitude=round(min(0.50, max(0.05, mag)), 3),
                trigger_round=0,
                description=f"{int(round(mag * 100))}% asset crash",
            )
        )

    # 4. Node default or borrower default
    if "default" in text or "collapse" in text or "fail" in text or "insolven" in text:
        if "borrower" in text or "retail" in text or "loan" in text:
            shocks.append(
                ShockItem(
                    shock_type=ShockType.BORROWER_DEFAULT_SPIKE,
                    magnitude=0.12,
                    trigger_round=0,
                    description="12% borrower credit default spike",
                )
            )
        else:
            shocks.append(
                ShockItem(
                    shock_type=ShockType.NODE_DEFAULT,
                    target_ids=matched_ids or ["NBFI_1"],
                    magnitude=1.0,
                    trigger_round=0,
                    description=f"Exogenous default of {', '.join(matched_ids or ['NBFI_1'])}",
                )
            )

    # 5. Wholesale funding / repo freeze
    if "freeze" in text or "repo" in text or "funding" in text or "gridlock" in text:
        shocks.append(
            ShockItem(
                shock_type=ShockType.FUNDING_FREEZE,
                target_ids=matched_ids,
                target_tiers=matched_tiers or ([InstitutionTier.NBFI] if not matched_ids else []),
                magnitude=0.45,
                trigger_round=0,
                description="45% wholesale funding freeze",
            )
        )

    if not shocks:
        shocks = [
            ShockItem(shock_type=ShockType.INTEREST_RATE_HIKE, magnitude=0.025, trigger_round=0),
            ShockItem(
                shock_type=ShockType.DEPOSIT_RUN,
                target_ids=["REG_1", "REG_2"],
                magnitude=0.40,
                trigger_round=0,
            ),
        ]

    return ShockSpec(name=f"AI Scenario: {prompt[:46].strip()}", description=prompt, shocks=shocks, seed=42)


def translate_prompt(prompt: str, network: FinancialNetwork) -> tuple[ShockSpec, str]:
    """Stage 1 Agent: Scenario Translator (Gemini API when GEMINI_API_KEY is set, else deterministic)."""
    api_key = os.getenv("GEMINI_API_KEY")
    if api_key:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=api_key)
            node_list = ", ".join(f"{n.id} ({n.name}, {n.tier.value})" for n in network.nodes)
            asset_list = ", ".join(network.assets.keys())
            sys_inst = (
                "You are the Scenario Translator Agent for ContagionX. Convert the user's financial crisis "
                "query into a valid JSON ShockSpec. "
                f"Institutions: {node_list}. Assets: {asset_list}. "
                "INTEREST_RATE_HIKE magnitude is decimal (300 bps = 0.03). "
                "DEPOSIT_RUN / ASSET_PRICE_CRASH / FUNDING_FREEZE / BORROWER_DEFAULT_SPIKE magnitude is in (0, 1]. "
                "NODE_DEFAULT magnitude is 1.0."
            )
            resp = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=sys_inst,
                    response_mime_type="application/json",
                    response_schema=ShockSpec,
                    temperature=0.1,
                ),
            )
            if resp.text:
                parsed = ShockSpec.model_validate_json(resp.text)
                if parsed.shocks:
                    return parsed, "gemini"
        except Exception:
            pass

    return _fallback_translate(prompt, network), "grounded_deterministic"


def run_agent_pipeline(
    network: FinancialNetwork,
    prompt: str | None = None,
    existing_run: RunResult | None = None,
    budget: float = 50.0,
) -> AgentAnalysisResponse:
    """Execute the 4-Agent Explainable AI pipeline grounded strictly in simulation telemetry."""
    stages: list[AgentStageOutput] = []

    # 1. Scenario Translator Agent
    if existing_run is not None:
        shock_spec = existing_run.shock_spec
        baseline = existing_run
        llm_mode = "gemini" if os.getenv("GEMINI_API_KEY") else "grounded_deterministic"
        query_label = prompt or shock_spec.name
        stages.append(
            AgentStageOutput(
                agent="Scenario Translator",
                tool_used="load_simulation_run",
                summary=f"Loaded completed simulation `{baseline.run_id}` ({shock_spec.name}) with {len(shock_spec.shocks)} shock(s).",
                bullets=[f"{s.shock_type.value}: magnitude={s.magnitude}, round={s.trigger_round}" for s in shock_spec.shocks],
                metrics={"run_id": baseline.run_id, "shock_count": len(shock_spec.shocks)},
            )
        )
    else:
        query_label = prompt or "Simulate a 300 bps rate hike and 40% run on regional banks"
        shock_spec, llm_mode = translate_prompt(query_label, network)
        baseline = run_simulation(network, shock_spec)
        stages.append(
            AgentStageOutput(
                agent="Scenario Translator",
                tool_used="translate_prompt -> run_simulation",
                summary=f"Translated natural-language query into {len(shock_spec.shocks)} typed shock(s) ({llm_mode}).",
                bullets=[
                    f"{s.shock_type.value} (mag={s.magnitude}, targets={s.target_ids or [t.value for t in s.target_tiers] or s.target_assets or ['ALL']})"
                    for s in shock_spec.shocks
                ],
                metrics={"mode": llm_mode, "run_id": baseline.run_id},
            )
        )

    # 2. Contagion Analyst Agent (exact telemetry, zero freehand math)
    m = baseline.metrics
    node_names = {n.id: n.name for n in network.nodes}
    top_events = sorted(
        [e for e in baseline.edge_losses if e.channel != "INTERVENTION" and e.target in node_names],
        key=lambda e: e.amount,
        reverse=True,
    )[:8]
    citations = [
        NodeCitation(
            run_id=baseline.run_id,
            round=ev.round,
            node_id=ev.target,
            node_name=node_names[ev.target],
            channel=ev.channel,
            order=ev.order,
            amount=round(ev.amount, 2),
            note=ev.note,
        )
        for ev in top_events
    ]
    top_channels = sorted(m.loss_by_channel.items(), key=lambda x: x[1], reverse=True)[:3]
    top_nodes = m.node_rankings[:4]
    stages.append(
        AgentStageOutput(
            agent="Contagion Analyst",
            tool_used="inspect_cascade_telemetry",
            summary=(
                f"Run `{baseline.run_id}` destroyed ${m.total_equity_destroyed:.1f}B ({m.equity_loss_pct:.1f}%) "
                f"of system equity across {m.cascade_depth} rounds with {m.default_count} defaults "
                f"(CAF = {m.contagion_amplification_factor:.2f}x)."
            ),
            bullets=[
                f"Order split: 1st-Order ${m.loss_by_order.get('1st_order', 0):.1f}B -> 2nd-Order ${m.loss_by_order.get('2nd_order', 0):.1f}B -> 3rd+-Order ${m.loss_by_order.get('3rd_plus_order', 0):.1f}B",
                "Dominant channels: " + ", ".join(f"{ch} (${amt:.1f}B)" for ch, amt in top_channels),
                "Hardest-hit nodes: " + ", ".join(f"{r.name} [{r.id}] (-{r.equity_loss_pct:.1f}%, {r.status.value})" for r in top_nodes),
            ],
            metrics={
                "equity_destroyed_B": m.total_equity_destroyed,
                "equity_loss_pct": m.equity_loss_pct,
                "defaults": m.default_count,
                "caf": m.contagion_amplification_factor,
            },
        )
    )

    # 3. Crisis Strategist Agent (invokes optimize_intervention tool)
    opt = optimize_intervention(network, shock_spec, budget=budget)
    ranked_deltas = sorted(opt.deltas, key=lambda d: (d.containment_roi, d.losses_prevented), reverse=True)
    best_delta = ranked_deltas[0]
    best_candidate = next(c for c in opt.candidates if c.run_id == best_delta.policy_run_id)

    stages.append(
        AgentStageOutput(
            agent="Crisis Strategist",
            tool_used="optimize_intervention + compare_interventions",
            summary=(
                f"Evaluated {len(opt.deltas)} containment strategies under ${budget:.0f}B budget. "
                f"Top policy '{best_delta.policy_name}' prevents ${best_delta.losses_prevented:.1f}B "
                f"({best_delta.defaults_prevented} defaults averted) at {best_delta.containment_roi:.2f}x Containment ROI."
            ),
            bullets=[
                f"#{i + 1} {d.policy_name}: Saved ${d.losses_prevented:.1f}B | Capital ${d.public_capital_deployed:.1f}B | ROI {d.containment_roi:.2f}x | Defaults -{d.defaults_prevented}"
                for i, d in enumerate(ranked_deltas[:4])
            ],
            metrics={
                "best_policy": best_delta.policy_name,
                "losses_prevented_B": best_delta.losses_prevented,
                "containment_roi": best_delta.containment_roi,
                "defaults_prevented": best_delta.defaults_prevented,
            },
        )
    )

    # 4. Risk Auditor Agent (1.5x fire-sale elasticity sensitivity stress check)
    stress_cfg = SimulationConfig(fire_sale_multiplier=1.5)
    audit_base = run_simulation(network, shock_spec, config=stress_cfg)
    audit_pol = run_simulation(
        network,
        shock_spec,
        intervention_spec=best_candidate.intervention_spec,
        config=stress_cfg,
    )
    audit_saved = max(
        0.0, audit_base.metrics.total_equity_destroyed - audit_pol.metrics.total_equity_destroyed
    )
    audit_roi = (
        audit_saved / audit_pol.metrics.public_capital_deployed
        if audit_pol.metrics.public_capital_deployed > 1e-6
        else 0.0
    )
    fragility_flag = audit_base.metrics.total_equity_destroyed > m.total_equity_destroyed * 1.15
    moral_hazard_note = (
        "Deposit backstops & equity recaps carry moral-hazard risk; pair with post-crisis capital surcharges and concentration caps."
    )
    sensitivity_audit = {
        "elasticity_multiplier": 1.5,
        "stressed_baseline_loss_B": round(audit_base.metrics.total_equity_destroyed, 2),
        "stressed_policy_loss_B": round(audit_pol.metrics.total_equity_destroyed, 2),
        "stressed_losses_prevented_B": round(audit_saved, 2),
        "stressed_defaults_prevented": audit_base.metrics.default_count - audit_pol.metrics.default_count,
        "stressed_roi": round(audit_roi, 2),
        "high_fire_sale_fragility": fragility_flag,
        "moral_hazard_caveat": moral_hazard_note,
    }

    stages.append(
        AgentStageOutput(
            agent="Risk Auditor",
            tool_used="sensitivity_sweep (1.5x fire-sale elasticity)",
            summary=(
                f"Under 1.5x fire-sale elasticity, baseline loss shifts to ${audit_base.metrics.total_equity_destroyed:.1f}B; "
                f"top strategy still saves ${audit_saved:.1f}B (ROI {audit_roi:.2f}x)."
            ),
            bullets=[
                f"Fire-sale fragility: {'HIGH (non-linear tipping point detected)' if fragility_flag else 'MODERATE (contained elasticity)'}",
                f"Stressed defaults prevented: {sensitivity_audit['stressed_defaults_prevented']}",
                f"Governance caveat: {moral_hazard_note}",
            ],
            metrics=sensitivity_audit,
        )
    )

    policy_table = "\n".join(
        f"| {d.policy_name} | ${d.public_capital_deployed:.1f}B | ${d.losses_prevented:.1f}B | {d.defaults_prevented} | **{d.containment_roi:.2f}x** |"
        for d in ranked_deltas
    )
    briefing_md = f"""# ContagionX Executive Crisis Briefing

**Scenario:** {shock_spec.name}  
**Run ID:** `{baseline.run_id}` | **Rounds:** {m.cascade_depth} | **AI Mode:** `{llm_mode}`

## 1. Systemic Contagion Telemetry
- **Total Equity Destroyed:** **${m.total_equity_destroyed:.1f}B** ({m.equity_loss_pct:.1f}% of ${m.initial_system_equity:.1f}B)
- **Contagion Amplification Factor (CAF):** **{m.contagion_amplification_factor:.2f}x**
- **Defaults / Undercapitalized / Stressed:** **{m.default_count}** / **{m.undercapitalized_count}** / **{m.distressed_count}**
- **Order Attribution:** 1st-Order **${m.loss_by_order.get('1st_order', 0):.1f}B** · 2nd-Order **${m.loss_by_order.get('2nd_order', 0):.1f}B** · 3rd+-Order **${m.loss_by_order.get('3rd_plus_order', 0):.1f}B**

## 2. Ranked Crisis-Containment Strategies (Budget Cap: ${budget:.0f}B)
| Policy Strategy | Capital Deployed | Losses Prevented | Defaults Prevented | Containment ROI |
| :--- | ---: | ---: | ---: | ---: |
{policy_table}

## 3. Risk Auditor Sensitivity Check (1.5x Fire-Sale Elasticity)
- **Stressed Baseline Loss:** ${sensitivity_audit['stressed_baseline_loss_B']:.1f}B
- **Stressed Loss Prevented:** **${sensitivity_audit['stressed_losses_prevented_B']:.1f}B** (ROI **{sensitivity_audit['stressed_roi']:.2f}x**)
- **Governance Caveat:** {moral_hazard_note}
"""

    return AgentAnalysisResponse(
        llm_mode=llm_mode,
        prompt=query_label,
        shock_spec=shock_spec,
        baseline_run=baseline,
        optimization=opt,
        sensitivity_audit=sensitivity_audit,
        citations=citations,
        stages=stages,
        briefing_markdown=briefing_md,
    )
