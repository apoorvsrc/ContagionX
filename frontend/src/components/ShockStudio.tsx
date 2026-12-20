import { useState } from "react";
import { Loader2, Play, Send } from "lucide-react";
import type { FinancialNetwork, ShockItem, ShockSpec } from "../types";

interface ShockStudioProps {
  network: FinancialNetwork;
  selectedNodeId: string | null;
  isLoading: boolean;
  onRunSimulation: (spec: ShockSpec) => void;
  onRunPrompt: (prompt: string) => void;
}

export function ShockStudio({
  network,
  selectedNodeId,
  isLoading,
  onRunSimulation,
  onRunPrompt,
}: ShockStudioProps) {
  const [rateBps, setRateBps] = useState<number>(300);
  const [assetCrashPct, setAssetCrashPct] = useState<number>(0);
  const [depositRunPct, setDepositRunPct] = useState<number>(40);
  const [fundingFreezePct, setFundingFreezePct] = useState<number>(0);
  const [nlPrompt, setNlPrompt] = useState<string>(
    "300 bps rate hike + 40% uninsured deposit run on Silicon Coast Bank and regional banks"
  );

  const selectedInst = selectedNodeId
    ? network.nodes.find((n) => n.id === selectedNodeId)
    : null;

  const buildCustomShock = (): ShockSpec => {
    const shocks: ShockItem[] = [];
    if (rateBps > 0) {
      shocks.push({
        shock_type: "INTEREST_RATE_HIKE",
        magnitude: Number((rateBps / 10000).toFixed(4)),
        trigger_round: 0,
        description: `+${rateBps} bps rate hike`,
      });
    }
    if (assetCrashPct > 0) {
      shocks.push({
        shock_type: "ASSET_PRICE_CRASH",
        target_assets: ["COMMERCIAL_REAL_ESTATE", "AGENCY_MBS"],
        magnitude: Number((assetCrashPct / 100).toFixed(3)),
        trigger_round: 0,
        description: `-${assetCrashPct}% CRE & MBS crash`,
      });
    }
    if (depositRunPct > 0) {
      shocks.push({
        shock_type: "DEPOSIT_RUN",
        target_ids: selectedNodeId ? [selectedNodeId] : ["REG_1", "REG_2"],
        magnitude: Number((depositRunPct / 100).toFixed(3)),
        trigger_round: 0,
        description: `${depositRunPct}% uninsured deposit run`,
      });
    }
    if (fundingFreezePct > 0) {
      shocks.push({
        shock_type: "FUNDING_FREEZE",
        target_tiers: ["NBFI"],
        magnitude: Number((fundingFreezePct / 100).toFixed(3)),
        trigger_round: 0,
        description: `${fundingFreezePct}% NBFI funding freeze`,
      });
    }
    return {
      name: `Custom Stress (+${rateBps} bps / ${depositRunPct}% Run)`,
      shocks:
        shocks.length > 0
          ? shocks
          : [{ shock_type: "INTEREST_RATE_HIKE", magnitude: 0.025, trigger_round: 0 }],
      seed: 42,
    };
  };

  const triggerNodeShock = (type: "NODE_DEFAULT" | "DEPOSIT_RUN") => {
    if (!selectedInst) return;
    onRunSimulation({
      name:
        type === "NODE_DEFAULT"
          ? `Direct Default: ${selectedInst.name}`
          : `50% Deposit Run: ${selectedInst.name}`,
      shocks: [
        {
          shock_type: type,
          target_ids: [selectedInst.id],
          magnitude: type === "NODE_DEFAULT" ? 1.0 : 0.5,
          trigger_round: 0,
          description: `Direct node shock on ${selectedInst.id}`,
        },
      ],
      seed: 42,
    });
  };

  return (
    <aside className="flex flex-col h-full bg-[#FFFFFF] border-r border-[#E2E6EC] overflow-y-auto">
      {/* Section 1: Natural Language Scenario Query */}
      <div className="p-4 border-b border-[#E2E6EC]">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
          Scenario Query
        </div>
        <textarea
          rows={3}
          value={nlPrompt}
          onChange={(e) => setNlPrompt(e.target.value)}
          placeholder="Describe macro or institution stress..."
          className="w-full rounded-md bg-[#F7F8FA] border border-[#E2E6EC] px-2.5 py-2 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#2563EB] resize-none"
        />
        <button
          disabled={isLoading || !nlPrompt.trim()}
          onClick={() => onRunPrompt(nlPrompt)}
          className="mt-2 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-[#FFFFFF] font-medium text-xs transition cursor-pointer"
        >
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          Translate &amp; Analyze
        </button>
      </div>

      {/* Section 2: Macro & Systemic Shock Parameters */}
      <div className="p-4 border-b border-[#E2E6EC] flex flex-col gap-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          Shock Parameters
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#374151]">Interest Rate Hike</span>
            <span className="font-mono tabular-nums font-medium text-[#111827]">
              +{rateBps} bps
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={450}
            step={25}
            value={rateBps}
            onChange={(e) => setRateBps(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#374151]">CRE &amp; MBS Crash</span>
            <span className="font-mono tabular-nums font-medium text-[#DC2626]">
              -{assetCrashPct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={35}
            step={5}
            value={assetCrashPct}
            onChange={(e) => setAssetCrashPct(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#374151]">Uninsured Deposit Run</span>
            <span className="font-mono tabular-nums font-medium text-[#D97706]">
              {depositRunPct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={75}
            step={5}
            value={depositRunPct}
            onChange={(e) => setDepositRunPct(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#374151]">Wholesale Repo Freeze</span>
            <span className="font-mono tabular-nums font-medium text-[#111827]">
              {fundingFreezePct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={75}
            step={5}
            value={fundingFreezePct}
            onChange={(e) => setFundingFreezePct(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <button
          disabled={isLoading}
          onClick={() => onRunSimulation(buildCustomShock())}
          className="mt-1 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111827] hover:bg-[#1F2937] disabled:opacity-50 text-[#FFFFFF] font-medium text-xs transition cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Run Stress Simulation
        </button>
      </div>

      {/* Section 3: Direct Node Shock */}
      <div className="p-4 flex flex-col gap-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          Direct Node Shock
        </div>
        {selectedInst ? (
          <div className="rounded-md bg-[#F7F8FA] border border-[#E2E6EC] p-2.5 flex flex-col gap-2">
            <div>
              <div className="text-xs font-semibold text-[#111827] truncate">
                {selectedInst.name}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#6B7280]">
                {selectedInst.id} · {selectedInst.tier} · LR{" "}
                {(selectedInst.leverage_ratio * 100).toFixed(1)}%
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                disabled={isLoading}
                onClick={() => triggerNodeShock("NODE_DEFAULT")}
                className="px-2 py-1.5 rounded border border-[#DC2626]/30 bg-[#DC2626]/8 hover:bg-[#DC2626]/15 text-[#DC2626] font-medium text-[11px] transition cursor-pointer"
              >
                Force Default
              </button>
              <button
                disabled={isLoading}
                onClick={() => triggerNodeShock("DEPOSIT_RUN")}
                className="px-2 py-1.5 rounded border border-[#D97706]/30 bg-[#D97706]/8 hover:bg-[#D97706]/15 text-[#D97706] font-medium text-[11px] transition cursor-pointer"
              >
                50% Deposit Run
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#6B7280]">
            Select any institution node on the graph canvas to inject a direct default or deposit run.
          </p>
        )}
      </div>
    </aside>
  );
}
