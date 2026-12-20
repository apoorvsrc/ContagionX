"""Lean Pydantic v2 domain schemas for ContagionX."""

from __future__ import annotations

from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field, computed_field


class InstitutionTier(str, Enum):
    GSIB = "GSIB"
    REGIONAL = "REGIONAL"
    NBFI = "NBFI"
    CCP_HUB = "CCP_HUB"


class InstitutionStatus(str, Enum):
    HEALTHY = "HEALTHY"
    LIQUIDITY_STRESSED = "LIQUIDITY_STRESSED"
    UNDERCAPITALIZED = "UNDERCAPITALIZED"
    DEFAULTED = "DEFAULTED"


class EdgeLayer(str, Enum):
    INTERBANK_CREDIT = "INTERBANK_CREDIT"
    WHOLESALE_FUNDING = "WHOLESALE_FUNDING"
    PAYMENT_FLOW = "PAYMENT_FLOW"
    ASSET_OVERLAP = "ASSET_OVERLAP"


class ShockType(str, Enum):
    NODE_DEFAULT = "NODE_DEFAULT"
    DEPOSIT_RUN = "DEPOSIT_RUN"
    INTEREST_RATE_HIKE = "INTEREST_RATE_HIKE"
    ASSET_PRICE_CRASH = "ASSET_PRICE_CRASH"
    BORROWER_DEFAULT_SPIKE = "BORROWER_DEFAULT_SPIKE"
    FUNDING_FREEZE = "FUNDING_FREEZE"


class InterventionType(str, Enum):
    LIQUIDITY_INJECTION = "LIQUIDITY_INJECTION"
    EQUITY_RECAPITALIZATION = "EQUITY_RECAPITALIZATION"
    DEPOSIT_BACKSTOP = "DEPOSIT_BACKSTOP"
    ASSET_PURCHASE_QE = "ASSET_PURCHASE_QE"


class AssetClass(BaseModel):
    """Shared tradable asset class in the bipartite fire-sale layer ($B)."""

    id: str
    name: str
    price: float = Field(default=1.0, gt=0.0)
    duration: float = Field(ge=0.0, description="Modified duration in years")
    adv: float = Field(gt=0.0, description="Average daily trading depth in $B")
    gamma: float = Field(ge=0.0, description="Exponential fire-sale price impact coefficient")
    liquidity_rank: int = Field(ge=1, description="Lower rank is liquidated first")


class InstitutionNode(BaseModel):
    """Financial institution balance sheet (all values in $B)."""

    id: str
    name: str
    tier: InstitutionTier

    # Assets ($B)
    cash: float = Field(ge=0.0)
    interbank_loans: float = Field(default=0.0, ge=0.0)
    securities: dict[str, float] = Field(default_factory=dict)
    retail_loans: float = Field(default=0.0, ge=0.0)

    # Liabilities ($B)
    insured_deposits: float = Field(default=0.0, ge=0.0)
    uninsured_deposits: float = Field(default=0.0, ge=0.0)
    interbank_borrowings: float = Field(default=0.0, ge=0.0)
    wholesale_funding: float = Field(default=0.0, ge=0.0)

    # Runtime distress / centrality tracking
    distress_h: float = Field(default=0.0, ge=0.0, le=1.0)
    status: InstitutionStatus = Field(default=InstitutionStatus.HEALTHY)
    debtrank_score: float = Field(default=0.0, ge=0.0)
    betweenness_centrality: float = Field(default=0.0, ge=0.0)
    fire_sale_vulnerability: float = Field(default=0.0, ge=0.0)

    @computed_field
    @property
    def securities_total(self) -> float:
        return sum(self.securities.values())

    @computed_field
    @property
    def total_assets(self) -> float:
        return self.cash + self.interbank_loans + self.securities_total + self.retail_loans

    @computed_field
    @property
    def total_liabilities(self) -> float:
        return (
            self.insured_deposits
            + self.uninsured_deposits
            + self.interbank_borrowings
            + self.wholesale_funding
        )

    @computed_field
    @property
    def equity(self) -> float:
        return self.total_assets - self.total_liabilities

    @computed_field
    @property
    def leverage_ratio(self) -> float:
        return (self.equity / self.total_assets) if self.total_assets > 1e-12 else 0.0

    @computed_field
    @property
    def uninsured_deposit_ratio(self) -> float:
        tot_dep = self.insured_deposits + self.uninsured_deposits
        return (self.uninsured_deposits / tot_dep) if tot_dep > 1e-12 else 0.0

    @computed_field
    @property
    def lcr(self) -> float:
        hqla = self.cash + 0.85 * self.securities_total
        outflows = (
            0.05 * self.insured_deposits
            + 0.40 * self.uninsured_deposits
            + 0.50 * self.wholesale_funding
            + 0.25 * self.interbank_borrowings
        )
        return (hqla / outflows) if outflows > 1e-9 else 5.0

    def assert_accounting_identity(self, tol: float = 1e-6) -> None:
        diff = abs(self.total_assets - (self.total_liabilities + self.equity))
        if diff > tol:
            raise AssertionError(
                f"Balance sheet identity violated for {self.id}: "
                f"assets={self.total_assets:.6f}, L+E={self.total_liabilities + self.equity:.6f}"
            )


class NetworkEdge(BaseModel):
    """Directed edge in the multilayer financial network."""

    source: str
    target: str
    layer: EdgeLayer
    weight: float = Field(ge=0.0, description="Exposure or flow amount in $B")


class FinancialNetwork(BaseModel):
    """28-node Core-Periphery digital twin (24 institutions + 4 shared tradable asset pools)."""

    name: str
    description: str = ""
    seed: int = 42
    nodes: list[InstitutionNode]
    assets: dict[str, AssetClass]
    edges: list[NetworkEdge]


class ShockItem(BaseModel):
    shock_type: ShockType
    target_ids: list[str] = Field(default_factory=list, max_length=50)
    target_tiers: list[InstitutionTier] = Field(default_factory=list, max_length=10)
    target_assets: list[str] = Field(default_factory=list, max_length=10)
    magnitude: float = Field(
        ge=0.0,
        le=1.5,
        description=(
            "Decimal rate hike for INTEREST_RATE_HIKE (0.03 = +300 bps); "
            "fraction in (0, 1] for runs, crashes, freezes, borrower defaults; 1.0 for NODE_DEFAULT."
        ),
    )
    trigger_round: int = Field(default=0, ge=0, le=25)
    description: str = Field(default="", max_length=500)


class ShockSpec(BaseModel):
    name: str = Field(default="Custom Stress Scenario", max_length=200)
    description: str = Field(default="", max_length=1000)
    shocks: list[ShockItem] = Field(default_factory=list, max_length=20)
    seed: int = Field(default=42, ge=0, le=10_000_000)


class InterventionItem(BaseModel):
    intervention_type: InterventionType
    target_ids: list[str] = Field(default_factory=list, max_length=50)
    target_tiers: list[InstitutionTier] = Field(default_factory=list, max_length=10)
    target_assets: list[str] = Field(default_factory=list, max_length=10)
    budget: float = Field(default=0.0, ge=0.0, le=2000.0, description="Public capital budget cap in $B")
    activation_round: int = Field(default=0, ge=0, le=25)
    description: str = Field(default="", max_length=500)


class InterventionSpec(BaseModel):
    name: str = Field(default="No Intervention", max_length=200)
    description: str = Field(default="", max_length=1000)
    interventions: list[InterventionItem] = Field(default_factory=list, max_length=10)


class SimulationConfig(BaseModel):
    max_rounds: int = Field(default=12, ge=1, le=25)
    alpha: float = Field(default=0.85, gt=0.0, le=1.0, description="Rogers-Veraart external recovery")
    beta: float = Field(default=0.85, gt=0.0, le=1.0, description="Rogers-Veraart interbank recovery")
    run_threshold: float = Field(default=0.20, ge=0.0, le=1.0)
    run_slope: float = Field(default=0.85, ge=0.0, le=5.0)
    fire_sale_multiplier: float = Field(default=1.0, ge=0.0, le=5.0)
    funding_freeze_threshold: float = Field(default=0.25, ge=0.0, le=1.0)
    funding_freeze_rate: float = Field(default=0.50, ge=0.0, le=1.0)
    debtrank_threshold: float = Field(default=0.10, ge=0.0, le=1.0)
    undercap_leverage_ratio: float = Field(default=0.04, ge=0.0, le=0.5)


class EdgeLossEvent(BaseModel):
    round: int
    source: str
    target: str
    channel: str
    order: int = Field(ge=1, le=3)
    amount: float = Field(ge=0.0)
    asset_id: Optional[str] = None
    note: str = ""


class NodeSnapshot(BaseModel):
    id: str
    name: str
    tier: InstitutionTier
    total_assets: float
    total_liabilities: float
    equity: float
    equity_loss: float
    equity_loss_pct: float
    cash: float
    leverage_ratio: float
    lcr: float
    distress_h: float
    status: InstitutionStatus


class RoundSnapshot(BaseModel):
    round: int
    nodes: list[NodeSnapshot]
    asset_prices: dict[str, float]
    total_equity: float
    cumulative_equity_loss: float
    default_count: int
    distressed_count: int
    undercapitalized_count: int
    fire_sale_volume: float
    liquidity_shortfall: float
    events: list[EdgeLossEvent] = Field(default_factory=list)


class NodeVulnerability(BaseModel):
    id: str
    name: str
    tier: InstitutionTier
    initial_equity: float
    final_equity: float
    equity_loss: float
    equity_loss_pct: float
    status: InstitutionStatus
    debtrank_score: float
    betweenness_centrality: float
    loss_transmitted: float
    loss_received: float


class RunMetrics(BaseModel):
    initial_system_equity: float
    final_system_equity: float
    total_equity_destroyed: float
    equity_loss_pct: float
    initial_exogenous_loss: float
    contagion_amplification_factor: float
    loss_by_order: dict[str, float]
    loss_by_channel: dict[str, float]
    default_count: int
    distressed_count: int
    undercapitalized_count: int
    total_liquidity_shortfall: float
    total_fire_sale_volume: float
    cascade_depth: int
    public_capital_deployed: float = 0.0
    node_rankings: list[NodeVulnerability] = Field(default_factory=list)


class RunResult(BaseModel):
    run_id: str
    network_name: str
    shock_spec: ShockSpec
    intervention_spec: Optional[InterventionSpec] = None
    config: SimulationConfig
    metrics: RunMetrics
    rounds: list[RoundSnapshot]
    edge_losses: list[EdgeLossEvent]
    asset_price_history: dict[str, list[float]]
