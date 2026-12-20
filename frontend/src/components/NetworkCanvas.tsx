import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Layers,
  AlertTriangle,
  Activity,
  Maximize2,
} from "lucide-react";
import type {
  EdgeLayer,
  FinancialNetwork,
  InstitutionStatus,
  NodeSnapshot,
  RunResult,
} from "../types";

interface NetworkCanvasProps {
  network: FinancialNetwork;
  simulation: RunResult | null;
  currentRound: number;
  isPlaying: boolean;
  onRoundChange: (r: number) => void;
  onTogglePlay: () => void;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
}

const STATUS_COLORS: Record<InstitutionStatus, string> = {
  HEALTHY: "#10b981",
  LIQUIDITY_STRESSED: "#f59e0b",
  UNDERCAPITALIZED: "#f97316",
  DEFAULTED: "#ef4444",
};

const LAYER_LABELS: { layer: EdgeLayer; label: string; color: string }[] = [
  { layer: "INTERBANK_CREDIT", label: "Interbank Credit", color: "#38bdf8" },
  { layer: "ASSET_OVERLAP", label: "Fire-Sale Overlap", color: "#f59e0b" },
  { layer: "WHOLESALE_FUNDING", label: "Funding", color: "#a855f7" },
];

export function NetworkCanvas({
  network,
  simulation,
  currentRound,
  isPlaying,
  onRoundChange,
  onTogglePlay,
  selectedNodeId,
  onSelectNode,
}: NetworkCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  const [sizeMode, setSizeMode] = useState<"assets" | "debtrank">("assets");
  const [visibleLayers, setVisibleLayers] = useState<Record<EdgeLayer, boolean>>({
    INTERBANK_CREDIT: true,
    ASSET_OVERLAP: true,
    WHOLESALE_FUNDING: false,
    PAYMENT_FLOW: false,
  });
  const [minWeight, setMinWeight] = useState<number>(6);
  const [activeOnly, setActiveOnly] = useState<boolean>(false);

  const totalRounds = simulation ? simulation.rounds.length - 1 : 0;
  const currentSnap = simulation
    ? simulation.rounds[Math.min(currentRound, simulation.rounds.length - 1)]
    : null;

  const snapNodeMap = useMemo(() => {
    const map = new Map<string, NodeSnapshot>();
    if (currentSnap) {
      for (const nd of currentSnap.nodes) map.set(nd.id, nd);
    }
    return map;
  }, [currentSnap]);

  // Compute deterministic concentric Core-Periphery positions
  const concentricPositions = useMemo(() => {
    const pos: Record<string, { x: number; y: number }> = {};
    const gsibs = network.nodes.filter((n) => n.tier === "GSIB");
    const midRing = network.nodes.filter(
      (n) => n.tier === "CCP_HUB" || n.tier === "NBFI"
    );
    const regionals = network.nodes.filter((n) => n.tier === "REGIONAL");
    const assetIds = Object.keys(network.assets);

    const place = (ids: string[], radius: number, offset: number) => {
      ids.forEach((id, i) => {
        const angle = offset + (2 * Math.PI * i) / Math.max(1, ids.length);
        pos[id] = {
          x: Math.round(radius * Math.cos(angle)),
          y: Math.round(radius * Math.sin(angle)),
        };
      });
    };

    place(gsibs.map((n) => n.id), 105, -Math.PI / 4);
    place(midRing.map((n) => n.id), 210, -Math.PI / 2);
    place(regionals.map((n) => n.id), 315, -Math.PI / 2 + 0.16);
    place(assetIds, 365, Math.PI / 4);

    return pos;
  }, [network]);

  // Initialize Cytoscape instance once when network changes
  useEffect(() => {
    if (!containerRef.current) return;

    const elements: ElementDefinition[] = [];

    for (const nd of network.nodes) {
      const p = concentricPositions[nd.id] ?? { x: 0, y: 0 };
      elements.push({
        group: "nodes",
        data: {
          id: nd.id,
          label: nd.id,
          tier: nd.tier,
          isAsset: false,
          color: STATUS_COLORS.HEALTHY,
          size: 32,
        },
        position: p,
      });
    }

    for (const asset of Object.values(network.assets)) {
      const p = concentricPositions[asset.id] ?? { x: 0, y: 0 };
      elements.push({
        group: "nodes",
        data: {
          id: asset.id,
          label: asset.id.replace(/_/g, " "),
          tier: "ASSET",
          isAsset: true,
          color: "#38bdf8",
          size: 30,
        },
        position: p,
      });
    }

    network.edges.forEach((edge, idx) => {
      if (edge.layer === "PAYMENT_FLOW") return;
      elements.push({
        group: "edges",
        data: {
          id: `e_${idx}_${edge.source}_${edge.target}_${edge.layer}`,
          source: edge.source,
          target: edge.target,
          layer: edge.layer,
          weight: edge.weight,
        },
      });
    });

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      layout: { name: "preset", fit: true, padding: 36 },
      minZoom: 0.45,
      maxZoom: 2.2,
      wheelSensitivity: 0.25,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "data(color)",
            "background-opacity": 0.9,
            width: "data(size)",
            height: "data(size)",
            label: "data(label)",
            color: "#e2e8f0",
            "font-size": "10px",
            "font-weight": 600,
            "text-valign": "bottom",
            "text-margin-y": 5,
            "text-background-color": "#060a13",
            "text-background-opacity": 0.72,
            "text-background-padding": "2px",
            "border-width": 2,
            "border-color": "#0f172a",
            "transition-property": "background-color, width, height, border-color",
            "transition-duration": 220,
          },
        },
        {
          selector: 'node[tier = "ASSET"]',
          style: {
            shape: "diamond",
            "border-color": "#38bdf8",
            "background-opacity": 0.28,
            "font-size": "9px",
            color: "#93c5fd",
          },
        },
        {
          selector: 'node[tier = "CCP_HUB"]',
          style: {
            shape: "hexagon",
            "border-color": "#eab308",
            "border-width": 2.5,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "border-color": "#ffffff",
            "border-width": 4,
            "overlay-color": "#38bdf8",
            "overlay-opacity": 0.24,
            "overlay-padding": 7,
          },
        },
        {
          selector: "edge",
          style: {
            width: 1.1,
            "line-color": "#334155",
            "target-arrow-color": "#334155",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.65,
            "curve-style": "bezier",
            opacity: 0.3,
          },
        },
        {
          selector: 'edge[layer = "INTERBANK_CREDIT"]',
          style: {
            "line-color": "#38bdf8",
            "target-arrow-color": "#38bdf8",
          },
        },
        {
          selector: 'edge[layer = "ASSET_OVERLAP"]',
          style: {
            "line-color": "#f59e0b",
            "target-arrow-color": "#f59e0b",
            "line-style": "dashed",
            "target-arrow-shape": "none",
          },
        },
        {
          selector: 'edge[layer = "WHOLESALE_FUNDING"]',
          style: {
            "line-color": "#a855f7",
            "target-arrow-color": "#a855f7",
            "line-style": "dotted",
          },
        },
        {
          selector: "edge.hidden-edge",
          style: {
            display: "none",
          },
        },
        {
          selector: "edge.active-shock-1",
          style: {
            display: "element",
            "line-color": "#f43f5e",
            "target-arrow-color": "#f43f5e",
            width: 3.4,
            opacity: 0.95,
            "z-index": 30,
          },
        },
        {
          selector: "edge.active-shock-2",
          style: {
            display: "element",
            "line-color": "#f59e0b",
            "target-arrow-color": "#f59e0b",
            width: 2.8,
            opacity: 0.92,
            "z-index": 25,
          },
        },
        {
          selector: "edge.active-shock-3",
          style: {
            display: "element",
            "line-color": "#c084fc",
            "target-arrow-color": "#c084fc",
            width: 2.6,
            opacity: 0.9,
            "z-index": 20,
          },
        },
      ],
    });

    cy.on("tap", "node", (evt) => {
      const id = evt.target.id();
      if (!evt.target.data("isAsset")) {
        onSelectNode(id);
      }
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [network, concentricPositions, onSelectNode]);

  // Synchronize node colors, sizes, selected highlight, and active round shock edges
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.batch(() => {
      // 1. Update institution node colors & sizes
      for (const nd of network.nodes) {
        const el = cy.getElementById(nd.id);
        if (el.empty()) continue;
        const snap = snapNodeMap.get(nd.id);
        const status: InstitutionStatus = snap ? snap.status : nd.status;
        const color = STATUS_COLORS[status];
        const size =
          sizeMode === "assets"
            ? Math.max(20, Math.min(48, 15 + Math.sqrt(nd.total_assets) * 0.95))
            : Math.max(20, Math.min(50, 18 + nd.debtrank_score * 38));

        el.data("color", color);
        el.data("size", size);
        el.toggleClass("selected-node", nd.id === selectedNodeId);
      }

      // 2. Update asset pool diamond colors & labels from live prices
      for (const asset of Object.values(network.assets)) {
        const el = cy.getElementById(asset.id);
        if (el.empty()) continue;
        const price = currentSnap?.asset_prices[asset.id] ?? 1.0;
        const dropPct = Math.round((1 - price) * 100);
        const color = dropPct >= 15 ? "#ef4444" : dropPct >= 5 ? "#f59e0b" : "#38bdf8";
        el.data("color", color);
        el.data(
          "label",
          dropPct > 0
            ? `${asset.id.replace(/_/g, " ")} (-${dropPct}%)`
            : asset.id.replace(/_/g, " ")
        );
      }

      // 3. Base edge visibility (layer toggle + min weight + active-only)
      cy.edges().removeClass("active-shock-1 active-shock-2 active-shock-3 hidden-edge");
      cy.edges().forEach((edge) => {
        const layer = edge.data("layer") as EdgeLayer;
        const weight = edge.data("weight") as number;
        const show =
          !activeOnly && visibleLayers[layer] && weight >= minWeight;
        if (!show) edge.addClass("hidden-edge");
      });

      // 4. Highlight active shock-propagation paths in the current round
      if (currentSnap && currentRound > 0) {
        const activePairs = new Map<string, number>();
        for (const ev of currentSnap.events) {
          if (ev.channel === "INTERVENTION" || ev.amount < 0.2) continue;
          const k1 = `${ev.source}->${ev.target}`;
          const k2 = `${ev.target}->${ev.source}`;
          activePairs.set(k1, Math.min(activePairs.get(k1) ?? 3, ev.order));
          activePairs.set(k2, Math.min(activePairs.get(k2) ?? 3, ev.order));
        }

        cy.edges().forEach((edge) => {
          const s = edge.data("source") as string;
          const t = edge.data("target") as string;
          const ord = activePairs.get(`${s}->${t}`);
          if (ord !== undefined) {
            edge.removeClass("hidden-edge");
            edge.addClass(`active-shock-${Math.min(3, Math.max(1, ord))}`);
          }
        });
      }
    });
  }, [
    network,
    snapNodeMap,
    currentSnap,
    currentRound,
    sizeMode,
    visibleLayers,
    minWeight,
    activeOnly,
    selectedNodeId,
  ]);

  const selectedInst = selectedNodeId
    ? network.nodes.find((n) => n.id === selectedNodeId)
    : null;
  const selectedSnap = selectedNodeId ? snapNodeMap.get(selectedNodeId) : null;

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800/90 bg-[#0b1120] shadow-2xl overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/90 bg-slate-950/70">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            28-Node Core-Periphery Digital Twin
          </span>
          <div className="flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-[11px] ml-1">
            <button
              onClick={() => setSizeMode("assets")}
              className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                sizeMode === "assets"
                  ? "bg-sky-500/20 text-sky-300 font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Size: Assets
            </button>
            <button
              onClick={() => setSizeMode("debtrank")}
              className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                sizeMode === "debtrank"
                  ? "bg-amber-500/20 text-amber-300 font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Size: DebtRank
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {LAYER_LABELS.map(({ layer, label, color }) => (
            <button
              key={layer}
              onClick={() =>
                setVisibleLayers((prev) => ({ ...prev, [layer]: !prev[layer] }))
              }
              className={`px-2 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                visibleLayers[layer] && !activeOnly
                  ? "bg-slate-800 text-slate-100 border-slate-600"
                  : "bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300"
              }`}
            >
              <span
                className="inline-block w-2 h-2 rounded-full mr-1.5"
                style={{ backgroundColor: color }}
              />
              {label}
            </button>
          ))}

          <button
            onClick={() => setActiveOnly((v) => !v)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
              activeOnly
                ? "bg-rose-950/70 text-rose-300 border-rose-700/70"
                : "bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200"
            }`}
          >
            Active Shock Only
          </button>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 ml-1">
            <span>Min ${minWeight}B</span>
            <input
              type="range"
              min={1}
              max={45}
              value={minWeight}
              onChange={(e) => setMinWeight(Number(e.target.value))}
              className="w-16 accent-sky-400"
            />
          </div>

          <button
            onClick={() => cyRef.current?.fit(undefined, 36)}
            className="p-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            title="Fit graph to view"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Cytoscape Canvas */}
      <div className="relative w-full h-[500px] bg-[radial-gradient(circle_at_center,_#101b33_0%,_#060a13_78%)]">
        <div ref={containerRef} className="w-full h-full" />

        {/* Legend Overlay (Top-Left) */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 rounded-xl bg-slate-950/85 border border-slate-800/80 px-3 py-2 text-[11px] backdrop-blur">
          <div className="flex items-center gap-3">
            {(["HEALTHY", "LIQUIDITY_STRESSED", "UNDERCAPITALIZED", "DEFAULTED"] as InstitutionStatus[]).map(
              (st) => (
                <span key={st} className="flex items-center gap-1 text-slate-300">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: STATUS_COLORS[st] }}
                  />
                  {st.replace("_", " ").toLowerCase()}
                </span>
              )
            )}
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-rose-500 inline-block" /> 1st-Order
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-amber-400 inline-block" /> 2nd-Order
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-purple-400 inline-block" /> 3rd+-Order
            </span>
            <span className="text-amber-300">Hex = CCP Hub · Diamond = Asset Pool</span>
          </div>
        </div>

        {/* Selected Node Inspector (Bottom-Right) */}
        {selectedInst && (
          <div className="absolute bottom-3 right-3 w-72 rounded-xl bg-slate-950/92 border border-slate-700/80 p-3 text-xs shadow-2xl backdrop-blur">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-white">{selectedInst.name}</div>
                <div className="text-[11px] text-slate-400">
                  {selectedInst.id} · {selectedInst.tier}
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
                style={{
                  backgroundColor: `${STATUS_COLORS[selectedSnap?.status ?? selectedInst.status]}22`,
                  color: STATUS_COLORS[selectedSnap?.status ?? selectedInst.status],
                }}
              >
                {(selectedSnap?.status ?? selectedInst.status).replace("_", " ")}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2 border-t border-slate-800">
              <div>
                <div className="text-[10px] text-slate-400">Total Assets</div>
                <div className="font-mono font-semibold text-slate-100">
                  ${(selectedSnap?.total_assets ?? selectedInst.total_assets).toFixed(1)}B
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Equity</div>
                <div className="font-mono font-semibold text-slate-100">
                  ${(selectedSnap?.equity ?? selectedInst.equity).toFixed(1)}B
                  {selectedSnap && selectedSnap.equity_loss_pct > 0 && (
                    <span className="text-rose-400 ml-1">
                      (-{selectedSnap.equity_loss_pct.toFixed(1)}%)
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Leverage / LCR</div>
                <div className="font-mono text-slate-200">
                  {((selectedSnap?.leverage_ratio ?? selectedInst.leverage_ratio) * 100).toFixed(1)}% /{" "}
                  {((selectedSnap?.lcr ?? selectedInst.lcr) * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">DebtRank / Centrality</div>
                <div className="font-mono text-amber-300">
                  {(selectedInst.debtrank_score * 100).toFixed(1)}% /{" "}
                  {selectedInst.betweenness_centrality.toFixed(3)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cascade Timeline Scrubber */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-800/90 bg-slate-950/85">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onRoundChange(0)}
            disabled={!simulation}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
            title="Reset to t=0"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onTogglePlay}
            disabled={!simulation || totalRounds === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? "Pause" : "Replay Cascade"}
          </button>
          <button
            onClick={() => onRoundChange(Math.min(totalRounds, currentRound + 1))}
            disabled={!simulation || currentRound >= totalRounds}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
            title="Step forward"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 flex items-center gap-3 min-w-[180px]">
          <span className="text-xs font-mono text-sky-400 whitespace-nowrap">
            Round t = {currentRound} / {totalRounds}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalRounds)}
            value={currentRound}
            disabled={!simulation}
            onChange={(e) => onRoundChange(Number(e.target.value))}
            className="w-full accent-sky-400"
          />
        </div>

        {currentSnap && (
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="flex items-center gap-1 text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5" />
              Loss: ${currentSnap.cumulative_equity_loss.toFixed(1)}B
            </span>
            <span className="flex items-center gap-1 text-amber-400">
              <Activity className="w-3.5 h-3.5" />
              Defaults: {currentSnap.default_count}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
