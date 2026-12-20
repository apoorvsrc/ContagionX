import { Download, Loader2 } from "lucide-react";
import type { AgentAnalysisResponse } from "../types";

interface AgentCopilotProps {
  analysis: AgentAnalysisResponse | null;
  isLoading: boolean;
  onAnalyzeCurrentRun: () => void;
  onCiteNodeClick: (nodeId: string, round: number) => void;
  onExportBrief: () => void;
}

export function AgentCopilot({
  analysis,
  isLoading,
  onAnalyzeCurrentRun,
  onCiteNodeClick,
  onExportBrief,
}: AgentCopilotProps) {
  return (
    <div className="flex flex-col divide-y divide-[#E2E6EC] bg-[#FFFFFF]">
      {/* Header Controls */}
      <div className="p-4 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Risk Attribution &amp; Brief
          </h3>
          {analysis && (
            <div className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
              Run {analysis.baseline_run.run_id} · {analysis.llm_mode}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            disabled={isLoading}
            onClick={onAnalyzeCurrentRun}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#111827] hover:bg-[#1F2937] disabled:opacity-50 text-[#FFFFFF] font-medium text-xs transition cursor-pointer"
          >
            {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Generate Brief
          </button>

          {analysis && (
            <button
              onClick={onExportBrief}
              className="flex items-center gap-1 px-2 py-1.5 rounded-md border border-[#E2E6EC] bg-[#F7F8FA] hover:bg-[#F1F3F6] text-[#111827] text-xs font-medium transition cursor-pointer"
              title="Export Markdown Crisis Briefing"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {analysis ? (
        <>
          {/* Clickable Grounded Citations */}
          <div className="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
              Cited Cascade Nodes (Click to Focus)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {analysis.citations.map((c, idx) => (
                <button
                  key={`${c.node_id}-${c.round}-${idx}`}
                  onClick={() => onCiteNodeClick(c.node_id, c.round)}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#E2E6EC] bg-[#F7F8FA] hover:border-[#2563EB] hover:bg-[#2563EB]/5 text-[11px] transition cursor-pointer"
                  title={c.note}
                >
                  <span className="font-mono tabular-nums font-semibold text-[#111827]">
                    {c.node_id}
                  </span>
                  <span className="text-[#6B7280] font-mono tabular-nums">R{c.round}</span>
                  <span className="font-mono tabular-nums font-medium text-[#DC2626]">
                    ${c.amount.toFixed(1)}B
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 4-Stage Attribution Breakdown */}
          <div className="divide-y divide-[#E2E6EC]">
            {analysis.stages.map((st, idx) => (
              <div key={st.agent} className="p-4 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-[10px] font-semibold text-[#6B7280]">
                      0{idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-[#111827]">{st.agent}</span>
                  </div>
                  <span className="text-[10px] font-mono text-[#6B7280] bg-[#F7F8FA] border border-[#E2E6EC] px-1.5 py-0.5 rounded">
                    {st.tool_used}
                  </span>
                </div>

                <p className="text-xs text-[#374151] leading-relaxed">{st.summary}</p>

                {st.bullets.length > 0 && (
                  <ul className="space-y-1 pl-3 border-l border-[#E2E6EC] text-[11px] text-[#4B5563]">
                    {st.bullets.map((b, bi) => (
                      <li key={bi}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {/* Sensitivity Audit Footer */}
          <div className="p-4 bg-[#F7F8FA]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
              Sensitivity Audit (1.5x Fire-Sale Elasticity)
            </div>
            <p className="text-xs text-[#374151] leading-relaxed">
              Stressed baseline loss:{" "}
              <span className="font-mono tabular-nums font-semibold text-[#DC2626]">
                ${String(analysis.sensitivity_audit.stressed_baseline_loss_B ?? "—")}B
              </span>
              . Top containment strategy prevents{" "}
              <span className="font-mono tabular-nums font-semibold text-[#059669]">
                ${String(analysis.sensitivity_audit.stressed_losses_prevented_B ?? "—")}B
              </span>{" "}
              (ROI{" "}
              <span className="font-mono tabular-nums font-semibold text-[#111827]">
                {String(analysis.sensitivity_audit.stressed_roi ?? "—")}x
              </span>
              ).
            </p>
          </div>
        </>
      ) : (
        <div className="p-8 text-center text-xs text-[#6B7280]">
          Run a scenario query in the left rail or click{" "}
          <strong className="text-[#111827]">Generate Brief</strong> to produce a grounded causal
          attribution report and policy ranking.
        </div>
      )}
    </div>
  );
}
