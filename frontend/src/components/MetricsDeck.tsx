import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Loader2 } from "lucide-react";
import type { MonteCarloResponse, RunResult } from "../types";

interface MetricsDeckProps {
  simulation: RunResult | null;
  monteCarlo: MonteCarloResponse | null;
  isMcLoading: boolean;
  onRunMonteCarlo: () => void;
}

const ASSET_COLORS: Record<string, string> = {
  US_TREASURY_LONG: "#2563EB",
  AGENCY_MBS: "#D97706",
  COMMERCIAL_REAL_ESTATE: "#DC2626",
  TECH_CORP_CREDIT: "#4B5563",
};

const TOOLTIP_STYLE = {
  backgroundColor: "#111827",
  border: "1px solid #374151",
  borderRadius: "6px",
  color: "#F9FAFB",
  fontSize: "11px",
  fontFamily: '"JetBrains Mono", monospace',
  fontVariantNumeric: "tabular-nums",
  padding: "6px 8px",
};

export function MetricsDeck({
  simulation,
  monteCarlo,
  isMcLoading,
  onRunMonteCarlo,
}: MetricsDeckProps) {
  const m = simulation?.metrics;

  const orderData = m
    ? [
        {
          name: "1st Order",
          loss: Number((m.loss_by_order["1st_order"] ?? 0).toFixed(1)),
          fill: "#DC2626",
        },
        {
          name: "2nd Order",
          loss: Number((m.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
          fill: "#D97706",
        },
        {
          name: "3rd+ Order",
          loss: Number((m.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)),
          fill: "#2563EB",
        },
      ]
    : [];

  const priceSeries = simulation
    ? simulation.rounds.map((r) => {
        const pt: Record<string, number | string> = { round: `t=${r.round}` };
        for (const [aid, p] of Object.entries(r.asset_prices)) {
          pt[aid] = Number((p * 100).toFixed(1));
        }
        return pt;
      })
    : [];

  const mcHistData = monteCarlo
    ? monteCarlo.histogram.map((b) => ({
        range: `$${Math.round(b.bin_start)}B`,
        count: b.count,
        isTail: b.bin_start >= monteCarlo.var_95,
      }))
    : [];

  return (
    <div className="flex flex-col divide-y divide-[#E2E6EC]">
      {/* 2x2 KPI Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-[#E2E6EC] bg-[#FFFFFF]">
        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Equity Destroyed
          </div>
          <div className="text-lg font-mono tabular-nums font-semibold text-[#DC2626] mt-1">
            {m ? `$${m.total_equity_destroyed.toFixed(1)}B` : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
            {m ? `${m.equity_loss_pct.toFixed(1)}% of $${m.initial_system_equity.toFixed(0)}B` : "Awaiting run"}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Amplification (CAF)
          </div>
          <div className="text-lg font-mono tabular-nums font-semibold text-[#111827] mt-1">
            {m ? `${m.contagion_amplification_factor.toFixed(2)}x` : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
            {m ? `Depth: ${m.cascade_depth} rounds` : "Total / Exogenous"}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Defaults / Stressed
          </div>
          <div className="text-lg font-mono tabular-nums font-semibold text-[#111827] mt-1">
            {m ? (
              <>
                <span className={m.default_count > 0 ? "text-[#DC2626]" : "text-[#059669]"}>
                  {m.default_count}
                </span>
                <span className="text-[#9CA3AF] mx-1">/</span>
                <span className="text-[#D97706]">
                  {m.distressed_count + m.undercapitalized_count}
                </span>
              </>
            ) : (
              "—"
            )}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Out of 24 institutions</div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Liquidity Shortfall
          </div>
          <div className="text-lg font-mono tabular-nums font-semibold text-[#111827] mt-1">
            {m ? `$${m.total_liquidity_shortfall.toFixed(1)}B` : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
            {m ? `Fire-Sales: $${m.total_fire_sale_volume.toFixed(1)}B` : "Forced sales"}
          </div>
        </div>
      </div>

      {/* 1st / 2nd / 3rd+ Order Attribution */}
      <div className="p-4 bg-[#FFFFFF]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Order Loss Attribution ($B)
          </h3>
          {simulation && (
            <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
              {simulation.run_id}
            </span>
          )}
        </div>
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={orderData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#111827" strokeOpacity={0.12} />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#6B7280", fontSize: 10 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#6B7280", fontSize: 10, fontFamily: '"JetBrains Mono", monospace' }}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#F1F3F6" }} />
              <Bar dataKey="loss" radius={[3, 3, 0, 0]} maxBarSize={40}>
                {orderData.map((entry, i) => (
                  <Cell key={i} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Asset Price Spiral Trajectory */}
      <div className="p-4 bg-[#FFFFFF]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Asset Price Trajectory (Base = 100)
          </h3>
          <div className="flex items-center gap-2 text-[10px] text-[#6B7280]">
            <span className="flex items-center gap-1">
              <span className="w-2 h-0.5 bg-[#2563EB] inline-block" /> UST
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-0.5 bg-[#D97706] inline-block" /> MBS
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-0.5 bg-[#DC2626] inline-block" /> CRE
            </span>
          </div>
        </div>
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={priceSeries} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#111827" strokeOpacity={0.12} />
              <XAxis
                dataKey="round"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#6B7280", fontSize: 10, fontFamily: '"JetBrains Mono", monospace' }}
              />
              <YAxis
                domain={[45, 102]}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#6B7280", fontSize: 10, fontFamily: '"JetBrains Mono", monospace' }}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {Object.entries(ASSET_COLORS).map(([aid, color]) => (
                <Line
                  key={aid}
                  type="monotone"
                  dataKey={aid}
                  stroke={color}
                  strokeWidth={1.75}
                  dot={false}
                  activeDot={{ r: 3 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Monte Carlo VaR / CVaR */}
      <div className="p-4 bg-[#FFFFFF]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Monte Carlo VaR / CVaR (200 Runs)
          </h3>
          <button
            disabled={isMcLoading}
            onClick={onRunMonteCarlo}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E2E6EC] bg-[#F7F8FA] hover:bg-[#F1F3F6] text-[#111827] text-[11px] font-medium transition cursor-pointer"
          >
            {isMcLoading && <Loader2 className="w-3 h-3 animate-spin" />}
            Run 200x Sweep
          </button>
        </div>

        {monteCarlo ? (
          <>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="rounded border border-[#E2E6EC] bg-[#F7F8FA] px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">Mean</div>
                <div className="text-xs font-mono tabular-nums font-semibold text-[#111827]">
                  ${monteCarlo.mean_loss.toFixed(1)}B
                </div>
              </div>
              <div className="rounded border border-[#E2E6EC] bg-[#F7F8FA] px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[#D97706]">95% VaR</div>
                <div className="text-xs font-mono tabular-nums font-semibold text-[#D97706]">
                  ${monteCarlo.var_95.toFixed(1)}B
                </div>
              </div>
              <div className="rounded border border-[#E2E6EC] bg-[#F7F8FA] px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[#DC2626]">99% CVaR</div>
                <div className="text-xs font-mono tabular-nums font-semibold text-[#DC2626]">
                  ${monteCarlo.cvar_99.toFixed(1)}B
                </div>
              </div>
            </div>
            <div className="h-32">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mcHistData} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#111827" strokeOpacity={0.12} />
                  <XAxis
                    dataKey="range"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#6B7280", fontSize: 9, fontFamily: '"JetBrains Mono", monospace' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#6B7280", fontSize: 9, fontFamily: '"JetBrains Mono", monospace' }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#F1F3F6" }} />
                  <Bar dataKey="count" radius={[2, 2, 0, 0]}>
                    {mcHistData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.isTail ? "#DC2626" : "#64748B"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#6B7280] py-4 text-center">
            Run a 200-scenario perturbed stress sweep to compute Systemic 95% VaR and 99% CVaR.
          </p>
        )}
      </div>
    </div>
  );
}
