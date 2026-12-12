import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { PROVIDERS } from "@/lib/registry/providers";
import type { Layer, ProviderId } from "@/lib/registry/types";
import { simulate, type NodeResult, type SimulationResult } from "@/lib/simulator/simulate";
import { eligibleProvidersForLayer } from "@/lib/solver/layers";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import {
  breakpointText, costFormat, failureReason, LAYER_LABELS, meterLabel, numberFormat, OVERAGE_LABELS, ratioFormat,
} from "@/components/canvas/presentation";

interface InspectorProps {
  node: NodeResult;
  spec: WorkloadSpec;
  selection: StackSelection;
  model: SimulationResult;
  assumptions?: Partial<SimulationAssumptions>;
  onSwap: (layer: Layer, id: ProviderId) => void;
  onClose: () => void;
}

export function ProviderInspector({ node, spec, selection, model, assumptions, onSwap, onClose }: InspectorProps) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const provider = PROVIDERS[node.providerId];
  const [layer, setLayer] = useState<Layer>(
    model.mode === "egress" && node.layers.includes("file_storage") ? "file_storage" : node.layers[0],
  );
  const alternatives = eligibleProvidersForLayer(layer, spec).filter(({ id }) =>
    id !== provider.id && (id !== "better-auth" || selection.database !== undefined));
  const previous = model.firstNodeToBreak?.breakingMau ?? null;

  return (
    <aside id="provider-inspector" className="side-panel inspector" aria-labelledby={titleId}>
      <div className="inspector-heading">
        <div><span className="field-caption">Provider</span><h2 ref={heading} tabIndex={-1} id={titleId}>{provider.name}</h2></div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close provider details"><X size={15} aria-hidden="true" /></button>
      </div>
      <p>{provider.caveat}</p>
      {node.policyViolations.length > 0 && <p className="policy-note">{failureReason(node)}</p>}
      {node.inactivityWarning && <p>{node.inactivityWarning}</p>}
      <dl className="quota-list">
        {node.metrics.map(({ quota, ratio }) => (
          <div key={quota.meter}>
            <dt>{meterLabel(quota.meter)}</dt>
            <dd>{ratio === null ? quota.limit.kind === "unmetered" ? "Unmetered" : "—" : ratioFormat.format(ratio)}</dd>
          </div>
        ))}
      </dl>
      <a className="text-link" href={provider.sourceUrl} target="_blank" rel="noreferrer">Provider limits <ArrowUpRight size={14} aria-hidden="true" /></a>
      {node.paidUpgradeEstimate && (
        <div className="estimate-row">
          <span>{node.paidUpgradeEstimate.planName}</span>
          <strong>{costFormat.format(node.paidUpgradeEstimate.totalMonthlyUsd)}/mo</strong>
        </div>
      )}
      <div className="swap-section">
        <h3>Swap provider</h3>
        {node.layers.length > 1 && (
          <label className="field"><span>Role to swap</span>
            <select value={layer} onChange={(event) => {
              const selectedLayer = node.layers.find((role) => role === event.currentTarget.value);
              if (selectedLayer) setLayer(selectedLayer);
            }}>
              {node.layers.map((role) => <option key={role} value={role}>{LAYER_LABELS[role]}</option>)}
            </select>
          </label>
        )}
        {alternatives.length === 0 && <p>No alternative meets these constraints.</p>}
        {alternatives.map((entry) => {
          const next = simulate({ ...selection, [layer]: entry.id }, spec, model.mau, model.mode, assumptions);
          const breakpoint = next.firstNodeToBreak?.breakingMau ?? null;
          const gain = previous !== null && breakpoint !== null ? breakpoint - previous : null;
          const gainLabel = gain === null || gain === 0 ? null : `${gain > 0 ? "+" : ""}${numberFormat.format(gain)} MAU`;

          return (
            <button key={entry.id} type="button" className="swap-option" onClick={() => onSwap(layer, entry.id)}>
              <strong>{entry.name} <span aria-hidden>↗</span></strong>
              <span>{OVERAGE_LABELS[entry.overageBehavior]} · Migration flexibility {entry.escapeHatchScore}</span>
              <span>Stack breaks at {breakpointText(breakpoint)} {gainLabel && <b className={gain && gain > 0 ? "positive" : "negative"}>{gainLabel}</b>}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
