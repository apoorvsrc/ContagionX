"""Stage 1 Verification Suite: Accounting Invariants, Eisenberg-Noe, Monotonicity, and 3 Presets."""

from __future__ import annotations

import numpy as np

from contagion_engine import run_simulation, solve_eisenberg_noe
from network_generator import build_core_periphery_network
from presets import get_presets
from schemas import (
    EdgeLayer,
    InstitutionTier,
    InterventionItem,
    InterventionSpec,
    InterventionType,
    ShockItem,
    ShockSpec,
    ShockType,
)


def test_28_node_core_periphery_structure_and_accounting():
    net = build_core_periphery_network(seed=42)
    # 24 institutions (4 GSIB, 10 REGIONAL, 6 NBFI, 4 CCP_HUB) + 4 shared tradable assets = 28 nodes
    assert len(net.nodes) == 24
    assert len(net.assets) == 4
    assert len(net.nodes) + len(net.assets) == 28

    tier_counts = {}
    for nd in net.nodes:
        nd.assert_accounting_identity(tol=1e-6)
        assert nd.equity > 0.0
        tier_counts[nd.tier] = tier_counts.get(nd.tier, 0) + 1

    assert tier_counts == {
        InstitutionTier.GSIB: 4,
        InstitutionTier.REGIONAL: 10,
        InstitutionTier.NBFI: 6,
        InstitutionTier.CCP_HUB: 4,
    }

    # Verify interbank credit edges reconcile strictly with node interbank_loans & interbank_borrowings
    loan_sum = {nd.id: 0.0 for nd in net.nodes}
    borr_sum = {nd.id: 0.0 for nd in net.nodes}
    for e in net.edges:
        if e.layer == EdgeLayer.INTERBANK_CREDIT:
            loan_sum[e.source] += e.weight
            borr_sum[e.target] += e.weight
    for nd in net.nodes:
        assert abs(nd.interbank_loans - loan_sum[nd.id]) < 1e-3
        assert abs(nd.interbank_borrowings - borr_sum[nd.id]) < 1e-3

    # Verify CCP_1 is a "hidden mid-tier domino": healthy standalone LR >= 8.5%, mid-tier assets,
    # yet top-3 in betweenness centrality & elevated DebtRank
    ccp1 = next(nd for nd in net.nodes if nd.id == "CCP_1")
    assert ccp1.leverage_ratio >= 0.085
    by_betw = sorted(net.nodes, key=lambda n: n.betweenness_centrality, reverse=True)
    assert ccp1.id in [n.id for n in by_betw[:3]]


def test_eisenberg_noe_exact_analytical_clearing():
    # Textbook 3-node chain A -> B -> C with O_AB = 10, O_BC = 10, e = [4, 2, 0]
    O = np.array(
        [
            [0.0, 10.0, 0.0],
            [0.0, 0.0, 10.0],
            [0.0, 0.0, 0.0],
        ]
    )
    e = np.array([4.0, 2.0, 0.0])

    # Frictionless Eisenberg-Noe (alpha = beta = 1.0)
    res = solve_eisenberg_noe(O, e, alpha=1.0, beta=1.0)
    assert np.allclose(res.payments, [4.0, 6.0, 0.0], atol=1e-6)
    assert list(res.defaulted) == [True, True, False]
    assert np.isclose(res.credit_loss_matrix[1, 0], 6.0, atol=1e-6)
    assert np.isclose(res.credit_loss_matrix[2, 1], 4.0, atol=1e-6)

    # Rogers-Veraart bankruptcy friction (alpha = beta = 0.85)
    res_rv = solve_eisenberg_noe(O, e, alpha=0.85, beta=0.85)
    assert np.isclose(res_rv.payments[0], 0.85 * 4.0, atol=1e-6)
    assert np.isclose(res_rv.payments[1], 0.85 * 2.0 + 0.85 * (0.85 * 4.0), atol=1e-6)


def test_monotonicity_of_shocks_and_interventions():
    net = build_core_periphery_network(seed=42)

    mild = ShockSpec(
        name="Mild Rate Hike",
        shocks=[ShockItem(shock_type=ShockType.INTEREST_RATE_HIKE, magnitude=0.015)],
    )
    severe = ShockSpec(
        name="Severe Rate Hike",
        shocks=[ShockItem(shock_type=ShockType.INTEREST_RATE_HIKE, magnitude=0.035)],
    )
    r_mild = run_simulation(net, mild)
    r_severe = run_simulation(net, severe)
    assert r_severe.metrics.total_equity_destroyed >= r_mild.metrics.total_equity_destroyed

    # Liquidity injection (ELA) must weakly reduce fire-sale volume and systemic equity loss
    run_shock = ShockSpec(
        name="Deposit Run",
        shocks=[
            ShockItem(
                shock_type=ShockType.DEPOSIT_RUN,
                target_ids=["REG_1", "REG_2"],
                magnitude=0.50,
            )
        ],
    )
    ela = InterventionSpec(
        name="Targeted ELA",
        interventions=[
            InterventionItem(
                intervention_type=InterventionType.LIQUIDITY_INJECTION,
                target_ids=["REG_1", "REG_2"],
                budget=120.0,
                activation_round=0,
            )
        ],
    )
    r_base = run_simulation(net, run_shock)
    r_ela = run_simulation(net, run_shock, intervention_spec=ela)
    assert r_ela.metrics.total_fire_sale_volume <= r_base.metrics.total_fire_sale_volume + 1e-6
    assert r_ela.metrics.total_equity_destroyed <= r_base.metrics.total_equity_destroyed + 1e-6


def test_all_three_calibrated_presets_multi_order_cascades():
    net = build_core_periphery_network(seed=42)
    presets = get_presets()
    assert set(presets.keys()) == {
        "regional_duration_run",
        "core_hub_collapse",
        "hidden_midtier_domino",
    }

    for key, preset in presets.items():
        res = run_simulation(net, preset["shock_spec"])
        m = res.metrics
        assert m.total_equity_destroyed > 20.0, f"{key}: expected meaningful loss, got {m.total_equity_destroyed}"
        assert m.contagion_amplification_factor > 1.0, (
            f"{key}: expected CAF > 1.0, got {m.contagion_amplification_factor}"
        )
        assert m.loss_by_order["2nd_order"] + m.loss_by_order["3rd_plus_order"] > 0.0, (
            f"{key}: expected multi-order contagion, got {m.loss_by_order}"
        )
        assert m.cascade_depth >= 2, f"{key}: expected multi-round cascade, got {m.cascade_depth}"

        # Also verify suggested intervention reduces systemic equity loss
        res_pol = run_simulation(
            net, preset["shock_spec"], intervention_spec=preset["suggested_policy"]
        )
        assert res_pol.metrics.total_equity_destroyed < m.total_equity_destroyed, (
            f"{key}: suggested policy failed to reduce losses "
            f"(base={m.total_equity_destroyed}, policy={res_pol.metrics.total_equity_destroyed})"
        )
