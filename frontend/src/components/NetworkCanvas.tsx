import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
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
  HEALTHY: "#059669",
  LIQUIDITY_STRESSED: "#D97706",
  UNDERCAPITALIZED: "#EA580C",
  DEFAULTED: "#DC2626",
};

const LAYER_CONTROLS: { layer: EdgeLayer; label: string; dot: string }[] = [
  { layer: "INTERBANK_CREDIT", label: "Interbank Credit", dot: "#64748B" },
  { layer: "ASSET_OVERLAP", label: "Asset Overlap", dot: "#D97706" },
  { layer: "WHOLESALE_FUNDING", label: "Wholesale Funding", dot: "#2563EB" },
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

  // Concentric Core-Periphery coordinates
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

    place(gsibs.map((n) => n.id), 108, -Math.PI / 4);
    place(midRing.map((n) => n.id), 216, -Math.PI / 2);
    place(regionals.map((n) => n.id), 322, -Math.PI / 2 + 0.16);
    place(assetIds, 376, Math.PI / 4);

    return pos;
  }, [network]);

  useEffect(() => {
    if (!containerRef.current) return;

    const elements: ElementDefinition[] = [
      // Subtle concentric dashed guide rings (locked, non-interactive, pan/zoom synced)
      {
        group: "nodes",
        data: { id: "__ring_core", label: "CORE", ringSize: 216 },
        position: { x: 0, y: 0 },
        classes: "tier-ring",
        locked: true,
        selectable: false,
        grabbable: false,
      },
      {
        group: "nodes",
        data: { id: "__ring_mid", label: "MID-TIER", ringSize: 432 },
        position: { x: 0, y: 0 },
        classes: "tier-ring",
        locked: true,
        selectable: false,
        grabbable: false,
      },
      {
        group: "nodes",
        data: { id: "__ring_periph", label: "PERIPHERY", ringSize: 644 },
        position: { x: 0, y: 0 },
        classes: "tier-ring",
        locked: true,
        selectable: false,
        grabbable: false,
      },
    ];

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
          size: 30,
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
          color: "#64748B",
          size: 26,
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
      layout: { name: "preset", fit: true, padding: 34 },
      minZoom: 0.45,
      maxZoom: 2.2,
      wheelSensitivity: 0.22,
      style: [
        {
          selector: "node.tier-ring",
          style: {
            width: "data(ringSize)",
            height: "data(ringSize)",
            "background-opacity": 0,
            "border-width": 1,
            "border-style": "dashed",
            "border-color": "#D1D5DB",
            label: "data(label)",
            "text-valign": "top",
            "text-halign": "center",
            "text-margin-y": 14,
            "font-family": "Inter, sans-serif",
            "font-size": "9px",
            "font-weight": 600,
            color: "#9CA3AF",
            events: "no",
            "z-index": 0,
          },
        },
        {
          selector: "node[!ringSize]",
          style: {
            "background-color": "data(color)",
            "background-opacity": 0.92,
            width: "data(size)",
            height: "data(size)",
            label: "data(label)",
            color: "#111827",
            "font-family": '"JetBrains Mono", monospace',
            "font-size": "9.5px",
            "font-weight": 600,
            "text-valign": "bottom",
            "text-margin-y": 5,
            "text-background-color": "#FFFFFF",
            "text-background-opacity": 0.88,
            "text-background-padding": "2px",
            "border-width": 1.5,
            "border-color": "#FFFFFF",
            "z-index": 10,
            "transition-property": "background-color, width, height, border-color",
            "transition-duration": 180,
          },
        },
        {
          selector: 'node[tier = "ASSET"]',
          style: {
            shape: "diamond",
            "background-color": "#F1F3F6",
            "background-opacity": 1,
            "border-color": "data(color)",
            "border-width": 1.5,
            "font-size": "8.5px",
            color: "#374151",
          },
        },
        {
          selector: 'node[tier = "CCP_HUB"]',
          style: {
            shape: "hexagon",
            "border-color": "#111827",
            "border-width": 1.8,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "border-color": "#111827",
            "border-width": 3,
            "overlay-opacity": 0,
            "z-index": 40,
          },
        },
        {
          selector: "edge",
          style: {
            width: 1,
            "line-color": "#CBD5E1",
            "target-arrow-color": "#CBD5E1",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.55,
            "curve-style": "bezier",
            opacity: 0.65,
            "z-index": 2,
          },
        },
        {
          selector: 'edge[layer = "INTERBANK_CREDIT"]',
          style: {
            "line-color": "#94A3B8",
            "target-arrow-color": "#94A3B8",
            opacity: 0.45,
          },
        },
        {
          selector: 'edge[layer = "ASSET_OVERLAP"]',
          style: {
            "line-color": "#D97706",
            "target-arrow-color": "#D97706",
            "line-style": "dashed",
            "target-arrow-shape": "none",
            opacity: 0.3,
          },
        },
        {
          selector: 'edge[layer = "WHOLESALE_FUNDING"]',
          style: {
            "line-color": "#2563EB",
            "target-arrow-color": "#2563EB",
            "line-style": "dotted",
            opacity: 0.4,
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
            "line-color": "#DC2626",
            "target-arrow-color": "#DC2626",
            width: 2,
            opacity: 0.92,
            "z-index": 30,
          },
        },
        {
          selector: "edge.active-shock-2",
          style: {
            display: "element",
            "line-color": "#D97706",
            "target-arrow-color": "#D97706",
            width: 1.75,
            opacity: 0.88,
            "z-index": 25,
          },
        },
        {
          selector: "edge.active-shock-3",
          style: {
            display: "element",
            "line-color": "#2563EB",
            "target-arrow-color": "#2563EB",
            width: 1.5,
            opacity: 0.85,
            "z-index": 20,
          },
        },
      ],
    });

    cy.on("tap", "node", (evt) => {
      const id = evt.target.id();
      if (!evt.target.data("isAsset") && !evt.target.hasClass("tier-ring")) {
        onSelectNode(id);
      }
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [network, concentricPositions, onSelectNode]);

  // Sync node colors, sizes, selection, and active shock paths
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.batch(() => {
      for (const nd of network.nodes) {
        const el = cy.getElementById(nd.id);
        if (el.empty()) continue;
        const snap = snapNodeMap.get(nd.id);
        const status: InstitutionStatus = snap ? snap.status : nd.status;
        const color = STATUS_COLORS[status];
        const size =
          sizeMode === "assets"
            ? Math.max(18, Math.min(44, 14 + Math.sqrt(nd.total_assets) * 0.85))
            : Math.max(18, Math.min(46, 16 + nd.debtrank_score * 36));

        el.data("color", color);
        el.data("size", size);
        el.toggleClass("selected-node", nd.id === selectedNodeId);
      }

      for (const asset of Object.values(network.assets)) {
        const el = cy.getElementById(asset.id);
        if (el.empty()) continue;
        const price = currentSnap?.asset_prices[asset.id] ?? 1.0;
        const dropPct = Math.round((1 - price) * 100);
        const color = dropPct >= 15 ? "#DC2626" : dropPct >= 5 ? "#D97706" : "#64748B";
        el.data("color", color);
        el.data(
          "label",
          dropPct > 0
            ? `${asset.id.replace(/_/g, " ")} (-${dropPct}%)`
            : asset.id.replace(/_/g, " ")
        );
      }

      cy.edges().removeClass("active-shock-1 active-shock-2 active-shock-3 hidden-edge");
      cy.edges().forEach((edge) => {
        const layer = edge.data("layer") as EdgeLayer;
        const weight = edge.data("weight") as number;
        const show = !activeOnly && visibleLayers[layer] && weight >= minWeight;
        if (!show) edge.addClass("hidden-edge");
      });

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
    <div className="flex flex-col h-full bg-[#FFFFFF] overflow-hidden">
      {/* Compact Top Graph Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[#E2E6EC] bg-[#FFFFFF]">
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Network Topology
          </span>
          <div className="inline-flex rounded-md border border-[#E2E6EC] bg-[#F7F8FA] p-0.5 text-[11px]">
            <button
              onClick={() => setSizeMode("assets")}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                sizeMode === "assets"
                  ? "bg-[#FFFFFF] text-[#111827] font-medium shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Assets
            </button>
            <button
              onClick={() => setSizeMode("debtrank")}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                sizeMode === "debtrank"
                  ? "bg-[#FFFFFF] text-[#111827] font-medium shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              DebtRank
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {LAYER_CONTROLS.map(({ layer, label, dot }) => {
            const on = visibleLayers[layer] && !activeOnly;
            return (
              <button
                key={layer}
                onClick={() =>
                  setVisibleLayers((prev) => ({ ...prev, [layer]: !prev[layer] }))
                }
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                  on
                    ? "bg-[#FFFFFF] text-[#111827] border-[#CBD5E1]"
                    : "bg-[#F7F8FA] text-[#6B7280] border-[#E2E6EC] hover:text-[#111827]"
                }`}
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full mr-1.5"
                  style={{ backgroundColor: dot }}
                />
                {label}
              </button>
            );
          })}

          <button
            onClick={() => setActiveOnly((v) => !v)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
              activeOnly
                ? "bg-[#DC2626]/10 text-[#DC2626] border-[#DC2626]/30"
                : "bg-[#F7F8FA] text-[#6B7280] border-[#E2E6EC] hover:text-[#111827]"
            }`}
          >
            Active Cascade
          </button>

          <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280] pl-1">
            <span className="tabular-nums">≥${minWeight}B</span>
            <input
              type="range"
              min={1}
              max={45}
              value={minWeight}
              onChange={(e) => setMinWeight(Number(e.target.value))}
              className="w-14"
            />
          </div>

          <button
            onClick={() => cyRef.current?.fit(undefined, 34)}
            className="p-1 rounded-md border border-[#E2E6EC] bg-[#FFFFFF] hover:bg-[#F7F8FA] text-[#6B7280] hover:text-[#111827] cursor-pointer"
            title="Fit graph"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Cytoscape Canvas Surface */}
      <div className="relative flex-1 min-h-[480px] bg-[#FAFBFD]">
        <div ref={containerRef} className="w-full h-full" />

        {/* Minimal Legend (Top-Left) */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 rounded-lg bg-[#FFFFFF]/95 border border-[#E2E6EC] px-2.5 py-2 text-[11px]">
          <div className="flex items-center gap-3 text-[#4B5563]">
            {(
              [
                ["HEALTHY", "Healthy"],
                ["LIQUIDITY_STRESSED", "Stress"],
                ["UNDERCAPITALIZED", "Undercap"],
                ["DEFAULTED", "Default"],
              ] as [InstitutionStatus, string][]
            ).map(([st, lbl]) => (
              <span key={st} className="flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: STATUS_COLORS[st] }}
                />
                {lbl}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[10px] text-[#6B7280]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#DC2626] inline-block" /> 1st Order
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#D97706] inline-block" /> 2nd Order
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#2563EB] inline-block" /> 3rd+ Order
            </span>
            <span>Hex: CCP · Diamond: Asset</span>
          </div>
        </div>

        {/* Selected Node Inspector (Bottom-Right) */}
        {selectedInst && (
          <div className="absolute bottom-3 right-3 w-72 rounded-lg bg-[#FFFFFF] border border-[#E2E6EC] p-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-[#111827] truncate">
                  {selectedInst.name}
                </div>
                <div className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                  {selectedInst.id} · {selectedInst.tier}
                </div>
              </div>
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide shrink-0"
                style={{
                  backgroundColor: `${STATUS_COLORS[selectedSnap?.status ?? selectedInst.status]}14`,
                  color: STATUS_COLORS[selectedSnap?.status ?? selectedInst.status],
                }}
              >
                {(selectedSnap?.status ?? selectedInst.status).replace("_", " ")}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-2.5 pt-2.5 border-t border-[#E2E6EC]">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">Assets</div>
                <div className="font-mono tabular-nums font-medium text-[#111827]">
                  ${(selectedSnap?.total_assets ?? selectedInst.total_assets).toFixed(1)}B
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">Equity</div>
                <div className="font-mono tabular-nums font-medium text-[#111827]">
                  ${(selectedSnap?.equity ?? selectedInst.equity).toFixed(1)}B
                  {selectedSnap && selectedSnap.equity_loss_pct > 0 && (
                    <span className="text-[#DC2626] ml-1">
                      -{selectedSnap.equity_loss_pct.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">Lev / LCR</div>
                <div className="font-mono tabular-nums text-[#374151]">
                  {((selectedSnap?.leverage_ratio ?? selectedInst.leverage_ratio) * 100).toFixed(1)}% ·{" "}
                  {((selectedSnap?.lcr ?? selectedInst.lcr) * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#6B7280]">
                  DebtRank · Betw
                </div>
                <div className="font-mono tabular-nums text-[#374151]">
                  {(selectedInst.debtrank_score * 100).toFixed(1)}% ·{" "}
                  {selectedInst.betweenness_centrality.toFixed(3)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Cascade Timeline Scrubber */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-t border-[#E2E6EC] bg-[#FFFFFF]">
        <div className="flex items-center gap-1">
          <button
            onClick={() => onRoundChange(0)}
            disabled={!simulation}
            className="p-1.5 rounded-md border border-[#E2E6EC] bg-[#FFFFFF] hover:bg-[#F7F8FA] disabled:opacity-40 text-[#374151] cursor-pointer"
            title="Reset to t=0"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onTogglePlay}
            disabled={!simulation || totalRounds === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#111827] hover:bg-[#1F2937] disabled:opacity-40 text-[#FFFFFF] font-medium text-xs cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? "Pause" : "Replay"}
          </button>
          <button
            onClick={() => onRoundChange(Math.min(totalRounds, currentRound + 1))}
            disabled={!simulation || currentRound >= totalRounds}
            className="p-1.5 rounded-md border border-[#E2E6EC] bg-[#FFFFFF] hover:bg-[#F7F8FA] disabled:opacity-40 text-[#374151] cursor-pointer"
            title="Step forward"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 flex items-center gap-3 min-w-[160px]">
          <span className="text-xs font-mono tabular-nums text-[#111827] font-medium whitespace-nowrap">
            t = {currentRound} / {totalRounds}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalRounds)}
            value={currentRound}
            disabled={!simulation}
            onChange={(e) => onRoundChange(Number(e.target.value))}
            className="w-full"
          />
        </div>

        {currentSnap && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-[#DC2626] font-medium">
              Loss ${currentSnap.cumulative_equity_loss.toFixed(1)}B
            </span>
            <span className="text-[#4B5563]">
              Defaults <strong className="text-[#111827]">{currentSnap.default_count}</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
