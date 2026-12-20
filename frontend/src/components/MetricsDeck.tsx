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
import type { MonteCarloResponse, RunResult } from "../types";

interface MetricsDeckProps {
  simulation: RunResult | null;
  monteCarlo: MonteCarloResponse | null;
  isMcLoading: boolean;
  onRunMonteCarlo: () => void;
}

const ASSET_COLORS: Record<string, string> = {
  US_TREASURY_LONG: "#4F86C6",
  AGENCY_MBS: "#D48A29",
  COMMERCIAL_REAL_ESTATE: "#D94B43",
  TECH_CORP_CREDIT: "#636B78",
};

const DARK_TOOLTIP_STYLE = {
  backgroundColor: "#0B0D10",
  border: "1px solid #252A34",
  borderRadius: "2px",
  boxShadow: "none",
  color: "#E8EAEF",
  fontSize: "11px",
  fontFamily: '"IBM Plex Mono", monospace',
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
          fill: "#D94B43",
        },
        {
          name: "2nd Order",
          loss: Number((m.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
          fill: "#D48A29",
        },
        {
          name: "3rd+ Order",
          loss: Number((m.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)),
          fill: "#4F86C6",
        },
      ]
    : [];

  const priceSeries = simulation
    ? simulation.rounds.map((r) => {
        const pt: Record<string, number | string> = {
          round: `t=${String(r.round).padStart(2, "0")}`,
        };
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
    <div className="flex flex-col bg-[#12151B]">
      {/* Flat 2x2 Hairline KPI Ledger */}
      <div className="grid grid-cols-2 border-b border-[#252A34] bg-[#12151B]">
        <div className="p-4 border-r border-b border-[#252A34]">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            Equity Destroyed
          </div>
          <div className="text-[22px] leading-tight font-mono tabular-nums font-medium text-[#D94B43] mt-1">
            {m ? `$${m.total_equity_destroyed.toFixed(1)}B` : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#8A919E] mt-1">
            {m
              ? `${m.equity_loss_pct.toFixed(1)}% of $${m.initial_system_equity.toFixed(0)}B`
              : "Awaiting run"}
          </div>
        </div>

        <div className="p-4 border-b border-[#252A34]">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            Amplification (CAF)
          </div>
          <div className="text-[22px] leading-tight font-mono tabular-nums font-medium text-[#E8EAEF] mt-1">
            {m ? `${m.contagion_amplification_factor.toFixed(2)}x` : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#8A919E] mt-1">
            {m ? `Depth: ${m.cascade_depth} rounds` : "Total / Exogenous"}
          </div>
        </div>

        <div className="p-4 border-r border-[#252A34]">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            Defaults / Stressed
          </div>
          <div className="text-[22px] leading-tight font-mono tabular-nums font-medium text-[#E8EAEF] mt-1">
            {m ? (
              <>
                <span className={m.default_count > 0 ? "text-[#D94B43]" : "text-[#2E9E6E]"}>
                  {m.default_count}
                </span>
                <span className="text-[#59606E] mx-1">/</span>
                <span className="text-[#D48A29]">
                  {m.distressed_count + m.undercapitalized_count}
                </span>
              </>
            ) : (
              "—"
            )}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#8A919E] mt-1">
            Of 24 institutions
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            Liquidity Shortfall
          </div>
          <div className="text-[22px] leading-tight font-mono tabular-nums font-medium text-[#E8EAEF] mt-1">
            {m ? `$${m.total_liquidity_shortfall.toFixed(1)}B` : "—"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#8A919E] mt-1">
            {m ? `Fire-sales $${m.total_fire_sale_volume.toFixed(1)}B` : "Forced liquidation"}
          </div>
        </div>
      </div>

      {/* Band 1: Order Attribution */}
      <section className="p-4 border-b border-[#252A34] bg-[#12151B]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            01 Order Loss Attribution ($B)
          </h3>
          {simulation && (
            <span className="text-[10px] font-mono tabular-nums text-[#8A919E]">
              {simulation.run_id}
            </span>
          )}
        </div>
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={orderData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#252A34" strokeDasharray="3 3" />
              <XAxis
                dataKey="name"
                axisLine={{ stroke: "#252A34" }}
                tickLine={false}
                tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
              />
              <Tooltip contentStyle={DARK_TOOLTIP_STYLE} cursor={{ fill: "#181C24" }} />
              <Bar dataKey="loss" maxBarSize={36}>
                {orderData.map((entry, i) => (
                  <Cell key={i} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Band 2: Asset Price Trajectory */}
      <section className="p-4 border-b border-[#252A34] bg-[#12151B]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            02 Asset Price Trajectory (Base 100)
          </h3>
          <div className="flex items-center gap-2.5 text-[10px] font-mono text-[#8A919E]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#4F86C6] inline-block" /> UST
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#D48A29] inline-block" /> MBS
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#D94B43] inline-block" /> CRE
            </span>
          </div>
        </div>
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={priceSeries} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#252A34" strokeDasharray="3 3" />
              <XAxis
                dataKey="round"
                axisLine={{ stroke: "#252A34" }}
                tickLine={false}
                tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
              />
              <YAxis
                domain={[45, 102]}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
              />
              <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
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
      </section>

      {/* Band 3: Monte Carlo VaR / CVaR */}
      <section className="p-4 bg-[#12151B]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            03 Monte Carlo VaR / CVaR (200 Runs)
          </h3>
          <button
            disabled={isMcLoading}
            onClick={onRunMonteCarlo}
            className="px-2.5 py-1 rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#4F86C6] disabled:opacity-40 text-[#E8EAEF] text-[11px] font-mono transition-colors duration-150 cursor-pointer"
          >
            {isMcLoading ? "Computing..." : "Run 200x Sweep"}
          </button>
        </div>

        {monteCarlo ? (
          <>
            <div className="grid grid-cols-3 border-t border-b border-[#252A34] mb-3 divide-x divide-[#252A34]">
              <div className="py-2 pr-2">
                <div className="text-[10px] font-mono uppercase text-[#8A919E]">Mean</div>
                <div className="text-xs font-mono tabular-nums font-medium text-[#E8EAEF]">
                  ${monteCarlo.mean_loss.toFixed(1)}B
                </div>
              </div>
              <div className="py-2 px-2">
                <div className="text-[10px] font-mono uppercase text-[#D48A29]">95% VaR</div>
                <div className="text-xs font-mono tabular-nums font-medium text-[#D48A29]">
                  ${monteCarlo.var_95.toFixed(1)}B
                </div>
              </div>
              <div className="py-2 pl-2">
                <div className="text-[10px] font-mono uppercase text-[#D94B43]">99% CVaR</div>
                <div className="text-xs font-mono tabular-nums font-medium text-[#D94B43]">
                  ${monteCarlo.cvar_99.toFixed(1)}B
                </div>
              </div>
            </div>

            <div className="h-32">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mcHistData} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#252A34" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="range"
                    axisLine={{ stroke: "#252A34" }}
                    tickLine={false}
                    tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
                  />
                  <Tooltip contentStyle={DARK_TOOLTIP_STYLE} cursor={{ fill: "#181C24" }} />
                  <Bar dataKey="count">
                    {mcHistData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.isTail ? "#D94B43" : "#636B78"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#8A919E] py-3">
            Execute a 200-scenario perturbed stress sweep to compute Systemic 95% VaR and 99% CVaR.
          </p>
        )}
      </section>
    </div>
  );
}
