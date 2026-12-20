export type InstitutionTier = "GSIB" | "REGIONAL" | "NBFI" | "CCP_HUB";

export type InstitutionStatus =
  | "HEALTHY"
  | "LIQUIDITY_STRESSED"
  | "UNDERCAPITALIZED"
  | "DEFAULTED";

export type EdgeLayer =
  | "INTERBANK_CREDIT"
  | "WHOLESALE_FUNDING"
  | "PAYMENT_FLOW"
  | "ASSET_OVERLAP";

export type ShockType =
  | "NODE_DEFAULT"
  | "DEPOSIT_RUN"
  | "INTEREST_RATE_HIKE"
  | "ASSET_PRICE_CRASH"
  | "BORROWER_DEFAULT_SPIKE"
  | "FUNDING_FREEZE";

export type InterventionType =
  | "LIQUIDITY_INJECTION"
  | "EQUITY_RECAPITALIZATION"
  | "DEPOSIT_BACKSTOP"
  | "ASSET_PURCHASE_QE";

export interface AssetClass {
  id: string;
  name: string;
  price: number;
  duration: number;
  adv: number;
  gamma: number;
  liquidity_rank: number;
}

export interface InstitutionNode {
  id: string;
  name: string;
  tier: InstitutionTier;
  cash: number;
  interbank_loans: number;
  securities: Record<string, number>;
  retail_loans: number;
  insured_deposits: number;
  uninsured_deposits: number;
  interbank_borrowings: number;
  wholesale_funding: number;
  distress_h: number;
  status: InstitutionStatus;
  debtrank_score: number;
  betweenness_centrality: number;
  fire_sale_vulnerability: number;
  securities_total: number;
  total_assets: number;
  total_liabilities: number;
  equity: number;
  leverage_ratio: number;
  uninsured_deposit_ratio: number;
  lcr: number;
}

export interface NetworkEdge {
  source: string;
  target: string;
  layer: EdgeLayer;
  weight: number;
}

export interface FinancialNetwork {
  name: string;
  description: string;
  seed: number;
  nodes: InstitutionNode[];
  assets: Record<string, AssetClass>;
  edges: NetworkEdge[];
}

export interface NetworkPayload {
  network: FinancialNetwork;
  system_assets: number;
  system_equity: number;
  vulnerability_rankings: {
    id: string;
    name: string;
    tier: InstitutionTier;
    total_assets: number;
    equity: number;
    leverage_ratio: number;
    debtrank_score: number;
    betweenness_centrality: number;
    fire_sale_vulnerability: number;
  }[];
}

export interface ShockItem {
  shock_type: ShockType;
  target_ids?: string[];
  target_tiers?: InstitutionTier[];
  target_assets?: string[];
  magnitude: number;
  trigger_round?: number;
  description?: string;
}

export interface ShockSpec {
  name: string;
  description?: string;
  shocks: ShockItem[];
  seed?: number;
}

export interface InterventionItem {
  intervention_type: InterventionType;
  target_ids?: string[];
  target_tiers?: InstitutionTier[];
  target_assets?: string[];
  budget: number;
  activation_round?: number;
  description?: string;
}

export interface InterventionSpec {
  name: string;
  description?: string;
  interventions: InterventionItem[];
}

export interface PresetEntry {
  id: string;
  label: string;
  shock_spec: ShockSpec;
  suggested_policy: InterventionSpec;
}

export interface EdgeLossEvent {
  round: number;
  source: string;
  target: string;
  channel: string;
  order: number;
  amount: number;
  asset_id?: string | null;
  note: string;
}

export interface NodeSnapshot {
  id: string;
  name: string;
  tier: InstitutionTier;
  total_assets: number;
  total_liabilities: number;
  equity: number;
  equity_loss: number;
  equity_loss_pct: number;
  cash: number;
  leverage_ratio: number;
  lcr: number;
  distress_h: number;
  status: InstitutionStatus;
}

export interface RoundSnapshot {
  round: number;
  nodes: NodeSnapshot[];
  asset_prices: Record<string, number>;
  total_equity: number;
  cumulative_equity_loss: number;
  default_count: number;
  distressed_count: number;
  undercapitalized_count: number;
  fire_sale_volume: number;
  liquidity_shortfall: number;
  events: EdgeLossEvent[];
}

export interface RunMetrics {
  initial_system_equity: number;
  final_system_equity: number;
  total_equity_destroyed: number;
  equity_loss_pct: number;
  initial_exogenous_loss: number;
  contagion_amplification_factor: number;
  loss_by_order: Record<string, number>;
  loss_by_channel: Record<string, number>;
  default_count: number;
  distressed_count: number;
  undercapitalized_count: number;
  total_liquidity_shortfall: number;
  total_fire_sale_volume: number;
  cascade_depth: number;
  public_capital_deployed: number;
  node_rankings: {
    id: string;
    name: string;
    tier: InstitutionTier;
    initial_equity: number;
    final_equity: number;
    equity_loss: number;
    equity_loss_pct: number;
    status: InstitutionStatus;
    debtrank_score: number;
    betweenness_centrality: number;
    loss_transmitted: number;
    loss_received: number;
  }[];
}

export interface RunResult {
  run_id: string;
  network_name: string;
  shock_spec: ShockSpec;
  intervention_spec?: InterventionSpec | null;
  metrics: RunMetrics;
  rounds: RoundSnapshot[];
  edge_losses: EdgeLossEvent[];
  asset_price_history: Record<string, number[]>;
}

export interface CounterfactualDelta {
  baseline_run_id: string;
  policy_run_id: string;
  policy_name: string;
  baseline_equity_loss: number;
  policy_equity_loss: number;
  losses_prevented: number;
  equity_loss_reduction_pct: number;
  baseline_defaults: number;
  policy_defaults: number;
  defaults_prevented: number;
  public_capital_deployed: number;
  containment_roi: number;
  order_savings: Record<string, number>;
  asset_price_protection: Record<string, number>;
}

export interface CompareResponse {
  baseline: RunResult;
  candidates: RunResult[];
  deltas: CounterfactualDelta[];
  best_policy_name: string;
  best_roi: number;
}

export interface MonteCarloResponse {
  n_runs: number;
  elapsed_ms: number;
  mean_loss: number;
  std_loss: number;
  var_95: number;
  cvar_99: number;
  mean_defaults: number;
  max_defaults: number;
  histogram: { bin_start: number; bin_end: number; count: number }[];
  node_default_probs: {
    id: string;
    name: string;
    tier: InstitutionTier;
    default_probability: number;
    expected_equity_loss_pct: number;
  }[];
}

export interface HealthResponse {
  status: string;
  gemini_configured: boolean;
  model: string;
}

export interface NodeCitation {
  run_id: string;
  round: number;
  node_id: string;
  node_name: string;
  channel: string;
  order: number;
  amount: number;
  note: string;
}

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, unknown>;
  summary: string;
  duration_ms: number;
}

export interface GeminiTelemetry {
  model: string;
  interaction_id: string;
  tools_called: ToolCallRecord[];
  latency_ms: number;
  total_tokens: number;
}

export interface AgentAnalysisResponse {
  prompt: string;
  interaction_id: string;
  narrative_markdown: string;
  briefing_markdown: string;
  telemetry: GeminiTelemetry;
  citations: NodeCitation[];
  baseline_run?: RunResult | null;
  optimization?: CompareResponse | null;
}
