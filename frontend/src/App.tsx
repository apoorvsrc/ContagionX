import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Bot,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { api } from "./api";
import { NetworkCanvas } from "./components/NetworkCanvas";
import { ShockStudio } from "./components/ShockStudio";
import { MetricsDeck } from "./components/MetricsDeck";
import { InterventionDeck } from "./components/InterventionDeck";
import { AgentCopilot } from "./components/AgentCopilot";
import type {
  AgentAnalysisResponse,
  CompareResponse,
  InterventionSpec,
  MonteCarloResponse,
  NetworkPayload,
  PresetEntry,
  RunResult,
  ShockSpec,
} from "./types";

type RightTab = "metrics" | "interventions" | "copilot";

export default function App() {
  const [netPayload, setNetPayload] = useState<NetworkPayload | null>(null);
  const [presets, setPresets] = useState<Record<string, PresetEntry>>({});
  const [simulation, setSimulation] = useState<RunResult | null>(null);
  const [monteCarlo, setMonteCarlo] = useState<MonteCarloResponse | null>(null);
  const [compareReport, setCompareReport] = useState<CompareResponse | null>(null);
  const [selectedPolicyIdx, setSelectedPolicyIdx] = useState<number>(0);
  const [agentAnalysis, setAgentAnalysis] = useState<AgentAnalysisResponse | null>(null);

  const [rightTab, setRightTab] = useState<RightTab>("metrics");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("CCP_1");
  const [currentRound, setCurrentRound] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMcLoading, setIsMcLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Initial load: fetch 28-node network, 3 presets, and run Preset 1 baseline
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setIsLoading(true);
        const [netData, presetData] = await Promise.all([
          api.getNetwork(),
          api.getPresets(),
        ]);
        if (!mounted) return;
        setNetPayload(netData);
        setPresets(presetData);
        const firstPreset = presetData["regional_duration_run"];
        if (firstPreset) {
          const sim = await api.simulate(firstPreset.shock_spec);
          if (!mounted) return;
          setSimulation(sim);
          setCurrentRound(sim.rounds.length - 1);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to connect to FastAPI backend on :8000"
          );
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Playback animation timer for Cascade Timeline Scrubber
  useEffect(() => {
    if (!isPlaying || !simulation) return;
    const maxR = simulation.rounds.length - 1;
    const timer = window.setInterval(() => {
      setCurrentRound((prev) => {
        if (prev >= maxR) {
          setIsPlaying(false);
          return maxR;
        }
        return prev + 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [isPlaying, simulation]);

  const handleRunSimulation = useCallback(async (spec: ShockSpec) => {
    try {
      setIsLoading(true);
      setError(null);
      setIsPlaying(false);
      const res = await api.simulate(spec);
      setSimulation(res);
      setCompareReport(null);
      setCurrentRound(0);
      setIsPlaying(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSelectPreset = useCallback(
    (preset: PresetEntry) => {
      void handleRunSimulation(preset.shock_spec);
    },
    [handleRunSimulation]
  );

  const handleAutoOptimize = useCallback(
    async (budget: number) => {
      if (!simulation) return;
      try {
        setIsLoading(true);
        setError(null);
        const report = await api.optimize(simulation.shock_spec, budget);
        setCompareReport(report);
        const bestIdx = Math.max(
          0,
          report.deltas.findIndex((d) => d.policy_name === report.best_policy_name)
        );
        setSelectedPolicyIdx(bestIdx);
        setRightTab("interventions");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Optimization failed");
      } finally {
        setIsLoading(false);
      }
    },
    [simulation]
  );

  const handleRunCustomPolicy = useCallback(
    async (policy: InterventionSpec) => {
      if (!simulation) return;
      try {
        setIsLoading(true);
        setError(null);
        const report = await api.compare(simulation.shock_spec, [policy]);
        setCompareReport(report);
        setSelectedPolicyIdx(0);
        setRightTab("interventions");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Policy comparison failed");
      } finally {
        setIsLoading(false);
      }
    },
    [simulation]
  );

  const handlePreviewPolicyOnGraph = useCallback((policyRun: RunResult) => {
    setIsPlaying(false);
    setSimulation(policyRun);
    setCurrentRound(policyRun.rounds.length - 1);
  }, []);

  const handleRunPrompt = useCallback(async (prompt: string) => {
    try {
      setIsLoading(true);
      setError(null);
      setIsPlaying(false);
      const resp = await api.analyzeAgents({ prompt, budget: 50 });
      setAgentAnalysis(resp);
      setSimulation(resp.baseline_run);
      setCompareReport(resp.optimization);
      const bestIdx = Math.max(
        0,
        resp.optimization.deltas.findIndex(
          (d) => d.policy_name === resp.optimization.best_policy_name
        )
      );
      setSelectedPolicyIdx(bestIdx);
      setCurrentRound(resp.baseline_run.rounds.length - 1);
      setRightTab("copilot");
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI Copilot analysis failed");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleAnalyzeCurrentRun = useCallback(async () => {
    if (!simulation) return;
    try {
      setIsLoading(true);
      setError(null);
      const resp = await api.analyzeAgents({ run_id: simulation.run_id, budget: 50 });
      setAgentAnalysis(resp);
      setCompareReport(resp.optimization);
      const bestIdx = Math.max(
        0,
        resp.optimization.deltas.findIndex(
          (d) => d.policy_name === resp.optimization.best_policy_name
        )
      );
      setSelectedPolicyIdx(bestIdx);
      setRightTab("copilot");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent analysis failed");
    } finally {
      setIsLoading(false);
    }
  }, [simulation]);

  const handleCiteNodeClick = useCallback((nodeId: string, round: number) => {
    setIsPlaying(false);
    setSelectedNodeId(nodeId);
    setCurrentRound(round);
  }, []);

  const handleRunMonteCarlo = useCallback(async () => {
    try {
      setIsMcLoading(true);
      setError(null);
      const mc = await api.monteCarlo(simulation?.shock_spec ?? null, 200, 42);
      setMonteCarlo(mc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Monte Carlo failed");
    } finally {
      setIsMcLoading(false);
    }
  }, [simulation]);

  const handleTogglePlay = useCallback(() => {
    if (!simulation) return;
    setIsPlaying((prev) => {
      if (!prev && currentRound >= simulation.rounds.length - 1) {
        setCurrentRound(0);
      }
      return !prev;
    });
  }, [simulation, currentRound]);

  return (
    <div className="min-h-screen bg-[#060a13] text-slate-100 flex flex-col">
      {/* Top Command Center Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#060a13]/92 backdrop-blur px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-rose-500 flex items-center justify-center shadow-lg shadow-sky-500/20">
            <ShieldAlert className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
              ContagionX
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                Digital Twin v1.0
              </span>
              {simulation?.intervention_spec && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Policy Active: {simulation.intervention_spec.name}
                </span>
              )}
            </h1>
            <p className="text-[11px] text-slate-400">
              AI-Powered Systemic Financial Risk Simulator &amp; Crisis Containment Command Center
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {netPayload && (
            <div className="hidden sm:flex items-center gap-3 font-mono text-[11px] text-slate-300 bg-slate-900/80 border border-slate-800 px-3 py-1.5 rounded-lg">
              <span>Ecosystem: ${(netPayload.system_assets / 1000).toFixed(2)}T</span>
              <span className="text-slate-600">|</span>
              <span>Equity: ${netPayload.system_equity.toFixed(1)}B</span>
            </div>
          )}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              netPayload
                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                : "bg-rose-500/10 text-rose-300 border-rose-500/30"
            }`}
          >
            {netPayload ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {netPayload ? "FastAPI Live (:8000)" : "Connecting..."}
          </div>
        </div>
      </header>

      {error && (
        <div className="mx-5 mt-3 px-4 py-2 rounded-xl bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Split-Pane Command Center */}
      <main className="flex-1 p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 max-w-[1920px] w-full mx-auto">
        {netPayload ? (
          <>
            {/* Left Column: Cytoscape Digital Twin + Shock Studio */}
            <div className="xl:col-span-7 flex flex-col gap-5">
              <NetworkCanvas
                network={netPayload.network}
                simulation={simulation}
                currentRound={currentRound}
                isPlaying={isPlaying}
                onRoundChange={setCurrentRound}
                onTogglePlay={handleTogglePlay}
                selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId}
              />
              <ShockStudio
                network={netPayload.network}
                presets={presets}
                selectedNodeId={selectedNodeId}
                isLoading={isLoading}
                onRunSimulation={handleRunSimulation}
                onSelectPreset={handleSelectPreset}
                onRunPrompt={handleRunPrompt}
              />
            </div>

            {/* Right Column: Tabbed Command Decks */}
            <div className="xl:col-span-5 flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-950/90 border border-slate-800 p-1">
                <button
                  onClick={() => setRightTab("metrics")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    rightTab === "metrics"
                      ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Metrics &amp; VaR
                </button>
                <button
                  onClick={() => setRightTab("interventions")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    rightTab === "interventions"
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  A/B Containment
                </button>
                <button
                  onClick={() => setRightTab("copilot")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    rightTab === "copilot"
                      ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  4-Agent Copilot
                </button>
              </div>

              {rightTab === "metrics" && (
                <MetricsDeck
                  simulation={simulation}
                  monteCarlo={monteCarlo}
                  isMcLoading={isMcLoading}
                  onRunMonteCarlo={handleRunMonteCarlo}
                />
              )}

              {rightTab === "interventions" && (
                <InterventionDeck
                  compareReport={compareReport}
                  selectedPolicyIdx={selectedPolicyIdx}
                  onSelectPolicyIdx={setSelectedPolicyIdx}
                  selectedNodeId={selectedNodeId}
                  isLoading={isLoading}
                  onAutoOptimize={handleAutoOptimize}
                  onRunCustomPolicy={handleRunCustomPolicy}
                  onPreviewPolicyOnGraph={handlePreviewPolicyOnGraph}
                />
              )}

              {rightTab === "copilot" && (
                <AgentCopilot
                  analysis={agentAnalysis}
                  isLoading={isLoading}
                  onAnalyzeCurrentRun={handleAnalyzeCurrentRun}
                  onCiteNodeClick={handleCiteNodeClick}
                />
              )}
            </div>
          </>
        ) : (
          <div className="xl:col-span-12 flex items-center justify-center py-24 text-sm text-slate-400">
            Loading 28-Node Core-Periphery Financial Digital Twin...
          </div>
        )}
      </main>
    </div>
  );
}
