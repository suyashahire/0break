import {
  Background, BackgroundVariant, BaseEdge, Controls, EdgeLabelRenderer, getSmoothStepPath, Handle, Position, ReactFlow,
  type Edge, type EdgeProps, type EdgeTypes, type Node, type NodeProps, type NodeTypes,
} from "@xyflow/react";
import { Radio } from "lucide-react";
import type { ProviderId } from "@/lib/registry/types";
import type { ChaosNodeTick, ChaosTick } from "@/lib/simulator/chaos";
import type { NodeResult, Status } from "@/lib/simulator/simulate";
import { chaosStateTone } from "./presentation";
import { ProviderCard } from "./provider-card";

interface GraphProps {
  nodes: readonly NodeResult[];
  chaosTick?: ChaosTick | null;
  chaosPlaying?: boolean;
  asyncQueueOffload?: boolean;
  llmFailoverEnabled?: boolean;
  selected: ProviderId | null;
  onSelect: (id: ProviderId) => void;
}

type ProviderNode = Node<{
  result: NodeResult;
  chaosNode?: ChaosNodeTick;
  active: boolean;
  hasChildren: boolean;
  onSelect: (id: ProviderId) => void;
}, "provider">;

type TrafficNode = Node<{
  rps?: number;
  blockedRps?: number;
  playing?: boolean;
}, "traffic">;

type EdgeKind = "standard" | "cache" | "queue" | "failover";

type TrafficEdgeType = Edge<{
  tone: Status;
  animated: boolean;
  jammed: boolean;
  speedSeconds: number;
  kind: EdgeKind;
  label?: string;
}, "traffic">;

const EDGE_TONE_COLOR: Record<Status, string> = {
  ok: "#c7f680",
  warning: "#f4ce80",
  broken: "#f69f96",
};

function TrafficEdge({
  id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data,
}: EdgeProps<TrafficEdgeType>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition,
  });
  const tone = data?.tone ?? "ok";
  const kind = data?.kind ?? "standard";
  const baseColor = kind === "failover" ? "#f4ce80" : kind === "queue" ? "#9bd6ff" : "#718366";
  const color = data?.animated ? EDGE_TONE_COLOR[tone] : baseColor;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: color,
          strokeWidth: data?.animated ? 2 : 1.5,
          strokeDasharray: data?.jammed || kind === "failover" || kind === "queue" ? "5 4" : undefined,
        }}
      />
      {data?.animated && !data.jammed && (
        <>
          <circle r={3.5} fill={color} aria-hidden="true">
            <animateMotion dur={`${data.speedSeconds}s`} repeatCount="indefinite" path={edgePath} />
          </circle>
          <circle r={3.5} fill={color} opacity={0.65} aria-hidden="true">
            <animateMotion dur={`${data.speedSeconds}s`} begin={`${data.speedSeconds / 2}s`} repeatCount="indefinite" path={edgePath} />
          </circle>
        </>
      )}
      {data?.animated && data.jammed && (
        <circle cx={labelX} cy={labelY} r={4.5} fill="#f69f96" aria-hidden="true" />
      )}
      {data?.label && (
        <EdgeLabelRenderer>
          <span
            className={`edge-badge edge-${kind}`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            {data.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function TrafficFlowNode({ data }: NodeProps<TrafficNode>) {
  return (
    <div className={`traffic-node ${data.playing ? "traffic-node-live" : ""}`}>
      <Radio size={14} aria-hidden="true" />
      {data.rps !== undefined ? `${data.rps.toLocaleString("en-US")} req/s` : "Incoming traffic"}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

function ProviderFlowNode({ data }: NodeProps<ProviderNode>) {
  return (
    <div className="flow-provider">
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <ProviderCard
        node={data.result}
        chaosNode={data.chaosNode}
        active={data.active}
        onSelect={() => data.onSelect(data.result.providerId)}
      />
      {data.hasChildren && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
    </div>
  );
}

const nodeTypes = { traffic: TrafficFlowNode, provider: ProviderFlowNode } satisfies NodeTypes;
const edgeTypes = { traffic: TrafficEdge } satisfies EdgeTypes;
const trafficId = "incoming-traffic";
const columns = 3;
const columnWidth = 284;
const rowHeight = 204;

export function ArchitectureGraph({
  nodes, chaosTick, chaosPlaying = false, asyncQueueOffload = false, llmFailoverEnabled = false, selected, onSelect,
}: GraphProps) {
  const frontend = nodes.find(({ layers }) => layers.includes("frontend_compute"));
  const backend = nodes.find((node) => node !== frontend && node.layers.includes("backend_server"));
  const cacheNode = nodes.find((node) => node.layers.includes("cache"));
  const dbNode = nodes.find((node) => node.layers.includes("database") && node !== cacheNode);
  const inlineCachePair = Boolean(cacheNode && dbNode);

  const otherServices = nodes.filter((node) =>
    node !== frontend
    && node !== backend
    && !(inlineCachePair && (node === cacheNode || node === dbNode)));

  const chaosById = new Map(chaosTick?.nodes.map((entry) => [entry.providerId, entry]));

  const graphNodes: Array<ProviderNode | TrafficNode> = [
    {
      id: trafficId,
      type: "traffic",
      position: { x: 0, y: 0 },
      data: chaosTick ? { rps: chaosTick.incomingRps, blockedRps: chaosTick.blockedRps, playing: chaosPlaying } : {},
      initialWidth: 158,
      initialHeight: 35,
      focusable: false,
    },
  ];
  const edges: TrafficEdgeType[] = [];
  let rowStart = 69;
  let parent = trafficId;

  function addProvider(
    node: NodeResult,
    x: number,
    y: number,
    hasChildren: boolean,
    sourceId: string,
    kind: EdgeKind = "standard",
    label?: string,
    forceAnimate?: boolean,
  ) {
    const chaosNode = chaosById.get(node.providerId);
    const tone: Status = chaosNode ? chaosStateTone(chaosNode.state) : node.status;
    const isJammed = chaosNode ? (chaosNode.state === "choked" || chaosNode.state === "starved") : false;
    const speedSeconds = chaosTick
      ? Math.max(0.45, Math.min(1.6, 400 / Math.max(80, chaosTick.incomingRps)))
      : 1.2;

    graphNodes.push({
      id: node.providerId,
      type: "provider",
      position: { x, y },
      data: { result: node, chaosNode, active: node.providerId === selected, hasChildren, onSelect },
      initialWidth: 256,
      initialHeight: 180,
      focusable: false,
      ariaRole: "group",
    });
    edges.push({
      id: `${sourceId}:${node.providerId}`,
      source: sourceId,
      target: node.providerId,
      type: "traffic",
      data: {
        tone,
        animated: forceAnimate ?? (Boolean(chaosTick) && (chaosPlaying || (chaosTick?.incomingRps ?? 0) > 0)),
        jammed: isJammed,
        speedSeconds,
        kind,
        label,
      },
    });
  }

  for (const gateway of [frontend, backend]) {
    if (!gateway) continue;
    const hasChild = inlineCachePair || otherServices.length > 0 || (gateway === frontend && backend !== undefined);
    addProvider(gateway, 0, rowStart, hasChild, parent);
    rowStart += rowHeight;
    parent = gateway.providerId;
  }

  const branchEntries: Array<{
    kind: "cache_pair" | "service";
    node: NodeResult;
  }> = [];
  if (inlineCachePair && cacheNode) {
    branchEntries.push({ kind: "cache_pair", node: cacheNode });
  }
  for (const service of otherServices) {
    branchEntries.push({ kind: "service", node: service });
  }

  for (const [index, entry] of branchEntries.entries()) {
    const row = Math.floor(index / columns);
    const count = Math.min(columns, branchEntries.length - row * columns);
    const x = ((index % columns) - (count - 1) / 2) * columnWidth;
    const y = rowStart + row * rowHeight;

    if (entry.kind === "cache_pair" && dbNode) {
      addProvider(entry.node, x, y, true, parent, "cache", "cache lookup");
      const dbLabel = chaosTick && !chaosTick.cacheShieldActive ? "cache miss flood" : "75% shielded";
      addProvider(dbNode, x, y + rowHeight, false, entry.node.providerId, "cache", dbLabel);
      continue;
    }

    const isQueueTarget = asyncQueueOffload && entry.node.layers.includes("background_jobs");
    const hasFallback = llmFailoverEnabled && entry.node.failoverNode !== undefined;
    addProvider(
      entry.node,
      x,
      y,
      hasFallback,
      parent,
      isQueueTarget ? "queue" : "standard",
      isQueueTarget ? "async offload" : undefined,
    );

    if (hasFallback && entry.node.failoverNode) {
      const fb = entry.node.failoverNode;
      const fallbackResult: NodeResult = {
        ...entry.node,
        providerId: fb.providerId,
        layers: ["ai_llm"],
        status: fb.status,
        ratio: fb.ratio,
        breakingMau: null,
        breakingMeter: null,
        policyViolations: [],
        inactivityWarning: null,
      };
      addProvider(
        fallbackResult,
        x,
        y + rowHeight,
        false,
        entry.node.providerId,
        "failover",
        "RPM failover",
        Boolean(chaosTick?.failoverActive),
      );
    }
  }

  return (
    <section className="canvas-panel" aria-label="Architecture diagram">
      <ReactFlow<ProviderNode | TrafficNode, TrafficEdgeType>
        key={graphNodes.map(({ id }) => id).join(",")}
        nodes={graphNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodeOrigin={[0.5, 0]}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        edgesFocusable={false}
        zoomOnScroll={false}
        minZoom={0.32}
        maxZoom={1.6}
        fitView
        fitViewOptions={{ padding: 0.16, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} color="#53604c" />
        <Controls showInteractive={false} aria-label="Diagram zoom controls" />
      </ReactFlow>
    </section>
  );
}
