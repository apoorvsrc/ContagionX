"""Calibrated 28-Node Core-Periphery Financial Network Digital Twin (seed=42).

Composition (~$6.5T financial ecosystem):
- 4 Tier-1 Core Banks (GSIB): $700B-$1,100B assets, densely interconnected (75%+ links), 7-8% equity
- 10 Regional Banks (REGIONAL): $80B-$250B assets, sparse links to 1-2 Core hubs, high long-duration
  Treasury/MBS holdings & 45-75% uninsured deposits
- 6 Investment & Shadow Banks (NBFI): $100B-$300B assets, high leverage (5-6% equity), heavy
  wholesale/repo funding from Core banks, overlapping CRE & Tech Credit holdings
- 4 Clearing & Payment Hubs (CCP_HUB): Moderate assets, extremely high betweenness centrality &
  DebtRank (hidden "too-interconnected-to-fail" mid-tier risk)
- 4 Shared Tradable Asset Classes: US_TREASURY_LONG, AGENCY_MBS, COMMERCIAL_REAL_ESTATE, TECH_CORP_CREDIT
"""

from __future__ import annotations

import networkx as nx
import numpy as np

from schemas import (
    AssetClass,
    EdgeLayer,
    FinancialNetwork,
    InstitutionNode,
    InstitutionTier,
    NetworkEdge,
)


def default_asset_classes() -> dict[str, AssetClass]:
    assets = [
        AssetClass(
            id="US_TREASURY_LONG",
            name="US Long-Duration Treasuries (10Y+)",
            price=1.0,
            duration=9.5,
            adv=480.0,
            gamma=0.15,
            liquidity_rank=1,
        ),
        AssetClass(
            id="AGENCY_MBS",
            name="Agency Mortgage-Backed Securities",
            price=1.0,
            duration=6.5,
            adv=240.0,
            gamma=0.35,
            liquidity_rank=2,
        ),
        AssetClass(
            id="TECH_CORP_CREDIT",
            name="Tech & Corporate Credit",
            price=1.0,
            duration=3.5,
            adv=160.0,
            gamma=0.50,
            liquidity_rank=3,
        ),
        AssetClass(
            id="COMMERCIAL_REAL_ESTATE",
            name="Commercial Real Estate (CRE CLOs)",
            price=1.0,
            duration=4.0,
            adv=110.0,
            gamma=0.65,
            liquidity_rank=4,
        ),
    ]
    return {a.id: a for a in assets}


def compute_debtrank_scores(lending_matrix: np.ndarray, equity_vec: np.ndarray) -> np.ndarray:
    """Compute standalone DebtRank systemic importance for each institution."""
    n = len(equity_vec)
    E0 = np.maximum(equity_vec, 1e-9)
    W = np.minimum(1.0, np.maximum(lending_matrix, 0.0) / E0[:, None])
    np.fill_diagonal(W, 0.0)
    total_e = float(E0.sum())
    v = E0 / total_e

    scores = np.zeros(n, dtype=float)
    for k in range(n):
        h_prev = np.zeros(n, dtype=float)
        h_curr = np.zeros(n, dtype=float)
        h_curr[k] = 1.0  # Full failure of institution k
        for _ in range(10):
            dh = np.maximum(0.0, h_curr - h_prev)
            incoming = W @ dh
            h_next = np.minimum(1.0, h_curr + incoming)
            h_prev = h_curr
            h_curr = h_next
            if float(np.max(h_curr - h_prev)) < 1e-7:
                break
        # Systemic equity impaired excluding node k itself
        scores[k] = max(0.0, float(np.dot(h_curr, v) - v[k]))
    return scores


def build_core_periphery_network(seed: int = 42) -> FinancialNetwork:
    """Generate the calibrated 28-node Core-Periphery digital twin with exact accounting."""
    rng = np.random.default_rng(seed)
    assets = default_asset_classes()

    # Blueprint node specifications: (id, name, tier, target_assets_$B, target_equity_ratio, sec_weights, unins_dep_share)
    specs = [
        # 4 Tier-1 Core Banks (GSIB): $700B - $1,100B, 7-8% equity
        ("GSIB_1", "Apex Global Bank", InstitutionTier.GSIB, 1080.0, 0.078,
         {"US_TREASURY_LONG": 0.34, "AGENCY_MBS": 0.30, "TECH_CORP_CREDIT": 0.20, "COMMERCIAL_REAL_ESTATE": 0.16}, 0.38),
        ("GSIB_2", "Meridian Chase Corp", InstitutionTier.GSIB, 940.0, 0.076,
         {"US_TREASURY_LONG": 0.32, "AGENCY_MBS": 0.30, "TECH_CORP_CREDIT": 0.22, "COMMERCIAL_REAL_ESTATE": 0.16}, 0.40),
        ("GSIB_3", "Atlantic Citi Holdings", InstitutionTier.GSIB, 820.0, 0.074,
         {"US_TREASURY_LONG": 0.30, "AGENCY_MBS": 0.28, "TECH_CORP_CREDIT": 0.24, "COMMERCIAL_REAL_ESTATE": 0.18}, 0.42),
        ("GSIB_4", "Pacific Wells Financial", InstitutionTier.GSIB, 730.0, 0.079,
         {"US_TREASURY_LONG": 0.35, "AGENCY_MBS": 0.32, "TECH_CORP_CREDIT": 0.17, "COMMERCIAL_REAL_ESTATE": 0.16}, 0.36),

        # 10 Regional Banks (REGIONAL): $80B - $250B, high duration Treasuries/MBS + 45-75% uninsured deposits
        ("REG_1", "Silicon Coast Bank", InstitutionTier.REGIONAL, 215.0, 0.072,
         {"US_TREASURY_LONG": 0.48, "AGENCY_MBS": 0.42, "TECH_CORP_CREDIT": 0.05, "COMMERCIAL_REAL_ESTATE": 0.05}, 0.74),
        ("REG_2", "First Pacific Republic", InstitutionTier.REGIONAL, 205.0, 0.075,
         {"US_TREASURY_LONG": 0.44, "AGENCY_MBS": 0.44, "TECH_CORP_CREDIT": 0.06, "COMMERCIAL_REAL_ESTATE": 0.06}, 0.70),
        ("REG_3", "Metro Signature Bancorp", InstitutionTier.REGIONAL, 145.0, 0.078,
         {"US_TREASURY_LONG": 0.42, "AGENCY_MBS": 0.40, "TECH_CORP_CREDIT": 0.08, "COMMERCIAL_REAL_ESTATE": 0.10}, 0.66),
        ("REG_4", "Sunbelt Regional Trust", InstitutionTier.REGIONAL, 190.0, 0.084,
         {"US_TREASURY_LONG": 0.36, "AGENCY_MBS": 0.38, "TECH_CORP_CREDIT": 0.10, "COMMERCIAL_REAL_ESTATE": 0.16}, 0.56),
        ("REG_5", "Midwest Heartland Bank", InstitutionTier.REGIONAL, 165.0, 0.086,
         {"US_TREASURY_LONG": 0.38, "AGENCY_MBS": 0.36, "TECH_CORP_CREDIT": 0.10, "COMMERCIAL_REAL_ESTATE": 0.16}, 0.52),
        ("REG_6", "Cascade Valley Financial", InstitutionTier.REGIONAL, 130.0, 0.085,
         {"US_TREASURY_LONG": 0.40, "AGENCY_MBS": 0.38, "TECH_CORP_CREDIT": 0.10, "COMMERCIAL_REAL_ESTATE": 0.12}, 0.58),
        ("REG_7", "Great Lakes Commerce", InstitutionTier.REGIONAL, 120.0, 0.088,
         {"US_TREASURY_LONG": 0.36, "AGENCY_MBS": 0.34, "TECH_CORP_CREDIT": 0.12, "COMMERCIAL_REAL_ESTATE": 0.18}, 0.50),
        ("REG_8", "Lone Star Bancshares", InstitutionTier.REGIONAL, 110.0, 0.087,
         {"US_TREASURY_LONG": 0.35, "AGENCY_MBS": 0.35, "TECH_CORP_CREDIT": 0.12, "COMMERCIAL_REAL_ESTATE": 0.18}, 0.48),
        ("REG_9", "Piedmont Heritage Bank", InstitutionTier.REGIONAL, 95.0, 0.089,
         {"US_TREASURY_LONG": 0.38, "AGENCY_MBS": 0.36, "TECH_CORP_CREDIT": 0.10, "COMMERCIAL_REAL_ESTATE": 0.16}, 0.46),
        ("REG_10", "Summit Mountain Trust", InstitutionTier.REGIONAL, 85.0, 0.090,
         {"US_TREASURY_LONG": 0.40, "AGENCY_MBS": 0.35, "TECH_CORP_CREDIT": 0.10, "COMMERCIAL_REAL_ESTATE": 0.15}, 0.45),

        # 6 Investment & Shadow Banks (NBFI): $100B - $300B, 5-6% equity, heavy repo & CRE/Tech Credit overlap
        ("NBFI_1", "Lehman Crest Capital", InstitutionTier.NBFI, 295.0, 0.052,
         {"US_TREASURY_LONG": 0.10, "AGENCY_MBS": 0.34, "TECH_CORP_CREDIT": 0.24, "COMMERCIAL_REAL_ESTATE": 0.32}, 0.80),
        ("NBFI_2", "Vanguardia Prime Credit", InstitutionTier.NBFI, 240.0, 0.055,
         {"US_TREASURY_LONG": 0.12, "AGENCY_MBS": 0.30, "TECH_CORP_CREDIT": 0.28, "COMMERCIAL_REAL_ESTATE": 0.30}, 0.78),
        ("NBFI_3", "Quantum Macro Partners", InstitutionTier.NBFI, 195.0, 0.058,
         {"US_TREASURY_LONG": 0.14, "AGENCY_MBS": 0.26, "TECH_CORP_CREDIT": 0.32, "COMMERCIAL_REAL_ESTATE": 0.28}, 0.75),
        ("NBFI_4", "Apollo Yield Credit Fund", InstitutionTier.NBFI, 175.0, 0.056,
         {"US_TREASURY_LONG": 0.10, "AGENCY_MBS": 0.28, "TECH_CORP_CREDIT": 0.28, "COMMERCIAL_REAL_ESTATE": 0.34}, 0.75),
        ("NBFI_5", "Vertex Leveraged REIT", InstitutionTier.NBFI, 140.0, 0.054,
         {"US_TREASURY_LONG": 0.08, "AGENCY_MBS": 0.26, "TECH_CORP_CREDIT": 0.20, "COMMERCIAL_REAL_ESTATE": 0.46}, 0.72),
        ("NBFI_6", "Aegis Prime Money Fund", InstitutionTier.NBFI, 115.0, 0.060,
         {"US_TREASURY_LONG": 0.25, "AGENCY_MBS": 0.30, "TECH_CORP_CREDIT": 0.25, "COMMERCIAL_REAL_ESTATE": 0.20}, 0.70),

        # 4 Clearing & Payment Hubs (CCP_HUB): Moderate assets, healthy LR (8.8-9.5%), extreme centrality
        ("CCP_1", "ClearStream Fixed-Income Hub", InstitutionTier.CCP_HUB, 180.0, 0.092,
         {"US_TREASURY_LONG": 0.35, "AGENCY_MBS": 0.35, "TECH_CORP_CREDIT": 0.15, "COMMERCIAL_REAL_ESTATE": 0.15}, 0.50),
        ("CCP_2", "CoreSettle Derivatives CCP", InstitutionTier.CCP_HUB, 160.0, 0.095,
         {"US_TREASURY_LONG": 0.38, "AGENCY_MBS": 0.32, "TECH_CORP_CREDIT": 0.16, "COMMERCIAL_REAL_ESTATE": 0.14}, 0.45),
        ("CCP_3", "Nexus Repo Clearing Corp", InstitutionTier.CCP_HUB, 145.0, 0.090,
         {"US_TREASURY_LONG": 0.30, "AGENCY_MBS": 0.35, "TECH_CORP_CREDIT": 0.20, "COMMERCIAL_REAL_ESTATE": 0.15}, 0.50),
        ("CCP_4", "TransPay Liquidity Rail", InstitutionTier.CCP_HUB, 125.0, 0.094,
         {"US_TREASURY_LONG": 0.40, "AGENCY_MBS": 0.30, "TECH_CORP_CREDIT": 0.15, "COMMERCIAL_REAL_ESTATE": 0.15}, 0.45),
    ]

    n = len(specs)
    id_to_idx = {s[0]: idx for idx, s in enumerate(specs)}
    gsib_idxs = [i for i, s in enumerate(specs) if s[2] == InstitutionTier.GSIB]
    reg_idxs = [i for i, s in enumerate(specs) if s[2] == InstitutionTier.REGIONAL]
    nbfi_idxs = [i for i, s in enumerate(specs) if s[2] == InstitutionTier.NBFI]
    ccp_idxs = [i for i, s in enumerate(specs) if s[2] == InstitutionTier.CCP_HUB]

    # 1. Construct Bilateral Interbank Credit Matrix L[lender_i, borrower_j] ($B)
    L = np.zeros((n, n), dtype=float)

    # GSIB <-> GSIB dense core (100% connected, strong bilateral lines)
    for i in gsib_idxs:
        for j in gsib_idxs:
            if i != j:
                L[i, j] = round(float(rng.uniform(22.0, 36.0)), 2)

    # GSIB <-> CCP_HUB heavy settlement & clearing credit lines (gives CCP_1 extreme systemic DebtRank!)
    for c in ccp_idxs:
        scale = 1.45 if specs[c][0] == "CCP_1" else 0.95
        for g in gsib_idxs:
            # GSIBs place large clearing margin / credit exposures at CCP hubs
            L[g, c] = round(float(rng.uniform(18.0, 28.0) * scale), 2)
            # CCP hubs extend intraday/settlement credit back to GSIBs & NBFIs
            L[c, g] = round(float(rng.uniform(10.0, 16.0) * scale), 2)

    # GSIB -> NBFI prime brokerage credit lines
    for g in gsib_idxs:
        for b in nbfi_idxs:
            if (g + b) % 2 == 0 or specs[b][0] in ("NBFI_1", "NBFI_2"):
                amt = float(rng.uniform(16.0, 28.0)) if specs[b][0] == "NBFI_1" else float(rng.uniform(7.0, 14.0))
                L[g, b] = round(amt, 2)

    # CCP_HUB -> REGIONAL & NBFI settlement credit bridges (makes CCP_1 a true betweenness hub!)
    for c in ccp_idxs:
        for b in nbfi_idxs:
            if (c + b) % 2 == 0 or specs[c][0] == "CCP_1":
                L[b, c] = round(float(rng.uniform(4.5, 9.5)), 2)
                L[c, b] = round(float(rng.uniform(5.0, 10.5)), 2)
        for r_idx in reg_idxs:
            if (r_idx % len(ccp_idxs)) == ccp_idxs.index(c) or specs[c][0] == "CCP_1":
                L[r_idx, c] = round(float(rng.uniform(3.0, 6.5)), 2)
                L[c, r_idx] = round(float(rng.uniform(2.5, 5.5)), 2)

    # REGIONAL <-> 1-2 GSIB hubs (sparse core-periphery spokes)
    for k, r_idx in enumerate(reg_idxs):
        hub1 = gsib_idxs[k % len(gsib_idxs)]
        hub2 = gsib_idxs[(k + 1) % len(gsib_idxs)]
        L[r_idx, hub1] = round(float(rng.uniform(4.0, 8.5)), 2)
        L[hub1, r_idx] = round(float(rng.uniform(3.0, 6.5)), 2)
        if k % 2 == 0:
            L[r_idx, hub2] = round(float(rng.uniform(2.0, 4.5)), 2)

    # Scale L so interbank credit is realistic (~6-12% of assets) and DebtRank differentiates hubs vs periphery
    L = np.round(L * 0.36, 2)

    # 2. Construct Wholesale Funding Matrix F[provider_i, borrower_j] ($B)
    F = np.zeros((n, n), dtype=float)
    for b in nbfi_idxs:
        for g in gsib_idxs[:3]:
            F[g, b] = round(float(rng.uniform(12.0, 24.0)), 2)
        F[ccp_idxs[0], b] = round(float(rng.uniform(6.0, 12.0)), 2)
    for g in gsib_idxs:
        other = gsib_idxs[(gsib_idxs.index(g) + 1) % len(gsib_idxs)]
        F[other, g] = round(float(rng.uniform(20.0, 35.0)), 2)
    for r_idx in reg_idxs:
        hub = gsib_idxs[r_idx % len(gsib_idxs)]
        F[hub, r_idx] = round(float(rng.uniform(4.0, 10.0)), 2)
    for c in ccp_idxs:
        for g in gsib_idxs[:2]:
            F[g, c] = round(float(rng.uniform(8.0, 14.0)), 2)

    # 3. Construct Balance Sheets with STRICT reconciliation to L and F
    nodes: list[InstitutionNode] = []
    for idx, (nid, name, tier, target_ta, eq_ratio, sec_w, unins_share) in enumerate(specs):
        ib_loans = round(float(L[idx].sum()), 4)
        ib_borr = round(float(L[:, idx].sum()), 4)
        wh_fund = round(float(F[:, idx].sum()), 4)

        # Ensure total_assets comfortably exceeds interbank_loans + cash + securities
        min_ta = max(target_ta, ib_loans * 1.45, (ib_borr + wh_fund) / (1.0 - eq_ratio) * 1.15)
        ta = round(min_ta, 2)

        if tier == InstitutionTier.REGIONAL:
            cash = round(ta * (0.06 if idx in (4, 5, 6) else 0.085), 4)
            sec_total = round(ta * (0.56 if idx in (4, 5, 6) else 0.42), 4)
        elif tier == InstitutionTier.NBFI:
            cash = round(ta * 0.075, 4)
            sec_total = round(ta * 0.58, 4)
        elif tier == InstitutionTier.CCP_HUB:
            cash = round(ta * 0.14, 4)
            sec_total = round(ta * 0.30, 4)
        else:  # GSIB
            cash = round(ta * 0.11, 4)
            sec_total = round(ta * 0.28, 4)

        # Cap sec_total if ib_loans is large so retail_loans >= 0
        if cash + ib_loans + sec_total > ta * 0.92:
            sec_total = round(max(10.0, ta * 0.90 - cash - ib_loans), 4)

        w_sum = sum(sec_w.values())
        securities = {aid: round(sec_total * (w / w_sum), 4) for aid, w in sec_w.items()}
        sec_actual = sum(securities.values())
        retail_loans = round(max(0.0, ta - cash - ib_loans - sec_actual), 4)

        actual_ta = cash + ib_loans + sec_actual + retail_loans
        target_liab = actual_ta * (1.0 - eq_ratio)
        rem_liab = max(0.0, target_liab - ib_borr - wh_fund)

        uninsured_dep = round(rem_liab * unins_share, 4)
        insured_dep = round(max(0.0, rem_liab - uninsured_dep), 4)

        node = InstitutionNode(
            id=nid,
            name=name,
            tier=tier,
            cash=cash,
            interbank_loans=ib_loans,
            securities=securities,
            retail_loans=retail_loans,
            insured_deposits=insured_dep,
            uninsured_deposits=uninsured_dep,
            interbank_borrowings=ib_borr,
            wholesale_funding=wh_fund,
        )
        node.assert_accounting_identity()
        nodes.append(node)

    # 4. Assemble Multilayer Edges
    edges: list[NetworkEdge] = []
    G_nx = nx.DiGraph()
    for node in nodes:
        G_nx.add_node(node.id)

    for i in range(n):
        for j in range(n):
            if L[i, j] > 0.05:
                edges.append(
                    NetworkEdge(
                        source=nodes[i].id,
                        target=nodes[j].id,
                        layer=EdgeLayer.INTERBANK_CREDIT,
                        weight=round(float(L[i, j]), 4),
                    )
                )
                G_nx.add_edge(nodes[i].id, nodes[j].id, weight=float(L[i, j]))
            if F[i, j] > 0.05:
                edges.append(
                    NetworkEdge(
                        source=nodes[i].id,
                        target=nodes[j].id,
                        layer=EdgeLayer.WHOLESALE_FUNDING,
                        weight=round(float(F[i, j]), 4),
                    )
                )

    # Payment flow rails routed through CCP_HUBs
    for idx, node in enumerate(nodes):
        if node.tier != InstitutionTier.CCP_HUB:
            hub = nodes[ccp_idxs[idx % len(ccp_idxs)]]
            flow = round(max(1.5, 0.04 * node.total_assets), 2)
            edges.append(
                NetworkEdge(
                    source=node.id,
                    target=hub.id,
                    layer=EdgeLayer.PAYMENT_FLOW,
                    weight=flow,
                )
            )
            G_nx.add_edge(node.id, hub.id, weight=flow)

    # Bipartite Asset Overlap edges (institution -> asset_id)
    for node in nodes:
        for aid, amt in node.securities.items():
            if amt > 0.1:
                edges.append(
                    NetworkEdge(
                        source=node.id,
                        target=aid,
                        layer=EdgeLayer.ASSET_OVERLAP,
                        weight=round(amt, 4),
                    )
                )

    # 5. Compute Exact DebtRank, Betweenness Centrality & Fire-Sale Vulnerability Index
    eq_vec = np.array([nd.equity for nd in nodes], dtype=float)
    dr_scores = compute_debtrank_scores(L, eq_vec)
    betw = nx.betweenness_centrality(G_nx, normalized=True)

    for i, node in enumerate(nodes):
        node.debtrank_score = round(float(dr_scores[i]), 4)
        node.betweenness_centrality = round(float(betw.get(node.id, 0.0)), 4)
        fs_vuln = sum(
            (amt / max(1e-6, node.equity)) * assets[aid].gamma
            for aid, amt in node.securities.items()
            if aid in assets
        )
        node.fire_sale_vulnerability = round(float(fs_vuln), 4)

    return FinancialNetwork(
        name="ContagionX 28-Node Core-Periphery Digital Twin",
        description=(
            "Calibrated ~$6.5T synthetic financial ecosystem: 4 GSIBs, 10 Regionals, "
            "6 NBFIs, 4 CCP/Payment Hubs, and 4 shared tradable asset pools."
        ),
        seed=seed,
        nodes=nodes,
        assets=assets,
        edges=edges,
    )
