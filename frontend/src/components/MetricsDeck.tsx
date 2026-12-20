import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import {
  TrendingDown,
  Activity,
  AlertTriangle,
  Droplets,
  BarChart3,
  Loader2,
} from "lucide-react";
import type { MonteCarloResponse, RunResult } from "../types";

interface MetricsDeckProps {
  simulation: RunResult | null;
  monteCarlo: MonteCarloResponse | null;
  isMcLoading: boolean;
  onRunMonteCarlo: () => void;
}

const ASSET_COLORS: Record<string, string> = {
  US_TREASURY_LONG: "#38bdf8",
  AGENCY_MBS: "#f59e0b",
  COMMERCIAL_REAL_ESTATE: "#f43f5e",
  TECH_CORP_CREDIT: "#a855f7",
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
        { name: "1st Order", loss: Number((m.loss_by_order["1st_order"] ?? 0).toFixed(1)), fill: "#f43f5e" },
        { name: "2nd Order", loss: Number((m.loss_by_order["2nd_order"] ?? 0).toFixed(1)), fill: "#f59e0b" },
        { name: "3rd+ Order", loss: Number((m.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)), fill: "#a855f7" },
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
    <div className="flex flex-col gap-4">
      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Equity Destroyed</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="text-lg font-mono font-bold text-rose-400 mt-1">
            {m ? `$${m.total_equity_destroyed.toFixed(1)}B` : "—"}
          </div>
          <div className="text-[10px] text-slate-500">
            {m ? `${m.equity_loss_pct.toFixed(1)}% of $${m.initial_system_equity.toFixed(0)}B` : "Awaiting run"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Amplification (CAF)</span>
            <Activity className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-lg font-mono font-bold text-amber-400 mt-1">
            {m ? `${m.contagion_amplification_factor.toFixed(2)}x` : "—"}
          </div>
          <div className="text-[10px] text-slate-500">
            {m ? `Depth: ${m.cascade_depth} rounds` : "Total / Exogenous"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Defaults / Stressed</span>
            <AlertTriangle className="w-3.5 h-3.5 text-orange-400" />
          </div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1">
            {m ? `${m.default_count} / ${m.distressed_count + m.undercapitalized_count}` : "—"}
          </div>
          <div className="text-[10px] text-slate-500">
            Out of 24 institutions
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Liquidity Shortfall</span>
            <Droplets className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="text-lg font-mono font-bold text-sky-400 mt-1">
            {m ? `$${m.total_liquidity_shortfall.toFixed(1)}B` : "—"}
          </div>
          <div className="text-[10px] text-slate-500">
            {m ? `Fire-Sales: $${m.total_fire_sale_volume.toFixed(1)}B` : "Forced sales"}
          </div>
        </div>
      </div>

      {/* 1st / 2nd / 3rd+ Order Loss Breakdown */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            1st / 2nd / 3rd+-Order Contagion Attribution ($B)
          </h3>
          {m && (
            <span className="text-[10px] font-mono text-slate-400">
              Run `{simulation?.run_id}`
            </span>
          )}
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={orderData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  borderColor: "#334155",
                  borderRadius: "10px",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="loss" radius={[6, 6, 0, 0]}>
                {orderData.map((entry, i) => (
                  <Cell key={i} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Asset Price Spiral Trajectory */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
          Asset Price Spiral Trajectory (Indexed to 100)
        </h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={priceSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="round" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis domain={[40, 102]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  borderColor: "#334155",
                  borderRadius: "10px",
                  fontSize: "12px",
                }}
              />
              {Object.entries(ASSET_COLORS).map(([aid, color]) => (
                <Line
                  key={aid}
                  type="monotone"
                  dataKey={aid}
                  stroke={color}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Monte Carlo VaR / CVaR Distribution */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Monte Carlo Systemic VaR / CVaR (200 Runs)
            </h3>
          </div>
          <button
            disabled={isMcLoading}
            onClick={onRunMonteCarlo}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-semibold cursor-pointer"
          >
            {isMcLoading && <Loader2 className="w-3 h-3 animate-spin" />}
            Run 200x MC
          </button>
        </div>

        {monteCarlo ? (
          <>
            <div className="grid grid-cols-3 gap-2 mb-3 text-center">
              <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400">Mean Loss</div>
                <div className="text-xs font-mono font-bold text-slate-100">
                  ${monteCarlo.mean_loss.toFixed(1)}B
                </div>
              </div>
              <div className="rounded-lg bg-amber-950/40 border border-amber-800/50 p-2">
                <div className="text-[10px] text-amber-300">95% Systemic VaR</div>
                <div className="text-xs font-mono font-bold text-amber-400">
                  ${monteCarlo.var_95.toFixed(1)}B
                </div>
              </div>
              <div className="rounded-lg bg-rose-950/40 border border-rose-800/50 p-2">
                <div className="text-[10px] text-rose-300">99% CVaR (ES)</div>
                <div className="text-xs font-mono font-bold text-rose-400">
                  ${monteCarlo.cvar_99.toFixed(1)}B
                </div>
              </div>
            </div>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mcHistData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="range" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "10px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {mcHistData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.isTail ? "#f43f5e" : "#38bdf8"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <div className="text-xs text-slate-500 py-8 text-center">
            Click &quot;Run 200x MC&quot; to compute the perturbed systemic loss distribution, 95% VaR, and 99% CVaR.
          </div>
        )}
      </div>
    </div>
  );
}
