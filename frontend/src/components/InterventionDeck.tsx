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
import { Eye, Loader2 } from "lucide-react";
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
      description: `Policy intervention targeting ${targetScope}`,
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
            order: "1st Order",
            Unmitigated: Number((compareReport.baseline.metrics.loss_by_order["1st_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["1st_order"] ?? 0).toFixed(1)),
          },
          {
            order: "2nd Order",
            Unmitigated: Number((compareReport.baseline.metrics.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
          },
          {
            order: "3rd+ Order",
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
            round: `t=${i}`,
            Unmitigated: Number(((bHist[Math.min(i, bHist.length - 1)] ?? 1) * 100).toFixed(1)),
            Contained: Number(((pHist[Math.min(i, pHist.length - 1)] ?? 1) * 100).toFixed(1)),
          }));
        })()
      : [];

  return (
    <div className="flex flex-col divide-y divide-[#E2E6EC] bg-[#FFFFFF]">
      {/* Policy Controls */}
      <div className="p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Policy Configuration
          </h3>
          <button
            disabled={isLoading}
            onClick={() => onAutoOptimize(budget)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-[#FFFFFF] font-medium text-xs transition cursor-pointer"
          >
            {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Auto-Optimize
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#6B7280] mb-1">
              Policy Lever
            </label>
            <select
              value={lever}
              onChange={(e) => setLever(e.target.value as InterventionType)}
              className="w-full rounded-md bg-[#F7F8FA] border border-[#E2E6EC] px-2 py-1.5 text-xs text-[#111827] focus:outline-none focus:border-[#2563EB]"
            >
              {LEVER_OPTIONS.map((opt) => (
                <option key={opt.type} value={opt.type}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#6B7280] mb-1">
              Target Scope
            </label>
            <select
              value={targetScope}
              onChange={(e) =>
                setTargetScope(e.target.value as "SELECTED" | InstitutionTier | "ALL")
              }
              className="w-full rounded-md bg-[#F7F8FA] border border-[#E2E6EC] px-2 py-1.5 text-xs text-[#111827] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="REGIONAL">Regional Banks</option>
              <option value="NBFI">Investment / NBFIs</option>
              <option value="CCP_HUB">CCP / Payment Hubs</option>
              <option value="GSIB">Tier-1 GSIBs</option>
              {selectedNodeId && (
                <option value="SELECTED">Node ({selectedNodeId})</option>
              )}
              <option value="ALL">System-Wide</option>
            </select>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#4B5563]">Capital Budget Cap</span>
            <span className="font-mono tabular-nums font-medium text-[#111827]">
              ${budget}B
            </span>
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
          className="w-full py-1.5 rounded-md border border-[#E2E6EC] bg-[#F7F8FA] hover:bg-[#F1F3F6] text-[#111827] text-xs font-medium transition cursor-pointer"
        >
          Compare Custom Policy vs. Baseline
        </button>
      </div>

      {compareReport && activeDelta && activePolicyRun ? (
        <>
          {/* Counterfactual KPI Strip */}
          <div className="grid grid-cols-3 divide-x divide-[#E2E6EC]">
            <div className="p-3">
              <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                Containment ROI
              </div>
              <div className="text-base font-mono tabular-nums font-semibold text-[#059669] mt-0.5">
                {activeDelta.containment_roi.toFixed(2)}x
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#6B7280]">
                Cap ${activeDelta.public_capital_deployed.toFixed(1)}B
              </div>
            </div>

            <div className="p-3">
              <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                Loss Prevented
              </div>
              <div className="text-base font-mono tabular-nums font-semibold text-[#2563EB] mt-0.5">
                ${activeDelta.losses_prevented.toFixed(1)}B
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#6B7280]">
                -{activeDelta.equity_loss_reduction_pct.toFixed(1)}%
              </div>
            </div>

            <div className="p-3">
              <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                Saved Banks
              </div>
              <div className="text-base font-mono tabular-nums font-semibold text-[#111827] mt-0.5">
                {activeDelta.defaults_prevented}
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#6B7280]">
                {activeDelta.baseline_defaults} → {activeDelta.policy_defaults} def
              </div>
            </div>
          </div>

          {/* Strategy List */}
          <div className="p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Evaluated Policies ({compareReport.deltas.length})
              </span>
              <button
                onClick={() => onPreviewPolicyOnGraph(activePolicyRun)}
                className="flex items-center gap-1 px-2 py-1 rounded border border-[#2563EB]/30 bg-[#2563EB]/8 hover:bg-[#2563EB]/15 text-[#2563EB] text-[11px] font-medium cursor-pointer"
              >
                <Eye className="w-3 h-3" /> Preview on Graph
              </button>
            </div>

            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
              {compareReport.deltas.map((d, idx) => (
                <button
                  key={d.policy_run_id}
                  onClick={() => onSelectPolicyIdx(idx)}
                  className={`flex items-center justify-between gap-2 text-left px-2.5 py-1.5 rounded-md border text-xs transition cursor-pointer ${
                    idx === selectedPolicyIdx
                      ? "bg-[#2563EB]/8 border-[#2563EB]/40 text-[#111827] font-medium"
                      : "bg-[#FFFFFF] border-[#E2E6EC] text-[#4B5563] hover:bg-[#F7F8FA]"
                  }`}
                >
                  <span className="truncate">{d.policy_name}</span>
                  <span className="font-mono tabular-nums text-[11px] shrink-0 text-[#059669] font-semibold">
                    {d.containment_roi.toFixed(2)}x
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Loss Waterfall: Unmitigated vs Contained */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Loss Comparison ($B)
              </h4>
              <div className="flex items-center gap-2.5 text-[10px] text-[#6B7280]">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#DC2626] inline-block" /> Unmitigated
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#059669] inline-block" /> Contained
                </span>
              </div>
            </div>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterfallData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#111827" strokeOpacity={0.12} />
                  <XAxis
                    dataKey="order"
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
                  <Bar dataKey="Unmitigated" fill="#DC2626" radius={[2, 2, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="Contained" fill="#059669" radius={[2, 2, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Agency MBS Stabilization */}
          <div className="p-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-3">
              Agency MBS Price Stabilization (Base = 100)
            </h4>
            <div className="h-32">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={priceOverlayData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#111827" strokeOpacity={0.12} />
                  <XAxis
                    dataKey="round"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#6B7280", fontSize: 10, fontFamily: '"JetBrains Mono", monospace' }}
                  />
                  <YAxis
                    domain={[55, 102]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#6B7280", fontSize: 10, fontFamily: '"JetBrains Mono", monospace' }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="Unmitigated" stroke="#DC2626" strokeWidth={1.75} dot={false} />
                  <Line type="monotone" dataKey="Contained" stroke="#059669" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      ) : (
        <div className="p-8 text-center text-xs text-[#6B7280]">
          Click <strong className="text-[#111827]">Auto-Optimize</strong> to evaluate ELA, Equity Recap, Deposit Backstop, and Asset QE under your capital budget.
        </div>
      )}
    </div>
  );
}
