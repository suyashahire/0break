import {
  Background, BackgroundVariant, Controls, Handle, Position, ReactFlow,
  type Edge, type Node, type NodeProps, type NodeTypes,
} from "@xyflow/react";
import { Radio } from "lucide-react";
import type { ProviderId } from "@/lib/registry/types";
import type { NodeResult } from "@/lib/simulator/simulate";
import { ProviderCard } from "./provider-card";

interface GraphProps {
  nodes: readonly NodeResult[];
  selected: ProviderId | null;
  onSelect: (id: ProviderId) => void;
}

type ProviderNode = Node<{
  result: NodeResult;
  active: boolean;
  hasChildren: boolean;
  onSelect: (id: ProviderId) => void;
}, "provider">;

type TrafficNode = Node<Record<string, never>, "traffic">;

function TrafficFlowNode() {
  return (
    <div className="traffic-node">
      <Radio size={14} aria-hidden="true" /> Incoming traffic
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

function ProviderFlowNode({ data }: NodeProps<ProviderNode>) {
  return (
    <div className="flow-provider">
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <ProviderCard node={data.result} active={data.active} onSelect={() => data.onSelect(data.result.providerId)} />
      {data.hasChildren && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
    </div>
  );
}

const nodeTypes = { traffic: TrafficFlowNode, provider: ProviderFlowNode } satisfies NodeTypes;
const trafficId = "incoming-traffic";
const columns = 3;
const columnWidth = 255;
const rowHeight = 204;

export function ArchitectureGraph({ nodes, selected, onSelect }: GraphProps) {
  const frontend = nodes.find(({ layers }) => layers.includes("frontend_compute"));
  const backend = nodes.find((node) => node !== frontend && node.layers.includes("backend_server"));
  const services = nodes.filter((node) => node !== frontend && node !== backend);
  const graphNodes: Array<ProviderNode | TrafficNode> = [
    { id: trafficId, type: "traffic", position: { x: 0, y: 0 }, data: {}, initialWidth: 158, initialHeight: 35, focusable: false },
  ];
  const edges: Edge[] = [];
  let rowStart = 69;
  let parent = trafficId;

  function addProvider(node: NodeResult, x: number, y: number, hasChildren: boolean) {
    graphNodes.push({
      id: node.providerId, type: "provider", position: { x, y },
      data: { result: node, active: node.providerId === selected, hasChildren, onSelect },
      initialWidth: 223, initialHeight: 178, focusable: false, ariaRole: "group",
    });
    edges.push({ id: `${parent}:${node.providerId}`, source: parent, target: node.providerId });
  }

  for (const gateway of [frontend, backend]) {
    if (!gateway) continue;
    addProvider(gateway, 0, rowStart, services.length > 0 || gateway === frontend && backend !== undefined);
    rowStart += rowHeight;
    parent = gateway.providerId;
  }

  for (const [index, service] of services.entries()) {
    const row = Math.floor(index / columns);
    const count = Math.min(columns, services.length - row * columns);
    const x = ((index % columns) - (count - 1) / 2) * columnWidth;
    addProvider(service, x, rowStart + row * rowHeight, false);
  }

  return (
    <section className="canvas-panel" aria-label="Architecture diagram">
      <ReactFlow<ProviderNode | TrafficNode>
        key={graphNodes.map(({ id }) => id).join(",")}
        nodes={graphNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        nodeOrigin={[0.5, 0]}
        defaultEdgeOptions={{ type: "smoothstep", style: { stroke: "#718366", strokeWidth: 1.4 } }}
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
