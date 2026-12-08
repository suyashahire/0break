import { PROVIDERS } from "@/lib/registry/providers";
import type { NodeResult } from "@/lib/simulator/simulate";
import { breakpointText, LAYER_LABELS, meterLabel, OVERAGE_LABELS, ratioFormat, STATUS_LABELS } from "./presentation";

export function ProviderCard({ node, active, onSelect }: { node: NodeResult; active: boolean; onSelect: () => void }) {
  const provider = PROVIDERS[node.providerId];

  return (
    <button
      className={`provider-card provider-${node.status} nodrag nopan`}
      id={`provider-${node.providerId}`}
      type="button"
      aria-pressed={active}
      aria-controls={active ? "provider-inspector" : undefined}
      onClick={onSelect}
    >
      <span className="provider-roles">{node.layers.map((layer) => LAYER_LABELS[layer]).join(" · ")}</span>
      <span className="provider-name">{provider.name}</span>
      <span className="provider-status-row">
        <span className={`status status-${node.status}`}><i />{STATUS_LABELS[node.status]}</span>
        <span className="overage-label">{OVERAGE_LABELS[node.overageBehavior]}</span>
      </span>
      <span className="provider-meter">
        <span>{meterLabel(node.limitingMeter)}</span><span>{ratioFormat.format(node.ratio)}</span>
      </span>
      <progress max={1} value={Math.min(node.ratio, 1)} aria-label={meterLabel(node.limitingMeter)} />
      <span className="provider-break">Breaks at <strong>{breakpointText(node.breakingMau)}</strong><span aria-hidden>↗</span></span>
    </button>
  );
}
