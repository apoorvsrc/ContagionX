import { useState } from "react";
import { Download, Send } from "lucide-react";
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

function renderExecutiveMemo(md: string) {
  const lines = md.split("\n");
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-2" />;
    if (trimmed.startsWith("### ")) {
      return (
        <h4
          key={i}
          className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E] pt-3 mt-2 border-t border-[#252A34]"
        >
          {trimmed.slice(4)}
        </h4>
      );
    }
    if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
      return (
        <h3
          key={i}
          className="font-display text-[16px] font-medium text-[#E8EAEF] pt-3 mt-2 border-t border-[#252A34]"
        >
          {trimmed.replace(/^#+\s*/, "")}
        </h3>
      );
    }
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      return (
        <div
          key={i}
          className="flex gap-2 text-xs text-[#E8EAEF] leading-relaxed max-w-[65ch] pl-1"
        >
          <span className="font-mono text-[#8A919E]">—</span>
          <span>{trimmed.slice(2).replace(/\*\*/g, "")}</span>
        </div>
      );
    }
    return (
      <p key={i} className="text-xs text-[#E8EAEF] leading-relaxed max-w-[65ch]">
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
    <div className="flex flex-col bg-[#12151B]">
      {/* Header Band */}
      <section className="p-4 border-b border-[#252A34] bg-[#0B0D10] flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-[16px] font-medium text-[#E8EAEF]">
            Causal Attribution &amp; Policy Brief
          </h3>
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#8A919E] mt-0.5">
            {geminiConfigured ? `Model: ${geminiModel}` : "GEMINI_API_KEY not configured"}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            disabled={isLoading || !geminiConfigured}
            onClick={onAnalyzeCurrentRun}
            className="px-2.5 py-1.5 rounded-[2px] bg-[#4F86C6] hover:bg-[#3F73B0] disabled:opacity-40 text-[#0B0D10] font-semibold text-xs transition-colors duration-150 cursor-pointer"
          >
            {isLoading ? "Computing..." : "Generate Brief"}
          </button>

          {analysis && (
            <button
              onClick={onExportBrief}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#8A919E] text-[#E8EAEF] transition-colors duration-150 cursor-pointer"
              title="Export Markdown Crisis Briefing"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </section>

      {/* Honest Missing-Key Notice (Preserved v5 feature) */}
      {!geminiConfigured && (
        <section className="p-4 border-b border-[#252A34] bg-[#0B0D10] text-xs text-[#8A919E] leading-relaxed max-w-[65ch]">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#D48A29] mb-1">
            Gemini API Key Required for Live Briefs
          </div>
          Set <code className="font-mono text-[#E8EAEF]">GEMINI_API_KEY</code> in{" "}
          <code className="font-mono text-[#E8EAEF]">backend/.env</code> and restart FastAPI to
          enable live Google Gemini tool-calling attribution. Pure quantitative simulations,
          Monte Carlo VaR, and A/B Containment remain 100% operational.
        </section>
      )}

      {analysis ? (
        <>
          {/* Live Gemini Verification Telemetry Strip (Preserved v5 feature) */}
          <div className="px-4 py-2 border-b border-[#252A34] bg-[#0B0D10] font-mono tabular-nums text-[10px] uppercase tracking-wider text-[#8A919E] flex flex-wrap items-center justify-between gap-2">
            <span>
              {analysis.telemetry.model.toUpperCase()} ·{" "}
              {analysis.telemetry.tools_called.length} TOOL CALL
              {analysis.telemetry.tools_called.length === 1 ? "" : "S"} ·{" "}
              {Math.round(analysis.telemetry.latency_ms).toLocaleString()}MS ·{" "}
              {analysis.telemetry.total_tokens.toLocaleString()} TOKENS
            </span>
            <span className="text-[#2E9E6E] font-semibold">LIVE</span>
          </div>

          {/* 01 Live Engine Tool Executions (Hairline rows, no cards) */}
          {analysis.telemetry.tools_called.length > 0 && (
            <section className="p-4 border-b border-[#252A34]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E] mb-2">
                01 Live Engine Tool Executions
              </div>
              <div className="flex flex-col divide-y divide-[#252A34] border-t border-b border-[#252A34]">
                {analysis.telemetry.tools_called.map((tc, idx) => (
                  <div key={`${tc.name}-${idx}`} className="py-1.5 text-[11px]">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-medium text-[#E8EAEF]">{tc.name}</span>
                      <span className="text-[#8A919E]">{tc.duration_ms.toFixed(0)}ms</span>
                    </div>
                    <div className="text-[#8A919E] mt-0.5">{tc.summary}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 02 Clickable Grounded Node Citations */}
          {analysis.citations.length > 0 && (
            <section className="p-4 border-b border-[#252A34]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E] mb-2">
                02 Cited Institutions (Click to Focus)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {analysis.citations.map((c, idx) => (
                  <button
                    key={`${c.node_id}-${c.round}-${idx}`}
                    onClick={() => onCiteNodeClick(c.node_id, c.round)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#4F86C6] font-mono tabular-nums text-[11px] transition-colors duration-150 cursor-pointer"
                    title={`${c.node_name} · ${c.note}`}
                  >
                    <span className="font-semibold text-[#E8EAEF]">{c.node_id}</span>
                    <span className="text-[#8A919E]">R{c.round}</span>
                    <span className="text-[#D94B43]">-${c.amount.toFixed(1)}B ↗</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 03 Multi-Turn Executive Brief Thread */}
          <section className="p-4 border-b border-[#252A34] flex flex-col gap-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E]">
              03 Executive Brief
            </div>
            {history.map((turn, idx) => (
              <article key={`${turn.interaction_id}-${idx}`} className="flex flex-col gap-1">
                {idx > 0 && (
                  <div className="pt-3 mt-2 border-t border-[#252A34]">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#8A919E]">
                      Follow-Up Inquiry
                    </div>
                    <div className="text-xs font-medium text-[#E8EAEF] mt-0.5 max-w-[65ch]">
                      {turn.prompt}
                    </div>
                  </div>
                )}
                <div className="flex flex-col gap-1">
                  {renderExecutiveMemo(turn.narrative_markdown)}
                </div>
              </article>
            ))}
          </section>

          {/* Stateful Follow-Up Investigation (previous_interaction_id) */}
          <section className="p-4 bg-[#0B0D10]">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A919E] mb-2">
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
                className="flex-1 rounded-[2px] bg-[#12151B] border border-[#252A34] px-2.5 py-1.5 text-xs text-[#E8EAEF] placeholder:text-[#59606E]"
              />
              <button
                disabled={isLoading || !followUpText.trim() || !geminiConfigured}
                onClick={handleSendFollowUp}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#4F86C6] hover:bg-[#3F73B0] disabled:opacity-40 text-[#0B0D10] font-semibold text-xs transition-colors duration-150 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
                Ask
              </button>
            </div>
          </section>
        </>
      ) : (
        <div className="p-6 text-xs text-[#8A919E] leading-relaxed max-w-[65ch]">
          Run a scenario query in the left rail or select{" "}
          <span className="font-medium text-[#E8EAEF]">Generate Brief</span> to execute live Google
          Gemini tool-calling attribution against the quantitative engine.
        </div>
      )}
    </div>
  );
}
