import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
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
  onSelectNode: (id: string | null) => void;
}

const STATUS_BORDER: Record<InstitutionStatus, string> = {
  HEALTHY: "#2E9E6E",
  LIQUIDITY_STRESSED: "#D48A29",
  UNDERCAPITALIZED: "#D48A29",
  DEFAULTED: "#D94B43",
};

const STATUS_FILL: Record<InstitutionStatus, string> = {
  HEALTHY: "#181C24",
  LIQUIDITY_STRESSED: "#181C24",
  UNDERCAPITALIZED: "#181C24",
  DEFAULTED: "#291618",
};

const LAYER_CONTROLS: { layer: EdgeLayer; label: string }[] = [
  { layer: "INTERBANK_CREDIT", label: "Credit" },
  { layer: "ASSET_OVERLAP", label: "Asset Overlap" },
  { layer: "WHOLESALE_FUNDING", label: "Funding" },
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
    place(assetIds, 380, Math.PI / 4);

    return pos;
  }, [network]);

  useEffect(() => {
    if (!containerRef.current) return;

    const elements: ElementDefinition[] = [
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
          borderColor: STATUS_BORDER.HEALTHY,
          fillColor: STATUS_FILL.HEALTHY,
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
          borderColor: "#59606E",
          fillColor: "#181C24",
          size: 24,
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
            "border-color": "#252A34",
            label: "data(label)",
            "text-valign": "top",
            "text-halign": "center",
            "text-margin-y": 14,
            "font-family": '"IBM Plex Mono", monospace',
            "font-size": "9px",
            "font-weight": 500,
            color: "#59606E",
            events: "no",
            "z-index": 0,
          },
        },
        {
          selector: "node[!ringSize]",
          style: {
            "background-color": "data(fillColor)",
            "background-opacity": 1,
            width: "data(size)",
            height: "data(size)",
            label: "data(label)",
            color: "#E8EAEF",
            "font-family": '"IBM Plex Mono", monospace',
            "font-size": "9.5px",
            "font-weight": 500,
            "text-valign": "bottom",
            "text-margin-y": 5,
            "text-background-color": "#12151B",
            "text-background-opacity": 0.85,
            "text-background-padding": "2px",
            "border-width": 2,
            "border-color": "data(borderColor)",
            "overlay-opacity": 0,
            "underlay-opacity": 0,
            "z-index": 10,
            "transition-property": "background-color, border-color, width, height",
            "transition-duration": 150,
          },
        },
        {
          selector: 'node[tier = "ASSET"]',
          style: {
            shape: "diamond",
            "border-width": 1.5,
            "font-size": "8.5px",
            color: "#8A919E",
          },
        },
        {
          selector: 'node[tier = "CCP_HUB"]',
          style: {
            shape: "hexagon",
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "border-color": "#E8EAEF",
            "border-width": 2.5,
            "overlay-opacity": 0,
            "underlay-opacity": 0,
            "z-index": 40,
          },
        },
        {
          selector: "edge",
          style: {
            width: 1,
            "line-color": "#2E3440",
            "target-arrow-color": "#2E3440",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.5,
            "curve-style": "bezier",
            opacity: 0.75,
            "z-index": 2,
          },
        },
        {
          selector: 'edge[layer = "ASSET_OVERLAP"]',
          style: {
            "line-style": "dashed",
            "target-arrow-shape": "none",
            opacity: 0.5,
          },
        },
        {
          selector: 'edge[layer = "WHOLESALE_FUNDING"]',
          style: {
            "line-style": "dotted",
            opacity: 0.55,
          },
        },
        {
          selector: "edge.hidden-edge",
          style: {
            display: "none",
          },
        },
        {
          selector: "edge.active-order-1",
          style: {
            display: "element",
            "line-color": "#D94B43",
            "target-arrow-color": "#D94B43",
            width: 2,
            opacity: 0.95,
            "z-index": 30,
          },
        },
        {
          selector: "edge.active-order-2",
          style: {
            display: "element",
            "line-color": "#D48A29",
            "target-arrow-color": "#D48A29",
            width: 2,
            opacity: 0.92,
            "z-index": 25,
          },
        },
        {
          selector: "edge.active-order-3",
          style: {
            display: "element",
            "line-color": "#4F86C6",
            "target-arrow-color": "#4F86C6",
            width: 2,
            opacity: 0.9,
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

    cy.on("tap", (evt) => {
      if (evt.target === cy) {
        onSelectNode(null);
      }
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [network, concentricPositions, onSelectNode]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.batch(() => {
      for (const nd of network.nodes) {
        const el = cy.getElementById(nd.id);
        if (el.empty()) continue;
        const snap = snapNodeMap.get(nd.id);
        const status: InstitutionStatus = snap ? snap.status : nd.status;
        const size =
          sizeMode === "assets"
            ? Math.max(18, Math.min(44, 14 + Math.sqrt(nd.total_assets) * 0.85))
            : Math.max(18, Math.min(46, 16 + nd.debtrank_score * 36));

        el.data("borderColor", STATUS_BORDER[status]);
        el.data("fillColor", STATUS_FILL[status]);
        el.data("size", size);
        el.toggleClass("selected-node", nd.id === selectedNodeId);
      }

      for (const asset of Object.values(network.assets)) {
        const el = cy.getElementById(asset.id);
        if (el.empty()) continue;
        const price = currentSnap?.asset_prices[asset.id] ?? 1.0;
        const dropPct = Math.round((1 - price) * 100);
        const bCol = dropPct >= 15 ? "#D94B43" : dropPct >= 5 ? "#D48A29" : "#59606E";
        el.data("borderColor", bCol);
        el.data("fillColor", dropPct >= 15 ? "#291618" : "#181C24");
        el.data(
          "label",
          dropPct > 0
            ? `${asset.id.replace(/_/g, " ")} (-${dropPct}%)`
            : asset.id.replace(/_/g, " ")
        );
      }

      cy.edges().removeClass("active-order-1 active-order-2 active-order-3 hidden-edge");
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
            edge.addClass(`active-order-${Math.min(3, Math.max(1, ord))}`);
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
    <div className="flex flex-col h-full bg-[#12151B] border-r border-[#252A34] overflow-hidden">
      {/* 36px Architectural Header Strip */}
      <div className="h-9 shrink-0 flex items-center justify-between gap-3 px-4 border-b border-[#252A34] bg-[#0B0D10]">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-display text-[15px] font-medium text-[#E8EAEF] truncate">
            {simulation ? simulation.shock_spec.name : "Core-Periphery Digital Twin"}
          </h2>
          <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono text-[#8A919E] border-l border-[#252A34] pl-3">
            <button
              onClick={() => setSizeMode("assets")}
              className={`cursor-pointer transition-colors duration-150 ${
                sizeMode === "assets"
                  ? "text-[#E8EAEF] underline decoration-[#4F86C6] underline-offset-4"
                  : "hover:text-[#E8EAEF]"
              }`}
            >
              Assets
            </button>
            <span className="text-[#252A34]">|</span>
            <button
              onClick={() => setSizeMode("debtrank")}
              className={`cursor-pointer transition-colors duration-150 ${
                sizeMode === "debtrank"
                  ? "text-[#E8EAEF] underline decoration-[#4F86C6] underline-offset-4"
                  : "hover:text-[#E8EAEF]"
              }`}
            >
              DebtRank
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {LAYER_CONTROLS.map(({ layer, label }) => {
            const on = visibleLayers[layer] && !activeOnly;
            return (
              <button
                key={layer}
                onClick={() =>
                  setVisibleLayers((prev) => ({ ...prev, [layer]: !prev[layer] }))
                }
                className={`text-[11px] font-mono transition-colors duration-150 cursor-pointer ${
                  on
                    ? "text-[#E8EAEF] underline decoration-[#4F86C6] underline-offset-4"
                    : "text-[#8A919E] hover:text-[#E8EAEF]"
                }`}
              >
                {label}
              </button>
            );
          })}

          <button
            onClick={() => setActiveOnly((v) => !v)}
            className={`px-2 py-0.5 rounded-[2px] border text-[11px] font-mono transition-colors duration-150 cursor-pointer ${
              activeOnly
                ? "border-[#D94B43] bg-[#291618] text-[#D94B43]"
                : "border-[#252A34] bg-[#181C24] text-[#8A919E] hover:text-[#E8EAEF]"
            }`}
          >
            Active Cascade
          </button>

          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#8A919E] border-l border-[#252A34] pl-2.5">
            <span>≥${minWeight}B</span>
            <input
              type="range"
              min={1}
              max={45}
              value={minWeight}
              onChange={(e) => setMinWeight(Number(e.target.value))}
              className="w-14"
              aria-label="Minimum exposure threshold"
            />
          </div>

          <button
            onClick={() => cyRef.current?.fit(undefined, 36)}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#8A919E] text-[#8A919E] hover:text-[#E8EAEF] transition-colors duration-150 cursor-pointer"
            title="Fit graph"
          >
            <Maximize2 className="w-3 h-3" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Cytoscape Canvas */}
      <div className="relative flex-1 min-h-0 bg-[#12151B]">
        <div ref={containerRef} className="w-full h-full" />

        {/* Flat Top-Left Legend */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 rounded-[2px] bg-[#0B0D10] border border-[#252A34] px-2.5 py-2 text-[10px] font-mono uppercase tracking-wider text-[#8A919E]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 border-2 border-[#2E9E6E] bg-[#181C24] inline-block" /> Healthy
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 border-2 border-[#D48A29] bg-[#181C24] inline-block" /> Stress
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 border-2 border-[#D94B43] bg-[#291618] inline-block" /> Default
            </span>
          </div>
          <div className="flex items-center gap-3 pt-1 border-t border-[#252A34]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#D94B43] inline-block" /> 1st
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#D48A29] inline-block" /> 2nd
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#4F86C6] inline-block" /> 3rd+
            </span>
            <span>Hex: CCP · Diamond: Asset</span>
          </div>
        </div>

        {/* Flat Bottom-Right Selected Node Inspector */}
        {selectedInst && (
          <div className="absolute bottom-3 right-3 w-72 rounded-[2px] bg-[#0B0D10] border border-[#252A34] p-3 text-xs">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#252A34]">
              <div className="min-w-0">
                <div className="font-medium text-[#E8EAEF] truncate">{selectedInst.name}</div>
                <div className="text-[11px] font-mono tabular-nums text-[#8A919E]">
                  {selectedInst.id} · {selectedInst.tier}
                </div>
              </div>
              <span
                className="text-[10px] font-mono uppercase tracking-wider shrink-0"
                style={{
                  color: STATUS_BORDER[selectedSnap?.status ?? selectedInst.status],
                }}
              >
                {(selectedSnap?.status ?? selectedInst.status).replace("_", " ")}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 font-mono tabular-nums">
              <div>
                <div className="text-[10px] uppercase text-[#8A919E]">Assets</div>
                <div className="text-[#E8EAEF]">
                  ${(selectedSnap?.total_assets ?? selectedInst.total_assets).toFixed(1)}B
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[#8A919E]">Equity</div>
                <div className="text-[#E8EAEF]">
                  ${(selectedSnap?.equity ?? selectedInst.equity).toFixed(1)}B
                  {selectedSnap && selectedSnap.equity_loss_pct > 0 && (
                    <span className="text-[#D94B43] ml-1">
                      -{selectedSnap.equity_loss_pct.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[#8A919E]">Lev / LCR</div>
                <div className="text-[#E8EAEF]">
                  {((selectedSnap?.leverage_ratio ?? selectedInst.leverage_ratio) * 100).toFixed(1)}% ·{" "}
                  {((selectedSnap?.lcr ?? selectedInst.lcr) * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[#8A919E]">DebtRank</div>
                <div className="text-[#E8EAEF]">
                  {(selectedInst.debtrank_score * 100).toFixed(1)}%
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 46px Bottom Timeline Scrubber Strip */}
      <div className="h-[46px] shrink-0 flex items-center justify-between gap-4 px-4 border-t border-[#252A34] bg-[#0B0D10]">
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => onRoundChange(0)}
            disabled={!simulation || currentRound === 0}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#8A919E] disabled:opacity-40 text-[#E8EAEF] transition-colors duration-150 cursor-pointer"
            title="Reset to t=0"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={onTogglePlay}
            disabled={!simulation || totalRounds === 0}
            className="flex items-center gap-1.5 px-2.5 h-7 rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#4F86C6] disabled:opacity-40 text-[#E8EAEF] font-mono text-[11px] transition-colors duration-150 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5" strokeWidth={1.5} />
            ) : (
              <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            {isPlaying ? "Pause" : "Replay"}
          </button>
          <button
            onClick={() => onRoundChange(Math.max(0, currentRound - 1))}
            disabled={!simulation || currentRound <= 0}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#8A919E] disabled:opacity-40 text-[#E8EAEF] transition-colors duration-150 cursor-pointer"
            title="Step back"
          >
            <SkipBack className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => onRoundChange(Math.min(totalRounds, currentRound + 1))}
            disabled={!simulation || currentRound >= totalRounds}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] border border-[#252A34] bg-[#181C24] hover:border-[#8A919E] disabled:opacity-40 text-[#E8EAEF] transition-colors duration-150 cursor-pointer"
            title="Step forward"
          >
            <SkipForward className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 flex items-center gap-3 min-w-[140px]">
          <span className="font-mono tabular-nums text-[11px] text-[#E8EAEF] whitespace-nowrap">
            t = {String(currentRound).padStart(2, "0")} / {String(totalRounds).padStart(2, "0")}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalRounds)}
            value={currentRound}
            disabled={!simulation}
            onChange={(e) => onRoundChange(Number(e.target.value))}
            className="w-full"
            aria-label="Cascade round timeline"
          />
        </div>

        {currentSnap && (
          <div className="hidden lg:flex items-center gap-4 font-mono tabular-nums text-[11px] whitespace-nowrap">
            <span className="text-[#D94B43]">
              Loss ${currentSnap.cumulative_equity_loss.toFixed(1)}B
            </span>
            <span className="text-[#8A919E]">
              Defaults <strong className="text-[#E8EAEF]">{currentSnap.default_count}</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
