import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api } from "./api";
import { LogoMark } from "./components/LogoMark";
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

type RightTab = "telemetry" | "containment" | "brief";

const PRESET_LABELS: Record<string, string> = {
  regional_duration_run: "01 / Duration & Run (2023)",
  core_hub_collapse: "02 / Core Hub Freeze (2008)",
  hidden_midtier_domino: "03 / Centrality Trap",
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

  const [rightTab, setRightTab] = useState<RightTab>("telemetry");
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
              : "Unable to connect to ContagionX simulation engine"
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
        setError(err instanceof Error ? err.message : "Attribution request failed");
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
      setError(err instanceof Error ? err.message : "Attribution request failed");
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
        setError(err instanceof Error ? err.message : "Follow-up request failed");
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
      setError(err instanceof Error ? err.message : "Monte Carlo sweep failed");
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

  const statusLabel =
    health?.status === "ok"
      ? health.gemini_configured
        ? `LIVE · ${health.model.toUpperCase()}`
        : "API LIVE"
      : "OFFLINE";

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0D10] text-[#E8EAEF] overflow-hidden">
      {/* 44px Top Masthead */}
      <header className="h-11 shrink-0 px-4 border-b border-[#252A34] bg-[#0B0D10] flex items-center justify-between gap-4">
        {/* Left: Bespoke Logo Mark + Newsreader Wordmark + 1px Vertical Rule + Mono Tag */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <LogoMark size={20} />
            <h1 className="font-display text-[20px] font-semibold tracking-[-0.03em] text-[#E8EAEF] leading-none">
              ContagionX
            </h1>
          </div>
          <span className="h-4 w-px bg-[#252A34]" />
          <span className="hidden lg:inline-block text-[10px] font-mono uppercase tracking-wider text-[#8A919E] whitespace-nowrap">
            24 INSTITUTIONS · 4 ASSET POOLS
          </span>
          {netPayload && (
            <span className="hidden 2xl:inline-block text-[10px] font-mono tabular-nums text-[#8A919E] border-l border-[#252A34] pl-3 whitespace-nowrap">
              ${(netPayload.system_assets / 1000).toFixed(2)}T ASSETS · $
              {netPayload.system_equity.toFixed(1)}B EQUITY
            </span>
          )}
        </div>

        {/* Center: Flat Inline Scenario Switcher (2px bottom #4F86C6 underline) */}
        <nav className="flex items-stretch h-full gap-4" aria-label="Crisis presets">
          {Object.values(presets).map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                disabled={isLoading}
                onClick={() => handleSelectPreset(preset)}
                className={`h-full flex items-center text-[11px] font-mono border-b-2 transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? "border-[#4F86C6] text-[#E8EAEF] font-medium"
                    : "border-transparent text-[#8A919E] hover:text-[#E8EAEF]"
                }`}
              >
                {PRESET_LABELS[preset.id] ?? preset.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Quiet Static Live Status + Sharp 1px Export Brief Button */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8A919E]">
            <span
              className={`w-1.5 h-1.5 inline-block ${
                health?.status === "ok" ? "bg-[#2E9E6E]" : "bg-[#D94B43]"
              }`}
            />
            <span className="hidden sm:inline">{statusLabel}</span>
          </div>

          <button
            disabled={!agentAnalysis || isLoading}
            onClick={handleExportBrief}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#8A919E] disabled:opacity-40 text-[#E8EAEF] text-[11px] font-medium transition-colors duration-150 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            Export Brief
          </button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-1.5 bg-[#291618] border-b border-[#D94B43] text-xs font-mono text-[#D94B43]">
          {error}
        </div>
      )}

      {/* Asymmetric 3-Column Dark Hairline Workstation */}
      {netPayload ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* 280px Left Scenario Control Rail */}
          <div className="w-[280px] shrink-0 h-full overflow-hidden">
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

          {/* Center Multilayer Network Viewport */}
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

          {/* 390px Right Analytical Inspector */}
          <aside className="w-[390px] shrink-0 h-full flex flex-col bg-[#0B0D10] overflow-hidden">
            <div className="h-9 shrink-0 grid grid-cols-3 border-b border-[#252A34] bg-[#0B0D10]">
              {(
                [
                  ["telemetry", "01 Telemetry"],
                  ["containment", "02 Containment"],
                  ["brief", "03 Risk Brief"],
                ] as [RightTab, string][]
              ).map(([tab, label]) => {
                const active = rightTab === tab;
                return (
                  <button
                    key={tab}
                    onClick={() => setRightTab(tab)}
                    className={`h-full text-[11px] font-mono border-b-2 transition-colors duration-150 cursor-pointer ${
                      active
                        ? "border-[#4F86C6] text-[#E8EAEF] font-medium bg-[#181C24]"
                        : "border-transparent text-[#8A919E] hover:text-[#E8EAEF]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto">
              {rightTab === "telemetry" && (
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
        <div className="flex-1 flex items-center justify-center text-xs font-mono text-[#8A919E]">
          Computing clearing equilibrium...
        </div>
      )}
    </div>
  );
}
