import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api } from "./api";
import { NetworkCanvas } from "./components/NetworkCanvas";
import { ShockStudio } from "./components/ShockStudio";
import { MetricsDeck } from "./components/MetricsDeck";
import { InterventionDeck } from "./components/InterventionDeck";
import { AgentCopilot } from "./components/AgentCopilot";
import type {
  AgentAnalysisResponse,
  CompareResponse,
  HealthResponse,
  InterventionSpec,
  MonteCarloResponse,
  NetworkPayload,
  PresetEntry,
  RunResult,
  ShockSpec,
} from "./types";

type RightTab = "metrics" | "containment" | "brief";

const PRESET_SHORT_LABELS: Record<string, string> = {
  regional_duration_run: "2023 Regional Run",
  core_hub_collapse: "2008 Core Collapse",
  hidden_midtier_domino: "Mid-Tier CCP Domino",
};

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [netPayload, setNetPayload] = useState<NetworkPayload | null>(null);
  const [presets, setPresets] = useState<Record<string, PresetEntry>>({});
  const [activePresetId, setActivePresetId] = useState<string>("regional_duration_run");
  const [simulation, setSimulation] = useState<RunResult | null>(null);
  const [monteCarlo, setMonteCarlo] = useState<MonteCarloResponse | null>(null);
  const [compareReport, setCompareReport] = useState<CompareResponse | null>(null);
  const [selectedPolicyIdx, setSelectedPolicyIdx] = useState<number>(0);
  const [agentAnalysis, setAgentAnalysis] = useState<AgentAnalysisResponse | null>(null);
  const [briefHistory, setBriefHistory] = useState<AgentAnalysisResponse[]>([]);

  const [rightTab, setRightTab] = useState<RightTab>("metrics");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("CCP_1");
  const [currentRound, setCurrentRound] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMcLoading, setIsMcLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setIsLoading(true);
        const [healthData, netData, presetData] = await Promise.all([
          api.health(),
          api.getNetwork(),
          api.getPresets(),
        ]);
        if (!mounted) return;
        setHealth(healthData);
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
              : "Failed to connect to ContagionX API"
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
      setActivePresetId(preset.id);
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
        setRightTab("containment");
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
        setRightTab("containment");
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

  const applyAgentResponse = useCallback(
    (resp: AgentAnalysisResponse, appendHistory: boolean) => {
      setAgentAnalysis(resp);
      setBriefHistory((prev) => (appendHistory ? [...prev, resp] : [resp]));
      if (resp.baseline_run) {
        setSimulation(resp.baseline_run);
        setCurrentRound(resp.baseline_run.rounds.length - 1);
      }
      if (resp.optimization) {
        setCompareReport(resp.optimization);
        const bestIdx = Math.max(
          0,
          resp.optimization.deltas.findIndex(
            (d) => d.policy_name === resp.optimization?.best_policy_name
          )
        );
        setSelectedPolicyIdx(bestIdx);
      }
      setRightTab("brief");
    },
    []
  );

  const handleRunPrompt = useCallback(
    async (prompt: string) => {
      try {
        setIsLoading(true);
        setError(null);
        setIsPlaying(false);
        setActivePresetId("");
        const resp = await api.analyzeAgents({ prompt, budget: 50 });
        applyAgentResponse(resp, false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gemini analysis failed");
      } finally {
        setIsLoading(false);
      }
    },
    [applyAgentResponse]
  );

  const handleAnalyzeCurrentRun = useCallback(async () => {
    if (!simulation) return;
    try {
      setIsLoading(true);
      setError(null);
      const resp = await api.analyzeAgents({ run_id: simulation.run_id, budget: 50 });
      applyAgentResponse(resp, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini analysis failed");
    } finally {
      setIsLoading(false);
    }
  }, [simulation, applyAgentResponse]);

  const handleFollowUp = useCallback(
    async (prompt: string, previousInteractionId: string) => {
      try {
        setIsLoading(true);
        setError(null);
        const resp = await api.analyzeAgents({
          prompt,
          previous_interaction_id: previousInteractionId,
          budget: 50,
        });
        applyAgentResponse(resp, true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Follow-up analysis failed");
      } finally {
        setIsLoading(false);
      }
    },
    [applyAgentResponse]
  );

  const handleExportBrief = useCallback(() => {
    if (!agentAnalysis) return;
    const combined = briefHistory.map((b) => b.briefing_markdown).join("\n\n");
    const blob = new Blob([combined], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ContagionX_Brief_${agentAnalysis.interaction_id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }, [agentAnalysis, briefHistory]);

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
    <div className="h-screen w-screen flex flex-col bg-[#F7F8FA] text-[#111827] overflow-hidden">
      {/* 48px Top Command Bar */}
      <header className="h-12 shrink-0 px-4 border-b border-[#E2E6EC] bg-[#FFFFFF] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-xs bg-[#111827]" />
            <span className="text-sm font-semibold tracking-tight text-[#111827]">
              ContagionX
            </span>
          </div>
          {netPayload && (
            <span className="hidden md:inline-block text-[11px] font-mono tabular-nums text-[#6B7280] border-l border-[#E2E6EC] pl-3">
              ${(netPayload.system_assets / 1000).toFixed(2)}T Assets · $
              {netPayload.system_equity.toFixed(1)}B Equity
            </span>
          )}
          {simulation?.intervention_spec && (
            <span className="hidden xl:inline-block text-[11px] font-medium px-2 py-0.5 rounded bg-[#2563EB]/10 text-[#2563EB]">
              Policy: {simulation.intervention_spec.name}
            </span>
          )}
        </div>

        <div className="flex items-center rounded-md border border-[#E2E6EC] bg-[#F7F8FA] p-0.5">
          {Object.values(presets).map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                disabled={isLoading}
                onClick={() => handleSelectPreset(preset)}
                className={`px-2.5 py-1 rounded text-xs transition cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#FFFFFF] text-[#111827] font-medium shadow-xs"
                    : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                {PRESET_SHORT_LABELS[preset.id] ?? preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#4B5563]">
            <span
              className={`w-2 h-2 rounded-full ${
                health?.status === "ok" ? "bg-[#059669]" : "bg-[#DC2626]"
              }`}
            />
            <span className="hidden sm:inline">
              {health?.status === "ok"
                ? health.gemini_configured
                  ? `Live · ${health.model}`
                  : "API Live"
                : "Offline"}
            </span>
          </div>

          <button
            disabled={!agentAnalysis || isLoading}
            onClick={handleExportBrief}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E6EC] bg-[#FFFFFF] hover:bg-[#F7F8FA] disabled:opacity-40 text-[#111827] text-xs font-medium transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#4B5563]" />
            Export
          </button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-1.5 bg-[#DC2626]/10 border-b border-[#DC2626]/20 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {netPayload ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="w-[300px] shrink-0 h-full overflow-hidden">
            <ShockStudio
              network={netPayload.network}
              selectedNodeId={selectedNodeId}
              isLoading={isLoading}
              onRunSimulation={(spec) => {
                setActivePresetId("");
                void handleRunSimulation(spec);
              }}
              onRunPrompt={handleRunPrompt}
            />
          </div>

          <main className="flex-1 min-w-0 h-full overflow-hidden">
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
          </main>

          <aside className="w-[360px] xl:w-[390px] shrink-0 h-full flex flex-col border-l border-[#E2E6EC] bg-[#FFFFFF] overflow-hidden">
            <div className="grid grid-cols-3 border-b border-[#E2E6EC] bg-[#F7F8FA] shrink-0">
              {(
                [
                  ["metrics", "Metrics"],
                  ["containment", "Containment"],
                  ["brief", "Brief"],
                ] as [RightTab, string][]
              ).map(([tab, label]) => {
                const active = rightTab === tab;
                return (
                  <button
                    key={tab}
                    onClick={() => setRightTab(tab)}
                    className={`py-2.5 text-xs font-medium border-b-2 transition cursor-pointer ${
                      active
                        ? "border-[#111827] text-[#111827] bg-[#FFFFFF]"
                        : "border-transparent text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto">
              {rightTab === "metrics" && (
                <MetricsDeck
                  simulation={simulation}
                  monteCarlo={monteCarlo}
                  isMcLoading={isMcLoading}
                  onRunMonteCarlo={handleRunMonteCarlo}
                />
              )}

              {rightTab === "containment" && (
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

              {rightTab === "brief" && (
                <AgentCopilot
                  analysis={agentAnalysis}
                  history={briefHistory}
                  geminiConfigured={Boolean(health?.gemini_configured)}
                  geminiModel={health?.model ?? "gemini-helium"}
                  isLoading={isLoading}
                  onAnalyzeCurrentRun={handleAnalyzeCurrentRun}
                  onFollowUp={handleFollowUp}
                  onCiteNodeClick={handleCiteNodeClick}
                  onExportBrief={handleExportBrief}
                />
              )}
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-xs font-mono text-[#6B7280]">
          Initializing 28-node Core-Periphery financial network...
        </div>
      )}
    </div>
  );
}
