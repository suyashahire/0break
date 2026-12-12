import { useMemo } from "react";
import { PROVIDERS } from "@/lib/registry/providers";
import type { Layer, ProviderId } from "@/lib/registry/types";
import type { SimulationMode } from "@/lib/simulator/simulate";
import {
  buildGrowthLadder, compareAgainstPopularDefault, diagnoseBottleneckShape,
} from "@/lib/solver/diagnosis";
import { deriveWiringRules } from "@/lib/solver/wiring";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import { breakpointText, costFormat, failureReason } from "./presentation";

interface VerdictProps {
  selection: StackSelection;
  spec: WorkloadSpec;
  mode: SimulationMode;
  assumptions?: Partial<SimulationAssumptions>;
}

export function VerdictSummaryBanner({ selection, spec, mode, assumptions }: VerdictProps) {
  const shape = useMemo(() => diagnoseBottleneckShape(spec), [spec]);
  const comparison = useMemo(
    () => compareAgainstPopularDefault(selection, spec, mode, assumptions),
    [selection, spec, mode, assumptions],
  );
  const currentFirst = comparison.currentSimulation.firstNodeToBreak;
  const popularFirst = comparison.popularSimulation.firstNodeToBreak;

  return (
    <section className="verdict-banner side-panel" aria-label="Architecture verdict and popular default comparison">
      <div className="verdict-shape">
        <span className="eyebrow">Bottleneck shape</span>
        <h2>{shape.label}</h2>
      </div>
      <div className="verdict-versus">
        <div className={`verdict-box ${comparison.currentBeatsPopular ? "verdict-box-winner" : ""}`}>
          <span className="field-caption">Active stack</span>
          <strong>{breakpointText(comparison.currentBreakingMau)}</strong>
          <span>
            {currentFirst
              ? `${PROVIDERS[currentFirst.providerId].name} · ${failureReason(currentFirst)}`
              : "No bottleneck in modeled range"}
          </span>
        </div>
        <div className="verdict-box verdict-box-default">
          <span className="field-caption">Popular default</span>
          <strong>{breakpointText(comparison.popularBreakingMau)}</strong>
          <span>
            {popularFirst
              ? `${PROVIDERS[popularFirst.providerId].name} · ${failureReason(popularFirst)}`
              : "No bottleneck in modeled range"}
          </span>
        </div>
      </div>
    </section>
  );
}

export function PlaybookPanels({
  selection, spec, mode, assumptions, onSwap,
}: VerdictProps & { onSwap: (layer: Layer, id: ProviderId) => void }) {
  const shape = useMemo(() => diagnoseBottleneckShape(spec), [spec]);
  const rules = useMemo(() => deriveWiringRules(selection, spec, assumptions), [selection, spec, assumptions]);
  const ladder = useMemo(
    () => buildGrowthLadder(selection, spec, mode, assumptions),
    [selection, spec, mode, assumptions],
  );

  return (
    <div className="playbook-grid">
      <section className="side-panel" aria-label="Deterministic wiring rules">
        <span className="eyebrow">{shape.label} · Enforced in AGENTS.md &amp; .cursor/rules</span>
        <h3>Deterministic wiring rules</h3>
        <p className="playbook-intro">{shape.summary}</p>
        <ul className="wiring-list">
          {rules.map((item) => (
            <li key={item.id}>
              <strong>{item.pairLabel}</strong>
              <p>{item.rule}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="side-panel" aria-label="Three-stage growth ladder">
        <span className="eyebrow">Derived from verified provider pricing</span>
        <h3>$0 → Paid growth ladder</h3>
        <ol className="ladder-list">
          {ladder.map((stage) => (
            <li key={stage.stage} className="ladder-step">
              <div className="ladder-step-head">
                <span className="field-caption">Stage {stage.stage} · {stage.title}</span>
                {stage.estimatedMonthlyUsd !== null && (
                  <strong>{costFormat.format(stage.estimatedMonthlyUsd)}/mo</strong>
                )}
              </div>
              <strong>{stage.headline}</strong>
              <p>{stage.detail}</p>
              {stage.escapeSwap && (
                <button
                  type="button"
                  className="cache-toggle"
                  onClick={() => onSwap(stage.escapeSwap!.layer, stage.escapeSwap!.to)}
                >
                  Swap {PROVIDERS[stage.escapeSwap.from].name} → {PROVIDERS[stage.escapeSwap.to].name} ↗
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
