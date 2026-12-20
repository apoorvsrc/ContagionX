import { useState } from "react";
import {
  Zap,
  Sparkles,
  Sliders,
  Flame,
  Loader2,
  AlertOctagon,
} from "lucide-react";
import type {
  FinancialNetwork,
  PresetEntry,
  ShockItem,
  ShockSpec,
} from "../types";

interface ShockStudioProps {
  network: FinancialNetwork;
  presets: Record<string, PresetEntry>;
  selectedNodeId: string | null;
  isLoading: boolean;
  onRunSimulation: (spec: ShockSpec) => void;
  onSelectPreset: (preset: PresetEntry) => void;
  onRunPrompt: (prompt: string) => void;
}

export function ShockStudio({
  network,
  presets,
  selectedNodeId,
  isLoading,
  onRunSimulation,
  onSelectPreset,
  onRunPrompt,
}: ShockStudioProps) {
  const [rateBps, setRateBps] = useState<number>(300);
  const [assetCrashPct, setAssetCrashPct] = useState<number>(0);
  const [depositRunPct, setDepositRunPct] = useState<number>(40);
  const [fundingFreezePct, setFundingFreezePct] = useState<number>(0);
  const [nlPrompt, setNlPrompt] = useState<string>(
    "Simulate a 300 bps rate hike + 40% uninsured deposit run on Silicon Coast Bank and regional banks"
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
      name: `Custom Stress (+${rateBps}bps / ${depositRunPct}% Run)`,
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
          description: `Direct click-to-shock on ${selectedInst.id}`,
        },
      ],
      seed: 42,
    });
  };

  return (
    <div className="flex flex-col gap-3.5 rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 shadow-xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-rose-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Shock Studio &amp; Crisis Presets
          </h2>
        </div>
        {selectedInst && (
          <div className="flex items-center gap-1.5">
            <button
              disabled={isLoading}
              onClick={() => triggerNodeShock("NODE_DEFAULT")}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[10px] font-semibold cursor-pointer"
            >
              <AlertOctagon className="w-3 h-3" /> Default {selectedInst.id}
            </button>
            <button
              disabled={isLoading}
              onClick={() => triggerNodeShock("DEPOSIT_RUN")}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[10px] font-semibold cursor-pointer"
            >
              <Flame className="w-3 h-3" /> 50% Run {selectedInst.id}
            </button>
          </div>
        )}
      </div>

      {/* Natural Language Prompt Bar */}
      <div className="flex gap-2">
        <input
          type="text"
          value={nlPrompt}
          onChange={(e) => setNlPrompt(e.target.value)}
          placeholder="Describe a stress scenario in plain English..."
          className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
        />
        <button
          disabled={isLoading || !nlPrompt.trim()}
          onClick={() => onRunPrompt(nlPrompt)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 disabled:opacity-50 text-white font-semibold text-xs whitespace-nowrap cursor-pointer"
        >
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          AI Scenario
        </button>
      </div>

      {/* 3 Calibrated Showcase Presets */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {Object.values(presets).map((preset) => (
          <button
            key={preset.id}
            disabled={isLoading}
            onClick={() => onSelectPreset(preset)}
            className="text-left p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-sky-500/50 transition cursor-pointer"
          >
            <div className="text-xs font-semibold text-slate-100">{preset.label}</div>
            <div className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">
              {preset.shock_spec.description}
            </div>
          </button>
        ))}
      </div>

      {/* Macro Sliders */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>Rate Hike</span>
            <span className="font-mono text-sky-400">+{rateBps} bps</span>
          </div>
          <input
            type="range"
            min={0}
            max={450}
            step={25}
            value={rateBps}
            onChange={(e) => setRateBps(Number(e.target.value))}
            className="w-full accent-sky-400"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>CRE/MBS Crash</span>
            <span className="font-mono text-rose-400">-{assetCrashPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={35}
            step={5}
            value={assetCrashPct}
            onChange={(e) => setAssetCrashPct(Number(e.target.value))}
            className="w-full accent-rose-400"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>Deposit Run</span>
            <span className="font-mono text-amber-400">{depositRunPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={75}
            step={5}
            value={depositRunPct}
            onChange={(e) => setDepositRunPct(Number(e.target.value))}
            className="w-full accent-amber-400"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>Funding Freeze</span>
            <span className="font-mono text-purple-400">{fundingFreezePct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={75}
            step={5}
            value={fundingFreezePct}
            onChange={(e) => setFundingFreezePct(Number(e.target.value))}
            className="w-full accent-purple-400"
          />
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <span className="text-[11px] text-slate-500">
          Tip: Click any institution node on the graph to inspect or inject a direct default/run.
        </span>
        <button
          disabled={isLoading}
          onClick={() => onRunSimulation(buildCustomShock())}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 font-semibold text-xs cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5" />
          Run Custom Simulation
        </button>
      </div>
    </div>
  );
}
