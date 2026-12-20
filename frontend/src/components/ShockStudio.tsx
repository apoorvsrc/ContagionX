import { useState } from "react";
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
  const [nlPrompt, setNlPrompt] = useState<string>("");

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
      name: `Custom Stress (+${rateBps} bps · ${depositRunPct}% Run)`,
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
          description: `Direct institution shock on ${selectedInst.id}`,
        },
      ],
      seed: 42,
    });
  };

  return (
    <aside className="flex flex-col h-full bg-[#0B0D10] border-r border-[#252A34] overflow-y-auto">
      {/* 01 SCENARIO QUERY */}
      <section className="p-4 border-b border-[#252A34]">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E] mb-2">
          01 Scenario Query
        </div>
        <textarea
          rows={3}
          value={nlPrompt}
          onChange={(e) => setNlPrompt(e.target.value)}
          placeholder="Describe a stress scenario (e.g., +250 bps shock and 35% regional uninsured run)..."
          className="w-full rounded-[2px] bg-[#12151B] border border-[#252A34] px-2.5 py-2 text-xs text-[#E8EAEF] placeholder:text-[#59606E] resize-none transition-colors duration-150"
        />
        <button
          disabled={isLoading || !nlPrompt.trim()}
          onClick={() => onRunPrompt(nlPrompt.trim())}
          className="mt-2.5 w-full py-1.5 px-3 rounded-[2px] bg-[#4F86C6] hover:bg-[#3F73B0] disabled:opacity-40 text-[#0B0D10] font-semibold text-xs transition-colors duration-150 cursor-pointer"
        >
          {isLoading ? "Computing clearing equilibrium..." : "Translate & Analyze"}
        </button>
      </section>

      {/* 02 SHOCK PARAMETERS */}
      <section className="p-4 border-b border-[#252A34] flex flex-col gap-3.5">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
          02 Shock Parameters
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-[#8A919E]">Interest Rate Shift</span>
            <span className="font-mono tabular-nums font-medium text-[#E8EAEF]">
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

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-[#8A919E]">CRE &amp; MBS Repricing</span>
            <span className="font-mono tabular-nums font-medium text-[#D94B43]">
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

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-[#8A919E]">Uninsured Deposit Run</span>
            <span className="font-mono tabular-nums font-medium text-[#D48A29]">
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

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-[#8A919E]">Wholesale Repo Freeze</span>
            <span className="font-mono tabular-nums font-medium text-[#E8EAEF]">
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
          className="mt-1 w-full py-1.5 px-3 rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#4F86C6] disabled:opacity-40 text-[#E8EAEF] font-medium text-xs transition-colors duration-150 cursor-pointer"
        >
          Run Stress Simulation
        </button>
      </section>

      {/* 03 DIRECT NODE SHOCK */}
      <section className="p-4 flex flex-col gap-3">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
          03 Direct Node Shock
        </div>

        {selectedInst ? (
          <div className="flex flex-col gap-2.5">
            <div className="pb-2.5 border-b border-[#252A34]">
              <div className="text-xs font-medium text-[#E8EAEF]">{selectedInst.name}</div>
              <div className="text-[11px] font-mono tabular-nums text-[#8A919E] mt-0.5">
                {selectedInst.id} · {selectedInst.tier} · LR{" "}
                {(selectedInst.leverage_ratio * 100).toFixed(1)}%
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                disabled={isLoading}
                onClick={() => triggerNodeShock("NODE_DEFAULT")}
                className="py-1.5 px-2 rounded-[2px] border border-[#D94B43]/60 bg-[#291618] hover:border-[#D94B43] disabled:opacity-40 text-[#D94B43] font-mono text-[11px] transition-colors duration-150 cursor-pointer"
              >
                Force Default
              </button>
              <button
                disabled={isLoading}
                onClick={() => triggerNodeShock("DEPOSIT_RUN")}
                className="py-1.5 px-2 rounded-[2px] border border-[#D48A29]/60 bg-[#181C24] hover:border-[#D48A29] disabled:opacity-40 text-[#D48A29] font-mono text-[11px] transition-colors duration-150 cursor-pointer"
              >
                50% Deposit Run
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs italic text-[#8A919E] leading-relaxed">
            Select any institution on the network to shock directly
          </p>
        )}
      </section>
    </aside>
  );
}
