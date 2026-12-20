import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ShieldCheck,
  Sparkles,
  Loader2,
  TrendingUp,
  CheckCircle2,
  Eye,
} from "lucide-react";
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

const LEVER_OPTIONS: { type: InterventionType; label: string; desc: string }[] = [
  {
    type: "LIQUIDITY_INJECTION",
    label: "ELA / Liquidity Injection",
    desc: "Discount-window cash preventing forced fire-sales",
  },
  {
    type: "EQUITY_RECAPITALIZATION",
    label: "Equity Recapitalization",
    desc: "Restores Tier-1 capital toward 8% leverage ratio",
  },
  {
    type: "DEPOSIT_BACKSTOP",
    label: "Deposit Guarantee Backstop",
    desc: "Halts uninsured deposit runs on targeted banks",
  },
  {
    type: "ASSET_PURCHASE_QE",
    label: "Asset Purchase Facility (QE)",
    desc: "Absorbs forced asset sales to stabilize prices",
  },
];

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
    const targetIds =
      targetScope === "SELECTED" && selectedNodeId ? [selectedNodeId] : [];
    const targetTiers =
      targetScope !== "SELECTED" && targetScope !== "ALL"
        ? [targetScope as InstitutionTier]
        : [];
    const targetAssets =
      lever === "ASSET_PURCHASE_QE"
        ? ["AGENCY_MBS", "COMMERCIAL_REAL_ESTATE"]
        : [];

    onRunCustomPolicy({
      name: `${label} (${targetScope}, $${budget}B)`,
      description: `Custom crisis-containment lever targeting ${targetScope}`,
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

  // Loss Waterfall Comparison (Unmitigated Baseline vs Contained Policy)
  const waterfallData =
    compareReport && activePolicyRun
      ? [
          {
            order: "1st Order",
            Baseline: Number((compareReport.baseline.metrics.loss_by_order["1st_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["1st_order"] ?? 0).toFixed(1)),
          },
          {
            order: "2nd Order",
            Baseline: Number((compareReport.baseline.metrics.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["2nd_order"] ?? 0).toFixed(1)),
          },
          {
            order: "3rd+ Order",
            Baseline: Number((compareReport.baseline.metrics.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)),
            Contained: Number((activePolicyRun.metrics.loss_by_order["3rd_plus_order"] ?? 0).toFixed(1)),
          },
        ]
      : [];

  // Asset Price Stabilization Overlay (AGENCY_MBS Baseline vs Policy)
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
    <div className="flex flex-col gap-4">
      {/* Policy Controls + Auto-Optimize */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Crisis-Containment A/B Sandbox
            </h3>
          </div>
          <button
            disabled={isLoading}
            onClick={() => onAutoOptimize(budget)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-bold text-xs cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Auto-Optimize Containment
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Policy Lever</label>
            <select
              value={lever}
              onChange={(e) => setLever(e.target.value as InterventionType)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-100"
            >
              {LEVER_OPTIONS.map((opt) => (
                <option key={opt.type} value={opt.type}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Target Scope</label>
            <select
              value={targetScope}
              onChange={(e) =>
                setTargetScope(e.target.value as "SELECTED" | InstitutionTier | "ALL")
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="REGIONAL">Regional Banks</option>
              <option value="NBFI">Investment / NBFIs</option>
              <option value="CCP_HUB">CCP / Payment Hubs</option>
              <option value="GSIB">Tier-1 GSIBs</option>
              {selectedNodeId && (
                <option value="SELECTED">Selected Node ({selectedNodeId})</option>
              )}
              <option value="ALL">System-Wide</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              Budget Cap: <span className="font-mono text-emerald-400">${budget}B</span>
            </label>
            <input
              type="range"
              min={10}
              max={150}
              step={5}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full accent-emerald-400 mt-1"
            />
          </div>
        </div>

        <button
          disabled={isLoading}
          onClick={handleRunCustom}
          className="w-full py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold transition cursor-pointer"
        >
          Test Custom Policy vs. Unmitigated Baseline
        </button>
      </div>

      {/* Candidate Ranking & Containment ROI Results */}
      {compareReport && activeDelta && activePolicyRun ? (
        <>
          {/* ROI Hero Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/35 p-3">
              <div className="flex items-center justify-between text-[10px] text-emerald-300">
                <span>Containment ROI</span>
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-mono font-extrabold text-emerald-400 mt-0.5">
                {activeDelta.containment_roi.toFixed(2)}x
              </div>
              <div className="text-[10px] text-emerald-200/70">
                Capital: ${activeDelta.public_capital_deployed.toFixed(1)}B
              </div>
            </div>

            <div className="rounded-xl border border-sky-800/60 bg-sky-950/30 p-3">
              <div className="text-[10px] text-sky-300">Losses Prevented</div>
              <div className="text-xl font-mono font-extrabold text-sky-300 mt-0.5">
                ${activeDelta.losses_prevented.toFixed(1)}B
              </div>
              <div className="text-[10px] text-sky-200/70">
                -{activeDelta.equity_loss_reduction_pct.toFixed(1)}% vs baseline
              </div>
            </div>

            <div className="rounded-xl border border-amber-800/60 bg-amber-950/30 p-3">
              <div className="text-[10px] text-amber-300">Institutions Saved</div>
              <div className="text-xl font-mono font-extrabold text-amber-300 mt-0.5">
                {activeDelta.defaults_prevented}
              </div>
              <div className="text-[10px] text-amber-200/70">
                Defaults: {activeDelta.baseline_defaults} → {activeDelta.policy_defaults}
              </div>
            </div>
          </div>

          {/* Strategy Selector List */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Evaluated Policies ({compareReport.deltas.length})
              </span>
              <button
                onClick={() => onPreviewPolicyOnGraph(activePolicyRun)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold cursor-pointer"
              >
                <Eye className="w-3 h-3" /> Preview Contained Graph
              </button>
            </div>
            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
              {compareReport.deltas.map((d, idx) => (
                <button
                  key={d.policy_run_id}
                  onClick={() => onSelectPolicyIdx(idx)}
                  className={`flex items-center justify-between gap-2 text-left px-3 py-2 rounded-xl border text-xs transition cursor-pointer ${
                    idx === selectedPolicyIdx
                      ? "bg-emerald-500/15 border-emerald-500/60 text-white"
                      : "bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {d.policy_name === compareReport.best_policy_name && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span className="truncate font-medium">{d.policy_name}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                    <span className="text-sky-300">-${d.losses_prevented.toFixed(1)}B</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                      {d.containment_roi.toFixed(2)}x
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Loss Waterfall Comparison */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Loss Waterfall: Unmitigated vs. Contained ($B)
            </h4>
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterfallData} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="order" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "10px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="Baseline" fill="#f43f5e" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="Contained" fill="#10b981" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Asset Price Stabilization Overlay */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Agency MBS Price Stabilization Overlay (Indexed = 100)
            </h4>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={priceOverlayData} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="round" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis domain={[55, 102]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "10px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line type="monotone" dataKey="Unmitigated" stroke="#f43f5e" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="Contained" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-8 text-center text-xs text-slate-400">
          Click <span className="text-emerald-400 font-semibold">&quot;Auto-Optimize Containment&quot;</span> to search across ELA, Equity Recap, Deposit Backstop, and Asset QE for the highest Containment ROI under your budget cap.
        </div>
      )}
    </div>
  );
}
