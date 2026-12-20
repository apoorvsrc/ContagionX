"""Multi-Channel Quantitative Financial Contagion Engine.

Discrete-time simulation loop (t = 0..12) capturing:
1. Macro rate duration, asset crash, borrower default, and node default shocks
2. Equity-linked uninsured deposit runs & wholesale funding freezes
3. Pecking-order forced asset liquidation & exponential fire-sale price spirals
4. Eisenberg-Noe fixed-point interbank clearing with Rogers-Veraart default costs (alpha=beta=0.85)
5. Differential DebtRank pre-default distress propagation
6. Built-in hooks for 4 crisis-containment interventions (ELA, Recap, Deposit Backstop, QE)
"""

from __future__ import annotations

import copy
import math
import uuid
from collections import defaultdict
from dataclasses import dataclass

import numpy as np

from schemas import (
    EdgeLayer,
    EdgeLossEvent,
    FinancialNetwork,
    InstitutionNode,
    InstitutionStatus,
    InstitutionTier,
    InterventionSpec,
    InterventionType,
    NodeSnapshot,
    NodeVulnerability,
    RoundSnapshot,
    RunMetrics,
    RunResult,
    ShockSpec,
    ShockType,
    SimulationConfig,
)


@dataclass
class ClearingResult:
    payments: np.ndarray
    obligations: np.ndarray
    shortfalls: np.ndarray
    defaulted: np.ndarray
    credit_loss_matrix: np.ndarray  # [lender i, borrower j]
    iterations: int


def solve_eisenberg_noe(
    obligation_matrix: np.ndarray,
    external_net_assets: np.ndarray,
    alpha: float = 0.85,
    beta: float = 0.85,
    max_iter: int = 50,
    tol: float = 1e-6,
) -> ClearingResult:
    """Eisenberg-Noe fixed-point clearing solver with Rogers-Veraart bankruptcy costs.

    Args:
        obligation_matrix: O[i, j] = amount institution i owes institution j (diag = 0).
        external_net_assets: Net external assets e_i available to satisfy interbank obligations.
        alpha: Recovery fraction on external assets upon default.
        beta: Recovery fraction on incoming interbank payments upon default.
    """
    O = np.maximum(np.asarray(obligation_matrix, dtype=float), 0.0)
    np.fill_diagonal(O, 0.0)
    e = np.asarray(external_net_assets, dtype=float)

    p_bar = O.sum(axis=1)
    Pi = np.zeros_like(O)
    nz = p_bar > 1e-12
    Pi[nz] = O[nz] / p_bar[nz, None]

    p = p_bar.copy()
    iterations = 0
    for it in range(1, max_iter + 1):
        iterations = it
        incoming = Pi.T @ p
        solvent = (e + incoming) >= (p_bar - 1e-12)
        p_next = np.where(
            solvent,
            p_bar,
            np.maximum(0.0, alpha * np.maximum(e, 0.0) + beta * incoming),
        )
        p_next = np.minimum(p_next, p_bar)
        if float(np.max(np.abs(p_next - p))) < tol:
            p = p_next
            break
        p = p_next

    incoming_final = Pi.T @ p
    defaulted = ((e + incoming_final) < (p_bar - 1e-9)) | ((p_bar <= 1e-12) & (e < -1e-9))
    shortfalls = np.maximum(0.0, p_bar - p)
    credit_loss_matrix = Pi.T * shortfalls[None, :]

    return ClearingResult(
        payments=p,
        obligations=p_bar,
        shortfalls=shortfalls,
        defaulted=defaulted,
        credit_loss_matrix=credit_loss_matrix,
        iterations=iterations,
    )


def _select_nodes(
    node_map: dict[str, InstitutionNode],
    target_ids: list[str],
    target_tiers: list[InstitutionTier],
) -> list[str]:
    if not target_ids and not target_tiers:
        return list(node_map.keys())
    id_set = set(target_ids)
    tier_set = set(target_tiers)
    return [nid for nid, nd in node_map.items() if nid in id_set or nd.tier in tier_set]


def _update_node_status(node: InstitutionNode, undercap_lr: float) -> None:
    if node.equity <= 1e-6:
        node.status = InstitutionStatus.DEFAULTED
    elif node.leverage_ratio < undercap_lr:
        node.status = InstitutionStatus.UNDERCAPITALIZED
    elif node.lcr < 1.0 or node.distress_h >= 0.15:
        if node.status != InstitutionStatus.DEFAULTED:
            node.status = InstitutionStatus.LIQUIDITY_STRESSED
    else:
        node.status = InstitutionStatus.HEALTHY


def _take_snapshot(
    round_idx: int,
    nodes: list[InstitutionNode],
    init_eq_map: dict[str, float],
    assets: dict,
    events: list[EdgeLossEvent],
    fire_sale_vol: float,
    liq_shortfall: float,
) -> RoundSnapshot:
    snaps: list[NodeSnapshot] = []
    tot_eq = 0.0
    init_tot = sum(max(0.0, v) for v in init_eq_map.values())
    defaults = distressed = undercap = 0

    for nd in nodes:
        nd.assert_accounting_identity()
        e0 = max(1e-9, init_eq_map[nd.id])
        eq = max(0.0, nd.equity)
        e_loss = max(0.0, e0 - eq)
        e_loss_pct = min(100.0, e_loss / e0 * 100.0)
        tot_eq += eq
        if nd.status == InstitutionStatus.DEFAULTED:
            defaults += 1
        elif nd.status == InstitutionStatus.LIQUIDITY_STRESSED:
            distressed += 1
        elif nd.status == InstitutionStatus.UNDERCAPITALIZED:
            undercap += 1

        snaps.append(
            NodeSnapshot(
                id=nd.id,
                name=nd.name,
                tier=nd.tier,
                total_assets=round(nd.total_assets, 4),
                total_liabilities=round(nd.total_liabilities, 4),
                equity=round(nd.equity, 4),
                equity_loss=round(e_loss, 4),
                equity_loss_pct=round(e_loss_pct, 2),
                cash=round(nd.cash, 4),
                leverage_ratio=round(nd.leverage_ratio, 4),
                lcr=round(min(9.99, nd.lcr), 3),
                distress_h=round(nd.distress_h, 4),
                status=nd.status,
            )
        )

    return RoundSnapshot(
        round=round_idx,
        nodes=snaps,
        asset_prices={aid: round(a.price, 4) for aid, a in assets.items()},
        total_equity=round(tot_eq, 4),
        cumulative_equity_loss=round(max(0.0, init_tot - tot_eq), 4),
        default_count=defaults,
        distressed_count=distressed,
        undercapitalized_count=undercap,
        fire_sale_volume=round(fire_sale_vol, 4),
        liquidity_shortfall=round(liq_shortfall, 4),
        events=events,
    )


def _compute_run_rate(h: float, threshold: float, slope: float) -> float:
    if h <= threshold:
        return 0.0
    return float(min(0.85, slope * (h - threshold)))


def run_simulation(
    network: FinancialNetwork,
    shock_spec: ShockSpec,
    intervention_spec: InterventionSpec | None = None,
    config: SimulationConfig | None = None,
    run_id: str | None = None,
) -> RunResult:
    """Execute the discrete-time multi-channel financial contagion simulation."""
    cfg = config or SimulationConfig()
    rid = run_id or f"run_{uuid.uuid4().hex[:8]}"

    nodes = [copy.deepcopy(nd) for nd in network.nodes]
    node_map = {nd.id: nd for nd in nodes}
    init_node_map = {nd.id: copy.deepcopy(nd) for nd in nodes}
    id_to_idx = {nd.id: i for i, nd in enumerate(nodes)}
    n = len(nodes)
    assets = {aid: copy.deepcopy(a) for aid, a in network.assets.items()}

    # Build Credit matrix L[lender_i, borrower_j] and Wholesale Funding matrix F[provider_i, borrower_j]
    L = np.zeros((n, n), dtype=float)
    F = np.zeros((n, n), dtype=float)
    for e in network.edges:
        if e.source in id_to_idx and e.target in id_to_idx:
            i, j = id_to_idx[e.source], id_to_idx[e.target]
            if e.layer == EdgeLayer.INTERBANK_CREDIT:
                L[i, j] += e.weight
            elif e.layer == EdgeLayer.WHOLESALE_FUNDING:
                F[i, j] += e.weight

    init_eq_map = {nd.id: max(1e-9, nd.equity) for nd in nodes}
    init_eq_vec = np.array([init_eq_map[nd.id] for nd in nodes], dtype=float)
    W_dr = np.minimum(1.0, L / init_eq_vec[:, None])
    np.fill_diagonal(W_dr, 0.0)

    # Track remaining budgets for each intervention
    budgets: dict[int, float] = {}
    if intervention_spec:
        for idx, item in enumerate(intervention_spec.interventions):
            budgets[idx] = item.budget

    public_capital_deployed = 0.0
    initial_exogenous_loss = 0.0
    total_liq_shortfall = 0.0
    total_fs_volume = 0.0

    asset_price_history: dict[str, list[float]] = {aid: [round(a.price, 4)] for aid, a in assets.items()}
    rounds: list[RoundSnapshot] = [
        _take_snapshot(0, nodes, init_eq_map, assets, [], 0.0, 0.0)
    ]
    all_events: list[EdgeLossEvent] = []

    h_prev = np.zeros(n, dtype=float)
    previously_defaulted = np.zeros(n, dtype=bool)
    exog_defaulted = np.zeros(n, dtype=bool)
    lender_froze_funding = np.zeros(n, dtype=bool)

    for r in range(1, cfg.max_rounds + 1):
        round_events: list[EdgeLossEvent] = []
        round_fs_vol = 0.0
        round_liq_shortfall = 0.0
        any_activity = False

        # Order tag: round 1 exogenous = 1st_order, round 1 endogenous = 2nd_order, round >= 2 = 3rd_plus_order
        endo_order = 2 if r == 1 else 3

        # Collect active policy hooks for round r
        backstopped_ids: set[str] = set()
        ela_items: list[tuple[int, set[str]]] = []
        qe_items: list[tuple[int, set[str]]] = []
        if intervention_spec:
            for idx, item in enumerate(intervention_spec.interventions):
                if item.activation_round > r - 1:
                    continue
                if item.intervention_type == InterventionType.DEPOSIT_BACKSTOP:
                    backstopped_ids.update(_select_nodes(node_map, item.target_ids, item.target_tiers))
                    if item.activation_round == r - 1 and budgets[idx] > 0:
                        public_capital_deployed += budgets[idx]
                        budgets[idx] = 0.0
                elif item.intervention_type == InterventionType.LIQUIDITY_INJECTION:
                    ela_items.append((idx, set(_select_nodes(node_map, item.target_ids, item.target_tiers))))
                elif item.intervention_type == InterventionType.ASSET_PURCHASE_QE:
                    t_assets = set(item.target_assets) if item.target_assets else set(assets.keys())
                    qe_items.append((idx, t_assets))

        # ------------------------------------------------------------------
        # 1. Exogenous Shocks (trigger_round == r - 1)
        # ------------------------------------------------------------------
        exog_outflows: dict[str, float] = {}
        for shock in shock_spec.shocks:
            if shock.trigger_round != r - 1:
                continue
            any_activity = True
            targets = _select_nodes(node_map, shock.target_ids, shock.target_tiers)

            if shock.shock_type == ShockType.INTEREST_RATE_HIKE:
                delta_r = shock.magnitude
                # Update global fixed-income benchmark prices for telemetry
                for aid, asset in assets.items():
                    if asset.duration > 0:
                        p_drop = min(0.40, asset.duration * delta_r * 0.45)
                        asset.price = max(0.15, asset.price * (1.0 - p_drop))

                for tid in targets:
                    nd = node_map[tid]
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    # Regional banks carry higher unhedged duration (0.42); NBFIs (0.22); GSIBs/CCPs hedge most duration (0.15)
                    hedge_factor = (
                        0.42
                        if nd.tier == InstitutionTier.REGIONAL
                        else (0.22 if nd.tier == InstitutionTier.NBFI else 0.15)
                    )
                    hit_total = 0.0
                    for aid, mv in list(nd.securities.items()):
                        if aid not in assets or mv <= 1e-9:
                            continue
                        drop_frac = min(0.48, max(0.0, assets[aid].duration * delta_r * hedge_factor))
                        loss = mv * drop_frac
                        nd.securities[aid] = mv - loss
                        hit_total += loss
                    if hit_total > 1e-6:
                        initial_exogenous_loss += hit_total
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source="MACRO_RATE_HIKE",
                                target=tid,
                                channel="RATE_SHOCK",
                                order=1,
                                amount=round(hit_total, 4),
                                note=f"+{int(round(delta_r * 10000))} bps duration mark-to-market loss",
                            )
                        )

            elif shock.shock_type == ShockType.ASSET_PRICE_CRASH:
                crash = min(0.85, max(0.0, shock.magnitude))
                t_assets = shock.target_assets or list(assets.keys())
                for aid in t_assets:
                    if aid in assets:
                        assets[aid].price = max(0.05, assets[aid].price * (1.0 - crash))
                for tid in targets:
                    nd = node_map[tid]
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    for aid in t_assets:
                        if aid in nd.securities and nd.securities[aid] > 1e-9:
                            loss = nd.securities[aid] * crash
                            nd.securities[aid] -= loss
                            initial_exogenous_loss += loss
                            round_events.append(
                                EdgeLossEvent(
                                    round=r,
                                    source=aid,
                                    target=tid,
                                    channel="ASSET_CRASH",
                                    order=1,
                                    amount=round(loss, 4),
                                    asset_id=aid,
                                    note=f"{aid} crash -{crash * 100:.0f}%",
                                )
                            )

            elif shock.shock_type == ShockType.BORROWER_DEFAULT_SPIKE:
                pd_lgd = min(0.60, max(0.0, shock.magnitude)) * 0.60
                for tid in targets:
                    nd = node_map[tid]
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    loss = nd.retail_loans * pd_lgd
                    if loss > 1e-6:
                        nd.retail_loans -= loss
                        initial_exogenous_loss += loss
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source="BORROWER_DEFAULTS",
                                target=tid,
                                channel="BORROWER_DEFAULT",
                                order=1,
                                amount=round(loss, 4),
                                note=f"Borrower default write-down ({shock.magnitude * 100:.0f}% PD spike)",
                            )
                        )

            elif shock.shock_type == ShockType.NODE_DEFAULT:
                for tid in targets:
                    nd = node_map[tid]
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    # Impair external assets to wipe equity and force insolvency
                    wipe = max(nd.equity + 2.0, nd.total_assets * 0.14) * min(1.5, max(0.5, shock.magnitude))
                    retail_hit = min(nd.retail_loans, wipe)
                    nd.retail_loans -= retail_hit
                    rem = wipe - retail_hit
                    cash_hit = min(nd.cash, rem)
                    nd.cash -= cash_hit
                    rem -= cash_hit
                    for aid in list(nd.securities.keys()):
                        if rem <= 1e-9:
                            break
                        s_hit = min(nd.securities[aid], rem)
                        nd.securities[aid] -= s_hit
                        rem -= s_hit
                    nd.status = InstitutionStatus.DEFAULTED
                    exog_defaulted[id_to_idx[tid]] = True
                    eq_hit = min(init_eq_map[tid], wipe)
                    initial_exogenous_loss += eq_hit
                    round_events.append(
                        EdgeLossEvent(
                            round=r,
                            source="EXOGENOUS_SHOCK",
                            target=tid,
                            channel="EXOGENOUS_DEFAULT",
                            order=1,
                            amount=round(eq_hit, 4),
                            note=shock.description or f"Exogenous insolvency of {tid}",
                        )
                    )

            elif shock.shock_type == ShockType.DEPOSIT_RUN:
                run_f = min(0.85, max(0.0, shock.magnitude))
                for tid in targets:
                    nd = node_map[tid]
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    eff = 0.0 if tid in backstopped_ids else run_f
                    outflow = nd.uninsured_deposits * eff
                    if outflow > 1e-6:
                        exog_outflows[tid] = exog_outflows.get(tid, 0.0) + outflow
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source="DEPOSITORS",
                                target=tid,
                                channel="LIQUIDITY_RUN",
                                order=1,
                                amount=round(outflow, 4),
                                note=f"Exogenous {eff * 100:.0f}% uninsured deposit run",
                            )
                        )

            elif shock.shock_type == ShockType.FUNDING_FREEZE:
                frz = min(0.90, max(0.0, shock.magnitude))
                for tid in targets:
                    nd = node_map[tid]
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    outflow = nd.wholesale_funding * frz
                    if outflow > 1e-6:
                        exog_outflows[tid] = exog_outflows.get(tid, 0.0) + outflow
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source="WHOLESALE_FUNDING",
                                target=tid,
                                channel="FUNDING_FREEZE",
                                order=1,
                                amount=round(outflow, 4),
                                note=f"Exogenous {frz * 100:.0f}% wholesale funding freeze",
                            )
                        )

        # ------------------------------------------------------------------
        # 1B. Policy Hook: Equity Recapitalization (restores target nodes toward 8% LR)
        # ------------------------------------------------------------------
        if intervention_spec:
            for idx, item in enumerate(intervention_spec.interventions):
                if (
                    item.intervention_type == InterventionType.EQUITY_RECAPITALIZATION
                    and item.activation_round <= r - 1
                    and budgets[idx] > 1e-6
                ):
                    targets = _select_nodes(node_map, item.target_ids, item.target_tiers)
                    needs = []
                    for tid in targets:
                        nd = node_map[tid]
                        target_eq = max(init_eq_map[tid], nd.total_assets * 0.08)
                        gap = max(0.0, target_eq - nd.equity)
                        if gap > 1e-4:
                            needs.append((tid, gap))
                    tot_need = sum(g for _, g in needs)
                    if tot_need > 1e-9:
                        rem_b = budgets[idx]
                        spent = 0.0
                        for tid, gap in needs:
                            inj = min(rem_b - spent, min(gap, rem_b * (gap / tot_need)))
                            if inj > 1e-6:
                                node_map[tid].cash += inj
                                if node_map[tid].equity > 0 and node_map[tid].status == InstitutionStatus.DEFAULTED:
                                    node_map[tid].status = InstitutionStatus.UNDERCAPITALIZED
                                spent += inj
                                public_capital_deployed += inj
                                round_events.append(
                                    EdgeLossEvent(
                                        round=r,
                                        source="CENTRAL_BANK",
                                        target=tid,
                                        channel="INTERVENTION",
                                        order=1,
                                        amount=round(inj, 4),
                                        note="Equity Recapitalization",
                                    )
                                )
                        budgets[idx] = max(0.0, rem_b - spent)

        # ------------------------------------------------------------------
        # 2. Endogenous Deposit Runs & Stressed-Lender Wholesale Funding Freeze
        # ------------------------------------------------------------------
        # Check which funding providers crossed h_j > 0.25 and freeze 50% of their funding lines
        endo_funding_outflows: dict[str, float] = {}
        for j, provider in enumerate(nodes):
            e0_j = init_eq_map[provider.id]
            h_j = float(np.clip((e0_j - provider.equity) / e0_j, 0.0, 1.0))
            if h_j > cfg.funding_freeze_threshold and not lender_froze_funding[j]:
                lender_froze_funding[j] = True
                for k in range(n):
                    if F[j, k] > 0.1 and nodes[k].status != InstitutionStatus.DEFAULTED:
                        frozen_amt = F[j, k] * cfg.funding_freeze_rate
                        F[j, k] -= frozen_amt
                        bk_id = nodes[k].id
                        endo_funding_outflows[bk_id] = endo_funding_outflows.get(bk_id, 0.0) + frozen_amt
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source=provider.id,
                                target=bk_id,
                                channel="FUNDING_FREEZE",
                                order=endo_order,
                                amount=round(frozen_amt, 4),
                                note=f"{provider.id} froze {cfg.funding_freeze_rate * 100:.0f}% wholesale funding",
                            )
                        )

        # ------------------------------------------------------------------
        # 3. Pecking-Order Liquidation & Fire-Sale Price Spiral
        # ------------------------------------------------------------------
        aggregate_sales: dict[str, float] = {}
        ordered_asset_ids = sorted(assets.keys(), key=lambda aid: assets[aid].liquidity_rank)

        for i, nd in enumerate(nodes):
            if nd.status == InstitutionStatus.DEFAULTED:
                continue
            e0 = init_eq_map[nd.id]
            h_now = float(np.clip((e0 - nd.equity) / e0, 0.0, 1.0))
            nd.distress_h = max(nd.distress_h, h_now)

            # Incremental endogenous deposit run (strictly monotone in distress_h!)
            endo_run = 0.0
            if nd.id not in backstopped_ids:
                rho_now = _compute_run_rate(nd.distress_h, cfg.run_threshold, cfg.run_slope)
                rho_prev = _compute_run_rate(float(h_prev[i]), cfg.run_threshold, cfg.run_slope)
                inc_rho = max(0.0, rho_now - rho_prev)
                if inc_rho > 1e-6:
                    endo_run = nd.uninsured_deposits * inc_rho
                    round_events.append(
                        EdgeLossEvent(
                            round=r,
                            source="ENDOGENOUS_RUN",
                            target=nd.id,
                            channel="LIQUIDITY_RUN",
                            order=endo_order,
                            amount=round(endo_run, 4),
                            note=f"Confidence deposit run ({inc_rho * 100:.1f}% incremental)",
                        )
                    )

            total_outflow = exog_outflows.get(nd.id, 0.0) + endo_funding_outflows.get(nd.id, 0.0) + endo_run
            if total_outflow <= 1e-6:
                continue

            any_activity = True
            dep_red = min(nd.uninsured_deposits, total_outflow)
            wh_red = min(nd.wholesale_funding, max(0.0, total_outflow - dep_red))
            actual_outflow = dep_red + wh_red
            if actual_outflow <= 1e-6:
                continue

            shortfall = max(0.0, actual_outflow - nd.cash)
            if shortfall > 1e-6:
                round_liq_shortfall += shortfall
                rem_shortfall = shortfall

                # Policy Hook: LIQUIDITY_INJECTION (ELA / Discount Window) prevents fire-sales
                for idx, targets in ela_items:
                    if nd.id in targets and budgets[idx] > 1e-6 and rem_shortfall > 1e-6:
                        ela = min(rem_shortfall, budgets[idx])
                        nd.cash += ela
                        nd.wholesale_funding += ela  # Central bank repo loan (equity unchanged!)
                        budgets[idx] -= ela
                        public_capital_deployed += ela
                        rem_shortfall -= ela
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source="CENTRAL_BANK",
                                target=nd.id,
                                channel="INTERVENTION",
                                order=endo_order,
                                amount=round(ela, 4),
                                note="Emergency Liquidity Assistance (ELA)",
                            )
                        )

                # Pecking-order forced asset liquidation (most liquid first)
                for aid in ordered_asset_ids:
                    if rem_shortfall <= 1e-6:
                        break
                    mv = nd.securities.get(aid, 0.0)
                    if mv <= 1e-9:
                        continue
                    sell = min(rem_shortfall, mv)
                    nd.securities[aid] = mv - sell
                    nd.cash += sell
                    aggregate_sales[aid] = aggregate_sales.get(aid, 0.0) + sell
                    round_fs_vol += sell
                    rem_shortfall -= sell

            # Settle liability outflows from available cash (exact balance sheet reduction)
            paid = min(nd.cash, actual_outflow)
            nd.cash -= paid
            p_dep = min(nd.uninsured_deposits, paid)
            nd.uninsured_deposits -= p_dep
            p_wh = min(nd.wholesale_funding, paid - p_dep)
            nd.wholesale_funding -= p_wh

            # Illiquidity default if unable to meet outflows after liquidating all securities
            if actual_outflow - paid > 1e-3:
                nd.status = InstitutionStatus.DEFAULTED

        # Exponential Fire-Sale Price Decay -> Indirect Equity Hit to ALL common asset holders
        if aggregate_sales:
            # Allocate QE budget proportionally across eligible distressed assets
            qe_absorbed: dict[str, float] = {}
            for idx, t_assets in qe_items:
                rem_b = budgets[idx]
                if rem_b <= 1e-6:
                    continue
                elig = [aid for aid in t_assets if aid in aggregate_sales]
                tot_q = sum(aggregate_sales[aid] for aid in elig)
                if tot_q <= 1e-9:
                    continue
                spent = 0.0
                for aid in elig:
                    absorb = min(aggregate_sales[aid], rem_b * (aggregate_sales[aid] / tot_q))
                    if absorb > 1e-6:
                        qe_absorbed[aid] = qe_absorbed.get(aid, 0.0) + absorb
                        spent += absorb
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source="CENTRAL_BANK",
                                target=aid,
                                channel="INTERVENTION",
                                order=endo_order,
                                amount=round(absorb, 4),
                                asset_id=aid,
                                note=f"Asset Purchase Facility (QE) absorbed {aid} sales",
                            )
                        )
                budgets[idx] = max(0.0, rem_b - spent)
                public_capital_deployed += spent

            for aid, gross_q in aggregate_sales.items():
                net_q = max(0.0, gross_q - qe_absorbed.get(aid, 0.0))
                if net_q <= 1e-9:
                    continue
                asset = assets[aid]
                mult = max(0.45, math.exp(-asset.gamma * cfg.fire_sale_multiplier * (net_q / asset.adv)))
                drop_frac = 1.0 - mult
                if drop_frac <= 1e-9:
                    continue
                asset.price = max(0.05, asset.price * mult)
                any_activity = True
                for nd in nodes:
                    if nd.status == InstitutionStatus.DEFAULTED:
                        continue
                    mv = nd.securities.get(aid, 0.0)
                    if mv > 1e-9:
                        hit = mv * drop_frac
                        nd.securities[aid] = mv - hit
                        if hit > 1e-6:
                            round_events.append(
                                EdgeLossEvent(
                                    round=r,
                                    source=aid,
                                    target=nd.id,
                                    channel="FIRE_SALE",
                                    order=endo_order,
                                    amount=round(hit, 4),
                                    asset_id=aid,
                                    note=f"Fire-sale spillover on {aid} (-{drop_frac * 100:.2f}%)",
                                )
                            )

        # ------------------------------------------------------------------
        # 4. Eisenberg-Noe Interbank Clearing (alpha = beta = 0.85)
        # ------------------------------------------------------------------
        O_mat = L.T.copy()  # O[borrower, lender] = L[lender, borrower]
        ext_net = np.zeros(n, dtype=float)
        for i, nd in enumerate(nodes):
            e_val = nd.equity + float(O_mat[i].sum()) - float(O_mat[:, i].sum())
            if nd.status == InstitutionStatus.DEFAULTED:
                ext_net[i] = min(e_val, float(O_mat[i].sum()) - float(O_mat[:, i].sum()) - 1e-3)
            else:
                ext_net[i] = e_val

        clearing = solve_eisenberg_noe(O_mat, ext_net, alpha=cfg.alpha, beta=cfg.beta)
        newly_defaulted = clearing.defaulted & (~previously_defaulted)

        if np.any(newly_defaulted):
            any_activity = True
            for j in range(n):
                if not newly_defaulted[j]:
                    continue
                borrower_id = nodes[j].id
                nodes[j].status = InstitutionStatus.DEFAULTED
                for i in range(n):
                    loss_ij = float(clearing.credit_loss_matrix[i, j])
                    if loss_ij > 1e-6:
                        lender = nodes[i]
                        wd = min(lender.interbank_loans, loss_ij)
                        lender.interbank_loans -= wd
                        L[i, j] = max(0.0, L[i, j] - wd)
                        if wd > 1e-6:
                            round_events.append(
                                EdgeLossEvent(
                                    round=r,
                                    source=borrower_id,
                                    target=lender.id,
                                    channel="INTERBANK_CREDIT",
                                    order=2 if (r == 1 and exog_defaulted[j]) else 3,
                                    amount=round(wd, 4),
                                    note=f"Eisenberg-Noe interbank default loss from {borrower_id}",
                                )
                            )
            previously_defaulted = previously_defaulted | newly_defaulted

        # ------------------------------------------------------------------
        # 5. Pre-Default Distress Propagation (Differential DebtRank)
        # ------------------------------------------------------------------
        h_curr = np.array(
            [float(np.clip((init_eq_map[nd.id] - nd.equity) / init_eq_map[nd.id], 0.0, 1.0)) for nd in nodes],
            dtype=float,
        )
        # Propagate only from surviving impaired nodes (0.10 < h_j < 1.0)
        active_dr_sources = (h_curr > cfg.debtrank_threshold) & (~previously_defaulted)
        delta_in = np.where(active_dr_sources, np.maximum(0.0, h_curr - h_prev), 0.0)
        raw_dr_pair = 0.45 * W_dr * delta_in[None, :]
        raw_dr_tot = raw_dr_pair.sum(axis=1)

        if float(np.max(raw_dr_tot)) > 1e-4:
            any_activity = True
            for i, lender in enumerate(nodes):
                if lender.status == InstitutionStatus.DEFAULTED or raw_dr_tot[i] <= 1e-5:
                    continue
                for j in range(n):
                    dh_ij = float(raw_dr_pair[i, j])
                    if dh_ij <= 1e-5:
                        continue
                    cva = min(lender.interbank_loans * 0.25, dh_ij * init_eq_map[lender.id] * 0.35)
                    if cva > 1e-4:
                        lender.interbank_loans -= cva
                        round_events.append(
                            EdgeLossEvent(
                                round=r,
                                source=nodes[j].id,
                                target=lender.id,
                                channel="DEBTRANK",
                                order=endo_order,
                                amount=round(cva, 4),
                                note=f"Pre-default DebtRank CVA distress from {nodes[j].id}",
                            )
                        )

        # Update distress_h, status, and verify balance-sheet identity on EVERY node
        for i, nd in enumerate(nodes):
            nd.distress_h = float(
                np.clip(
                    max(nd.distress_h, (init_eq_map[nd.id] - nd.equity) / init_eq_map[nd.id]),
                    0.0,
                    1.0,
                )
            )
            _update_node_status(nd, cfg.undercap_leverage_ratio)
            nd.assert_accounting_identity()

        h_prev = np.array([nd.distress_h for nd in nodes], dtype=float)
        total_liq_shortfall += round_liq_shortfall
        total_fs_volume += round_fs_vol

        for aid, a in assets.items():
            asset_price_history[aid].append(round(a.price, 4))

        snap = _take_snapshot(r, nodes, init_eq_map, assets, round_events, round_fs_vol, round_liq_shortfall)
        rounds.append(snap)
        all_events.extend(round_events)

        has_future_shocks = any(s.trigger_round >= r for s in shock_spec.shocks)
        eq_delta = abs(rounds[-1].total_equity - rounds[-2].total_equity)
        if not has_future_shocks and (
            not any_activity
            or (eq_delta < 1e-4 and round_fs_vol < 1e-4 and not np.any(newly_defaulted))
        ):
            break

    # Compute Aggregate KPIs & Node Vulnerability Rankings
    init_sys_eq = sum(max(0.0, nd.equity) for nd in init_node_map.values())
    final_sys_eq = sum(max(0.0, nd.equity) for nd in nodes)
    total_destroyed = max(0.0, init_sys_eq - final_sys_eq)
    eq_loss_pct = (total_destroyed / init_sys_eq * 100.0) if init_sys_eq > 1e-9 else 0.0
    caf = (
        total_destroyed / initial_exogenous_loss
        if initial_exogenous_loss > 1e-6
        else (1.0 if total_destroyed <= 1e-6 else total_destroyed)
    )

    loss_by_order = {"1st_order": 0.0, "2nd_order": 0.0, "3rd_plus_order": 0.0}
    loss_by_channel: dict[str, float] = defaultdict(float)
    tx_map: dict[str, float] = defaultdict(float)
    rx_map: dict[str, float] = defaultdict(float)

    for ev in all_events:
        if ev.channel == "INTERVENTION":
            continue
        if ev.order == 1:
            loss_by_order["1st_order"] += ev.amount
        elif ev.order == 2:
            loss_by_order["2nd_order"] += ev.amount
        else:
            loss_by_order["3rd_plus_order"] += ev.amount
        loss_by_channel[ev.channel] += ev.amount
        if ev.source in init_node_map:
            tx_map[ev.source] += ev.amount
        if ev.target in init_node_map:
            rx_map[ev.target] += ev.amount

    rankings: list[NodeVulnerability] = []
    for nd in nodes:
        e0 = init_eq_map[nd.id]
        ef = max(0.0, nd.equity)
        el = max(0.0, e0 - ef)
        rankings.append(
            NodeVulnerability(
                id=nd.id,
                name=nd.name,
                tier=nd.tier,
                initial_equity=round(e0, 4),
                final_equity=round(ef, 4),
                equity_loss=round(el, 4),
                equity_loss_pct=round(min(100.0, el / e0 * 100.0), 2),
                status=nd.status,
                debtrank_score=nd.debtrank_score,
                betweenness_centrality=nd.betweenness_centrality,
                loss_transmitted=round(tx_map.get(nd.id, 0.0), 4),
                loss_received=round(rx_map.get(nd.id, 0.0), 4),
            )
        )
    rankings.sort(key=lambda x: (x.equity_loss, x.loss_transmitted), reverse=True)

    metrics = RunMetrics(
        initial_system_equity=round(init_sys_eq, 4),
        final_system_equity=round(final_sys_eq, 4),
        total_equity_destroyed=round(total_destroyed, 4),
        equity_loss_pct=round(eq_loss_pct, 2),
        initial_exogenous_loss=round(initial_exogenous_loss, 4),
        contagion_amplification_factor=round(caf, 4),
        loss_by_order={k: round(v, 4) for k, v in loss_by_order.items()},
        loss_by_channel={k: round(v, 4) for k, v in sorted(loss_by_channel.items())},
        default_count=sum(1 for nd in nodes if nd.status == InstitutionStatus.DEFAULTED),
        distressed_count=sum(1 for nd in nodes if nd.status == InstitutionStatus.LIQUIDITY_STRESSED),
        undercapitalized_count=sum(1 for nd in nodes if nd.status == InstitutionStatus.UNDERCAPITALIZED),
        total_liquidity_shortfall=round(total_liq_shortfall, 4),
        total_fire_sale_volume=round(total_fs_volume, 4),
        cascade_depth=max(0, len(rounds) - 1),
        public_capital_deployed=round(public_capital_deployed, 4),
        node_rankings=rankings,
    )

    return RunResult(
        run_id=rid,
        network_name=network.name,
        shock_spec=shock_spec,
        intervention_spec=intervention_spec,
        config=cfg,
        metrics=metrics,
        rounds=rounds,
        edge_losses=all_events,
        asset_price_history=asset_price_history,
    )
