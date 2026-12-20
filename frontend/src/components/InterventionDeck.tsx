import { useState } from "react";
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
} from "recharts";
import type {
  CompareResponse,
  InstitutionTier,
  InterventionSpec,
  InterventionType,
  RunResult,
} from "../types";

interface InterventionDeckProps {
  compareReport: CompareResponse | null;
  selectedPolicyIdx: number;
  onSelectPolicyIdx: (idx: number) => void;
  selectedNodeId: string | null;
  isLoading: boolean;
  onAutoOptimize: (budget: number) => void;
  onRunCustomPolicy: (policy: InterventionSpec) => void;
  onPreviewPolicyOnGraph: (run: RunResult) => void;
}

const LEVER_OPTIONS: { type: InterventionType; label: string }[] = [
  { type: "LIQUIDITY_INJECTION", label: "ELA / Liquidity Injection" },
  { type: "EQUITY_RECAPITALIZATION", label: "Equity Recapitalization" },
  { type: "DEPOSIT_BACKSTOP", label: "Deposit Guarantee Backstop" },
  { type: "ASSET_PURCHASE_QE", label: "Asset Purchase Facility (QE)" },
];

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

export function InterventionDeck({
  compareReport,
  selectedPolicyIdx,
  onSelectPolicyIdx,
  selectedNodeId,
  isLoading,
  onAutoOptimize,
  onRunCustomPolicy,
  onPreviewPolicyOnGraph,
}: InterventionDeckProps) {
  const [lever, setLever] = useState<InterventionType>("LIQUIDITY_INJECTION");
  const [budget, setBudget] = useState<number>(50);
  const [targetScope, setTargetScope] = useState<"SELECTED" | InstitutionTier | "ALL">("REGIONAL");

  const activeDelta =
    compareReport && compareReport.deltas[selectedPolicyIdx]
      ? compareReport.deltas[selectedPolicyIdx]
      : null;
  const activePolicyRun =
    compareReport && compareReport.candidates[selectedPolicyIdx]
      ? compareReport.candidates[selectedPolicyIdx]
      : null;

  const handleRunCustom = () => {
    const label = LEVER_OPTIONS.find((l) => l.type === lever)?.label ?? lever;
    const targetIds = targetScope === "SELECTED" && selectedNodeId ? [selectedNodeId] : [];
    const targetTiers =
      targetScope !== "SELECTED" && targetScope !== "ALL"
        ? [targetScope as InstitutionTier]
        : [];
    const targetAssets =
      lever === "ASSET_PURCHASE_QE" ? ["AGENCY_MBS", "COMMERCIAL_REAL_ESTATE"] : [];

    onRunCustomPolicy({
      name: `${label} (${targetScope}, $${budget}B)`,
      description: `Counterfactual containment policy targeting ${targetScope}`,
      interventions: [
        {
          intervention_type: lever,
          target_ids: targetIds,
          target_tiers: targetTiers,
          target_assets: targetAssets,
          budget,
          activation_round: 0,
        },
      ],
    });
  };

  const waterfallData =
    compareReport && activePolicyRun
      ? [
          {
            order: "1st",
            Unmitigated: Number((compareReport.baseline.metrics.loss_by_order["1st_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["1st_order"] ?? 0).toFixed(1)),
          },
          {
            order: "2nd",
            Unmitigated: Number((compareReport.baseline.metrics.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
          },
          {
            order: "3rd+",
            Unmitigated: Number((compareReport.baseline.metrics.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)),
          },
        ]
      : [];

  const priceOverlayData =
    compareReport && activePolicyRun
      ? (() => {
          const bHist = compareReport.baseline.asset_price_history["AGENCY_MBS"] ?? [];
          const pHist = activePolicyRun.asset_price_history["AGENCY_MBS"] ?? [];
          const len = Math.max(bHist.length, pHist.length);
          return Array.from({ length: len }, (_, i) => ({
            round: `t=${String(i).padStart(2, "0")}`,
            Unmitigated: Number(((bHist[Math.min(i, bHist.length - 1)] ?? 1) * 100).toFixed(1)),
            Contained: Number(((pHist[Math.min(i, pHist.length - 1)] ?? 1) * 100).toFixed(1)),
          }));
        })()
      : [];

  return (
    <div className="flex flex-col bg-[#12151B]">
      {/* Control Band */}
      <section className="p-4 border-b border-[#252A34] bg-[#0B0D10] flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
            01 Policy Instrument &amp; Cap
          </span>
          <button
            disabled={isLoading}
            onClick={() => onAutoOptimize(budget)}
            className="px-2.5 py-1 rounded-[2px] bg-[#4F86C6] hover:bg-[#3F73B0] disabled:opacity-40 text-[#0B0D10] font-semibold text-xs transition-colors duration-150 cursor-pointer"
          >
            {isLoading ? "Optimizing..." : "Auto-Optimize"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#8A919E] mb-1">
              Policy Lever
            </label>
            <select
              value={lever}
              onChange={(e) => setLever(e.target.value as InterventionType)}
              className="w-full rounded-[2px] bg-[#12151B] border border-[#252A34] px-2 py-1.5 text-xs text-[#E8EAEF]"
            >
              {LEVER_OPTIONS.map((opt) => (
                <option key={opt.type} value={opt.type}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#8A919E] mb-1">
              Target Scope
            </label>
            <select
              value={targetScope}
              onChange={(e) =>
                setTargetScope(e.target.value as "SELECTED" | InstitutionTier | "ALL")
              }
              className="w-full rounded-[2px] bg-[#12151B] border border-[#252A34] px-2 py-1.5 text-xs text-[#E8EAEF]"
            >
              <option value="REGIONAL">Regional Banks</option>
              <option value="NBFI">Investment / NBFIs</option>
              <option value="CCP_HUB">CCP / Payment Hubs</option>
              <option value="GSIB">Tier-1 GSIBs</option>
              {selectedNodeId && <option value="SELECTED">Node ({selectedNodeId})</option>}
              <option value="ALL">System-Wide</option>
            </select>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#8A919E]">Capital Budget Cap</span>
            <span className="font-mono tabular-nums font-medium text-[#E8EAEF]">${budget}B</span>
          </div>
          <input
            type="range"
            min={10}
            max={150}
            step={5}
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <button
          disabled={isLoading}
          onClick={handleRunCustom}
          className="w-full py-1.5 rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#4F86C6] disabled:opacity-40 text-[#E8EAEF] text-xs font-medium transition-colors duration-150 cursor-pointer"
        >
          Compare Custom Policy vs. Baseline
        </button>
      </section>

      {compareReport && activeDelta && activePolicyRun ? (
        <>
          {/* Flat 3-Column Hairline ROI Strip */}
          <div className="grid grid-cols-3 border-b border-[#252A34] divide-x divide-[#252A34] bg-[#12151B]">
            <div className="p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#8A919E]">
                Containment ROI
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold text-[#2E9E6E] mt-0.5">
                {activeDelta.containment_roi.toFixed(2)}x
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#8A919E]">
                Cap ${activeDelta.public_capital_deployed.toFixed(1)}B
              </div>
            </div>

            <div className="p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#8A919E]">
                Loss Prevented
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold text-[#4F86C6] mt-0.5">
                ${activeDelta.losses_prevented.toFixed(1)}B
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#8A919E]">
                -{activeDelta.equity_loss_reduction_pct.toFixed(1)}%
              </div>
            </div>

            <div className="p-3">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#8A919E]">
                Saved Banks
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold text-[#E8EAEF] mt-0.5">
                {activeDelta.defaults_prevented}
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#8A919E]">
                {activeDelta.baseline_defaults} → {activeDelta.policy_defaults} def
              </div>
            </div>
          </div>

          {/* Hairline-Divided Evaluated Policy Rows */}
          <section className="p-4 border-b border-[#252A34] bg-[#0B0D10]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
                02 Evaluated Policies ({compareReport.deltas.length})
              </span>
              <button
                onClick={() => onPreviewPolicyOnGraph(activePolicyRun)}
                className="text-[11px] font-mono text-[#4F86C6] underline underline-offset-4 hover:text-[#E8EAEF] cursor-pointer"
              >
                Preview on Graph ↗
              </button>
            </div>

            <div className="flex flex-col divide-y divide-[#252A34] border-t border-b border-[#252A34]">
              {compareReport.deltas.map((d, idx) => {
                const active = idx === selectedPolicyIdx;
                return (
                  <button
                    key={d.policy_run_id}
                    onClick={() => onSelectPolicyIdx(idx)}
                    className={`flex items-center justify-between gap-2 py-2 px-2 text-left text-xs transition-colors duration-150 cursor-pointer ${
                      active
                        ? "bg-[#181C24] text-[#E8EAEF] font-medium border-l-2 border-[#4F86C6]"
                        : "text-[#8A919E] hover:text-[#E8EAEF]"
                    }`}
                  >
                    <span className="truncate">{d.policy_name}</span>
                    <span className="font-mono tabular-nums text-[11px] text-[#2E9E6E] shrink-0">
                      {d.containment_roi.toFixed(2)}x
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Loss Comparison Chart */}
          <section className="p-4 border-b border-[#252A34] bg-[#12151B]">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
                03 Unmitigated vs. Contained ($B)
              </h4>
              <div className="flex items-center gap-3 text-[10px] font-mono text-[#8A919E]">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 bg-[#D94B43] inline-block" /> Unmitigated
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 bg-[#2E9E6E] inline-block" /> Contained
                </span>
              </div>
            </div>
            <div className="h-32">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterfallData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#252A34" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="order"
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
                  <Bar dataKey="Unmitigated" fill="#D94B43" maxBarSize={22} />
                  <Bar dataKey="Contained" fill="#2E9E6E" maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Agency MBS Stabilization */}
          <section className="p-4 bg-[#12151B]">
            <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E] mb-3">
              Agency MBS Stabilization (Base 100)
            </h4>
            <div className="h-28">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={priceOverlayData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#252A34" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="round"
                    axisLine={{ stroke: "#252A34" }}
                    tickLine={false}
                    tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
                  />
                  <YAxis
                    domain={[55, 102]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#8A919E", fontSize: 10, fontFamily: '"IBM Plex Mono", monospace' }}
                  />
                  <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="Unmitigated" stroke="#D94B43" strokeWidth={1.5} dot={false} />
                  <Line type="monotone" dataKey="Contained" stroke="#2E9E6E" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      ) : (
        <div className="p-6 text-xs text-[#8A919E] leading-relaxed">
          Select <span className="font-medium text-[#E8EAEF]">Auto-Optimize</span> to evaluate ELA,
          Equity Recapitalization, Deposit Backstop, and Asset Purchase QE under your budget cap.
        </div>
      )}
    </div>
  );
}
