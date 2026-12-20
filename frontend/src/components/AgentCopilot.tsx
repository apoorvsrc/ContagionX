import { useState } from "react";
import { Download, Loader2, Send } from "lucide-react";
import type { AgentAnalysisResponse } from "../types";

interface AgentCopilotProps {
  analysis: AgentAnalysisResponse | null;
  history: AgentAnalysisResponse[];
  geminiConfigured: boolean;
  geminiModel: string;
  isLoading: boolean;
  onAnalyzeCurrentRun: () => void;
  onFollowUp: (prompt: string, previousInteractionId: string) => void;
  onCiteNodeClick: (nodeId: string, round: number) => void;
  onExportBrief: () => void;
}

function renderMarkdownBlocks(md: string) {
  const lines = md.split("\n");
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    if (trimmed.startsWith("### ")) {
      return (
        <h4
          key={i}
          className="text-[11px] font-semibold uppercase tracking-wider text-[#111827] mt-2"
        >
          {trimmed.slice(4)}
        </h4>
      );
    }
    if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
      return (
        <h3
          key={i}
          className="text-xs font-semibold text-[#111827] mt-2.5 pb-1 border-b border-[#E2E6EC]"
        >
          {trimmed.replace(/^#+\s*/, "")}
        </h3>
      );
    }
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      return (
        <div key={i} className="flex gap-2 text-xs text-[#374151] leading-relaxed pl-1">
          <span className="text-[#9CA3AF]">•</span>
          <span>{trimmed.slice(2).replace(/\*\*/g, "")}</span>
        </div>
      );
    }
    return (
      <p key={i} className="text-xs text-[#374151] leading-relaxed">
        {trimmed.replace(/\*\*/g, "")}
      </p>
    );
  });
}

export function AgentCopilot({
  analysis,
  history,
  geminiConfigured,
  geminiModel,
  isLoading,
  onAnalyzeCurrentRun,
  onFollowUp,
  onCiteNodeClick,
  onExportBrief,
}: AgentCopilotProps) {
  const [followUpText, setFollowUpText] = useState<string>("");

  const handleSendFollowUp = () => {
    if (!analysis || !followUpText.trim() || isLoading) return;
    onFollowUp(followUpText.trim(), analysis.interaction_id);
    setFollowUpText("");
  };

  return (
    <div className="flex flex-col divide-y divide-[#E2E6EC] bg-[#FFFFFF]">
      {/* Header Controls */}
      <div className="p-4 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Risk Attribution &amp; Brief
          </h3>
          <div className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
            {geminiConfigured ? `Live ${geminiModel}` : "GEMINI_API_KEY not set"}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            disabled={isLoading || !geminiConfigured}
            onClick={onAnalyzeCurrentRun}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#111827] hover:bg-[#1F2937] disabled:opacity-40 text-[#FFFFFF] font-medium text-xs transition cursor-pointer"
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

      {/* Honest 503 / Configuration Notice when GEMINI_API_KEY is absent */}
      {!geminiConfigured && (
        <div className="p-4 bg-[#F7F8FA] text-xs text-[#4B5563] leading-relaxed">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D97706] mb-1">
            Gemini API Key Required for Live Briefs
          </div>
          Set <code className="font-mono text-[#111827]">GEMINI_API_KEY</code> in{" "}
          <code className="font-mono text-[#111827]">backend/.env</code> and restart FastAPI to
          enable live Google Gemini tool-calling attribution. All quantitative simulations,
          Monte Carlo VaR, and A/B Containment endpoints remain 100% operational.
        </div>
      )}

      {analysis ? (
        <>
          {/* Subtle Mono Live Gemini Verification Telemetry Strip */}
          <div className="px-4 py-2 bg-[#F7F8FA] font-mono tabular-nums text-[10px] uppercase tracking-wider text-[#4B5563] flex flex-wrap items-center justify-between gap-2">
            <span>
              {analysis.telemetry.model.toUpperCase()} ·{" "}
              {analysis.telemetry.tools_called.length} TOOL CALL
              {analysis.telemetry.tools_called.length === 1 ? "" : "S"} ·{" "}
              {Math.round(analysis.telemetry.latency_ms).toLocaleString()}MS ·{" "}
              {analysis.telemetry.total_tokens.toLocaleString()} TOKENS
            </span>
            <span className="text-[#059669] font-semibold">LIVE</span>
          </div>

          {/* Executed Python Engine Tool Calls */}
          {analysis.telemetry.tools_called.length > 0 && (
            <div className="p-4 flex flex-col gap-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
                Live Engine Tool Executions
              </div>
              {analysis.telemetry.tools_called.map((tc, idx) => (
                <div
                  key={`${tc.name}-${idx}`}
                  className="rounded border border-[#E2E6EC] bg-[#F7F8FA] px-2.5 py-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="font-semibold text-[#111827]">{tc.name}</span>
                    <span className="text-[#6B7280]">{tc.duration_ms.toFixed(0)}ms</span>
                  </div>
                  <div className="text-[#4B5563] mt-0.5">{tc.summary}</div>
                </div>
              ))}
            </div>
          )}

          {/* Clickable Grounded Citations */}
          {analysis.citations.length > 0 && (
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
          )}

          {/* Multi-Turn Grounded Brief Thread */}
          <div className="p-4 flex flex-col gap-4">
            {history.map((turn, idx) => (
              <div key={`${turn.interaction_id}-${idx}`} className="flex flex-col gap-1.5">
                {idx > 0 && (
                  <div className="pt-3 border-t border-[#E2E6EC]">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                      Follow-Up Query
                    </div>
                    <div className="text-xs font-medium text-[#111827] mt-0.5">{turn.prompt}</div>
                  </div>
                )}
                <div className="flex flex-col gap-1">
                  {renderMarkdownBlocks(turn.narrative_markdown)}
                </div>
              </div>
            ))}
          </div>

          {/* Stateful Multi-Turn Follow-Up Bar (previous_interaction_id) */}
          <div className="p-4 bg-[#F7F8FA]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
              Stateful Follow-Up Investigation
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSendFollowUp();
                }}
                placeholder="e.g., Cut bailout budget in half and intervene at round 2..."
                className="flex-1 rounded-md bg-[#FFFFFF] border border-[#E2E6EC] px-2.5 py-1.5 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#2563EB]"
              />
              <button
                disabled={isLoading || !followUpText.trim() || !geminiConfigured}
                onClick={handleSendFollowUp}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-[#FFFFFF] text-xs font-medium cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Ask
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="p-8 text-center text-xs text-[#6B7280]">
          Run a scenario query in the left rail or click{" "}
          <strong className="text-[#111827]">Generate Brief</strong> to invoke live Google Gemini
          tool-calling attribution against the quantitative engine.
        </div>
      )}
    </div>
  );
}
