import { PROVIDERS } from "@/lib/registry/providers";
import type { ChaosNodeTick } from "@/lib/simulator/chaos";
import type { NodeResult } from "@/lib/simulator/simulate";
import {
  breakpointText, CHAOS_STATE_LABELS, chaosStateTone, LAYER_LABELS, meterLabel, numberFormat, OVERAGE_LABELS, ratioFormat,
  STATUS_LABELS,
} from "./presentation";

export function ProviderCard({ node, chaosNode, active, onSelect }: {
  node: NodeResult;
  chaosNode?: ChaosNodeTick;
  active: boolean;
  onSelect: () => void;
}) {
  const provider = PROVIDERS[node.providerId];
  const tone = chaosNode ? chaosStateTone(chaosNode.state) : node.status;
  const statusText = chaosNode ? CHAOS_STATE_LABELS[chaosNode.state] : STATUS_LABELS[node.status];
  const activeMeter = chaosNode ? chaosNode.limitingMeter : node.limitingMeter;
  const activeRatio = chaosNode ? chaosNode.ratio : node.ratio;
  const breakpoint = node.breakingMau === null && node.providerId === "better-auth"
    ? "Unlimited (DB-bound)"
    : breakpointText(node.breakingMau);

  return (
    <button
      className={`provider-card provider-${tone} nodrag nopan`}
      id={`provider-${node.providerId}`}
      type="button"
      aria-pressed={active}
      aria-controls={active ? "provider-inspector" : undefined}
      onClick={onSelect}
    >
      <span className="provider-roles">{node.layers.map((layer) => LAYER_LABELS[layer]).join(" · ")}</span>
      <span className="provider-name">{provider.name}</span>
      <span className="provider-status-row">
        <span className={`status status-${tone}`}><i />{statusText}</span>
        <span className="overage-label">{OVERAGE_LABELS[node.overageBehavior]}</span>
      </span>
      <span className="provider-meter">
        <span>{meterLabel(activeMeter)}</span><span>{ratioFormat.format(activeRatio)}</span>
      </span>
      <progress max={1} value={Math.min(activeRatio, 1)} aria-label={meterLabel(activeMeter)} />
      {chaosNode ? (
        <span className="provider-break whitespace-nowrap">
          <strong>
            {chaosNode.droppedRequests > 0
              ? `${numberFormat.format(chaosNode.droppedRequests)} req/s blocked`
              : chaosNode.queuedRequests > 0
                ? `${numberFormat.format(chaosNode.queuedRequests)} req/s queued`
                : chaosNode.state === "overage_billing"
                  ? "Metered billing active"
                  : "Passing traffic"}
          </strong>
          <span aria-hidden>↗</span>
        </span>
      ) : (
        <span className="provider-break whitespace-nowrap">
          {node.breakingMau !== null && "Breaks at"} <strong>{breakpoint}</strong><span aria-hidden>↗</span>
        </span>
      )}
    </button>
  );
}
