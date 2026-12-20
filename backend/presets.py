"""Three calibrated showcase crisis presets + baseline comparison policies."""

from __future__ import annotations

from schemas import (
    InstitutionTier,
    InterventionItem,
    InterventionSpec,
    InterventionType,
    ShockItem,
    ShockSpec,
    ShockType,
)


def get_presets() -> dict[str, dict]:
    """Return the 3 calibrated showcase crisis presets and their suggested baseline policies."""
    return {
        "regional_duration_run": {
            "id": "regional_duration_run",
            "label": "2023 Regional Duration & Deposit Run",
            "shock_spec": ShockSpec(
                name="2023 Regional Duration & Deposit Run",
                description=(
                    "+300 bps interest rate hike + 40% uninsured deposit run on 2 duration-heavy "
                    "regional banks (REG_1, REG_2), triggering MBS/Treasury fire-sales that spread "
                    "to unconnected regional peers (2nd & 3rd-order fire-sale contagion)."
                ),
                shocks=[
                    ShockItem(
                        shock_type=ShockType.INTEREST_RATE_HIKE,
                        magnitude=0.030,
                        trigger_round=0,
                        description="+300 bps rapid interest-rate tightening",
                    ),
                    ShockItem(
                        shock_type=ShockType.DEPOSIT_RUN,
                        target_ids=["REG_1", "REG_2"],
                        magnitude=0.40,
                        trigger_round=0,
                        description="40% uninsured deposit run on Silicon Coast & First Pacific",
                    ),
                ],
                seed=2023,
            ),
            "suggested_policy": InterventionSpec(
                name="Targeted Regional ELA + Deposit Backstop ($40B)",
                description="Backstop uninsured deposits at stressed regionals and inject ELA to halt fire-sales.",
                interventions=[
                    InterventionItem(
                        intervention_type=InterventionType.DEPOSIT_BACKSTOP,
                        target_tiers=[InstitutionTier.REGIONAL],
                        budget=10.0,
                        activation_round=0,
                    ),
                    InterventionItem(
                        intervention_type=InterventionType.LIQUIDITY_INJECTION,
                        target_ids=["REG_1", "REG_2", "REG_3"],
                        budget=30.0,
                        activation_round=0,
                    ),
                ],
            ),
        },
        "core_hub_collapse": {
            "id": "core_hub_collapse",
            "label": "2008 Core Investment Hub Collapse",
            "shock_spec": ShockSpec(
                name="2008 Core Investment Hub Collapse",
                description=(
                    "Default of top leveraged NBFI (NBFI_1) + 30% CRE & Agency MBS asset crash + "
                    "45% wholesale funding freeze across NBFIs, triggering Eisenberg-Noe interbank "
                    "credit cascades into Tier-1 GSIBs."
                ),
                shocks=[
                    ShockItem(
                        shock_type=ShockType.NODE_DEFAULT,
                        target_ids=["NBFI_1"],
                        magnitude=1.0,
                        trigger_round=0,
                        description="Lehman Crest Capital sudden insolvency",
                    ),
                    ShockItem(
                        shock_type=ShockType.ASSET_PRICE_CRASH,
                        target_assets=["COMMERCIAL_REAL_ESTATE", "AGENCY_MBS"],
                        magnitude=0.10,
                        trigger_round=0,
                        description="10% initial CRE & Agency MBS shock (amplified by fire-sales)",
                    ),
                    ShockItem(
                        shock_type=ShockType.FUNDING_FREEZE,
                        target_tiers=[InstitutionTier.NBFI],
                        magnitude=0.45,
                        trigger_round=0,
                        description="45% wholesale repo funding freeze on NBFIs",
                    ),
                ],
                seed=2008,
            ),
            "suggested_policy": InterventionSpec(
                name="Hybrid Liquidity + MBS/CRE Asset Purchase ($60B)",
                description="Targeted ELA for prime hubs plus QE asset absorption to stop fire-sale spirals.",
                interventions=[
                    InterventionItem(
                        intervention_type=InterventionType.LIQUIDITY_INJECTION,
                        target_ids=["NBFI_2", "GSIB_1", "GSIB_2", "CCP_1"],
                        budget=30.0,
                        activation_round=0,
                    ),
                    InterventionItem(
                        intervention_type=InterventionType.ASSET_PURCHASE_QE,
                        target_assets=["COMMERCIAL_REAL_ESTATE", "AGENCY_MBS"],
                        budget=30.0,
                        activation_round=0,
                    ),
                ],
            ),
        },
        "hidden_midtier_domino": {
            "id": "hidden_midtier_domino",
            "label": "Hidden Mid-Tier Domino (Centrality Trap)",
            "shock_spec": ShockSpec(
                name="Hidden Mid-Tier Domino (Centrality Trap)",
                description=(
                    "Distress at mid-sized clearing hub CCP_1 (healthy 9.2% standalone capital ratio, "
                    "mid-tier by assets, yet #1–#2 by DebtRank & betweenness centrality) triggers "
                    "multi-round interbank credit & funding contagion across GSIBs and NBFIs."
                ),
                shocks=[
                    ShockItem(
                        shock_type=ShockType.NODE_DEFAULT,
                        target_ids=["CCP_1"],
                        magnitude=1.0,
                        trigger_round=0,
                        description="ClearStream Fixed-Income Hub sudden settlement failure",
                    ),
                    ShockItem(
                        shock_type=ShockType.FUNDING_FREEZE,
                        target_ids=["CCP_2", "NBFI_1", "NBFI_2"],
                        magnitude=0.35,
                        trigger_round=1,
                        description="Secondary clearing & repo liquidity freeze",
                    ),
                ],
                seed=2026,
            ),
            "suggested_policy": InterventionSpec(
                name="Pre-Emptive CCP Hub Recap + ELA ($35B)",
                description="Targeted recapitalization and emergency liquidity at CCP_1 to halt centrality domino.",
                interventions=[
                    InterventionItem(
                        intervention_type=InterventionType.EQUITY_RECAPITALIZATION,
                        target_ids=["CCP_1"],
                        budget=20.0,
                        activation_round=0,
                    ),
                    InterventionItem(
                        intervention_type=InterventionType.LIQUIDITY_INJECTION,
                        target_ids=["CCP_1", "CCP_2", "NBFI_1", "NBFI_2"],
                        budget=15.0,
                        activation_round=0,
                    ),
                ],
            ),
        },
    }
