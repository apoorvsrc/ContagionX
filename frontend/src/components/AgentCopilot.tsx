import {
  Bot,
  Download,
  Loader2,
  MapPin,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import type { AgentAnalysisResponse } from "../types";

interface AgentCopilotProps {
  analysis: AgentAnalysisResponse | null;
  isLoading: boolean;
  onAnalyzeCurrentRun: () => void;
  onCiteNodeClick: (nodeId: string, round: number) => void;
}

export function AgentCopilot({
  analysis,
  isLoading,
  onAnalyzeCurrentRun,
  onCiteNodeClick,
}: AgentCopilotProps) {
  const handleExportMarkdown = () => {
    if (!analysis) return;
    const blob = new Blob([analysis.briefing_markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ContagionX_Briefing_${analysis.baseline_run.run_id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-sky-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            4-Agent Explainable AI Copilot
          </h3>
          {analysis && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              {analysis.llm_mode}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={isLoading}
            onClick={onAnalyzeCurrentRun}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-semibold text-xs cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Analyze Current Run
          </button>

          {analysis && (
            <button
              onClick={handleExportMarkdown}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Briefing (.md)
            </button>
          )}
        </div>
      </div>

      {analysis ? (
        <>
          {/* Clickable Grounded Node Citations */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-2">
              <MapPin className="w-3.5 h-3.5 text-rose-400" />
              Grounded Cascade Citations (Click to Pulse on Graph)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {analysis.citations.map((c, idx) => (
                <button
                  key={`${c.node_id}-${c.round}-${idx}`}
                  onClick={() => onCiteNodeClick(c.node_id, c.round)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-sky-950/60 border border-slate-800 hover:border-sky-500/60 text-[11px] transition cursor-pointer"
                  title={c.note}
                >
                  <span className="font-mono font-bold text-sky-400">{c.node_id}</span>
                  <span className="text-slate-300">{c.node_name}</span>
                  <span className="text-[10px] font-mono text-amber-400">R{c.round}</span>
                  <span className="text-[10px] font-mono text-rose-400">
                    ${c.amount.toFixed(1)}B
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 4-Agent Stepped Reasoning Trace */}
          <div className="flex flex-col gap-3">
            {analysis.stages.map((st, idx) => (
              <div
                key={st.agent}
                className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300 font-mono text-[11px] font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-white">{st.agent}</span>
                  </div>
                  <span className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-emerald-300 border border-slate-800">
                    <CheckCircle2 className="w-3 h-3" /> {st.tool_used}
                  </span>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">{st.summary}</p>

                {st.bullets.length > 0 && (
                  <ul className="space-y-1 pl-3 border-l-2 border-slate-800 text-[11px] text-slate-400">
                    {st.bullets.map((b, bi) => (
                      <li key={bi}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {/* Risk Auditor Caveat Banner */}
          <div className="rounded-xl border border-amber-700/50 bg-amber-950/25 p-3 text-[11px] text-amber-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Risk Auditor Sensitivity (1.5x Fire-Sale Elasticity): </span>
              Stressed baseline loss{" "}
              <span className="font-mono font-bold">
                ${String(analysis.sensitivity_audit.stressed_baseline_loss_B ?? "—")}B
              </span>
              ; top containment strategy still prevents{" "}
              <span className="font-mono font-bold text-emerald-300">
                ${String(analysis.sensitivity_audit.stressed_losses_prevented_B ?? "—")}B
              </span>{" "}
              (ROI{" "}
              <span className="font-mono font-bold">
                {String(analysis.sensitivity_audit.stressed_roi ?? "—")}x
              </span>
              ).
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-8 text-center text-xs text-slate-400">
          Run a natural-language prompt in Shock Studio or click{" "}
          <span className="text-sky-400 font-semibold">&quot;Analyze Current Run&quot;</span> to
          invoke the 4-Agent pipeline (Scenario Translator → Contagion Analyst → Crisis Strategist →
          Risk Auditor) with clickable graph citations.
        </div>
      )}
    </div>
  );
}
