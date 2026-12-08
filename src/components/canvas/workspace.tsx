"use client";

import { useMemo, useState } from "react";
import { ProviderInspector } from "@/components/drawer/provider-inspector";
import { StarterPackExport } from "@/components/export/starter-pack-export";
import { PROVIDERS } from "@/lib/registry/providers";
import type { Layer, ProviderId } from "@/lib/registry/types";
import { simulate, type SimulationMode } from "@/lib/simulator/simulate";
import { solve } from "@/lib/solver/solve";
import { recommendSwaps } from "@/lib/solver/swaps";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import { MAX_MAU, MIN_MAU } from "@/lib/workspace/intake";
import { ArchitectureGraph } from "./architecture-graph";
import { ManualSettings } from "./manual-settings";
import { breakpointText, costFormat, failureReason, numberFormat } from "./presentation";
import { TrafficControls } from "./traffic-controls";

interface WorkspaceProps {
  initialSpec: WorkloadSpec;
  initialMode?: SimulationMode;
  presetSelection?: StackSelection;
  savedBlueprint?: { slug: string; selection: StackSelection };
  initialAssumptions?: Partial<SimulationAssumptions>;
}

export function Workspace({ initialSpec, initialMode = "steady", presetSelection, savedBlueprint, initialAssumptions }: WorkspaceProps) {
  const [spec, setSpec] = useState(initialSpec);
  const [mau, setMau] = useState(spec.workload.initialMau);
  const [mode, setMode] = useState(initialMode);
  const [assumptions, setAssumptions] = useState(initialAssumptions);
  const [initialPlan] = useState(() => presetSelection ? null : solve(initialSpec, initialMode, initialAssumptions));
  const [selection, setSelection] = useState<StackSelection>(() => presetSelection ?? savedBlueprint?.selection ?? initialPlan?.selection ?? {});
  const [notices, setNotices] = useState(() => initialPlan?.notices ?? []);
  const [selected, setSelected] = useState<ProviderId | null>(null);
  const [changeMessage, setChangeMessage] = useState("");
  const [shareMessage, setShareMessage] = useState("");

  const model = useMemo(() => simulate(selection, spec, mau, mode, assumptions), [selection, spec, mau, mode, assumptions]);
  const first = model.firstNodeToBreak;
  const inspected = selected ? model.nodes.find(({ providerId }) => providerId === selected) : undefined;
  const failsAtMinimum = spec.budgetMode === "zero" && first?.breakingMau != null && first.breakingMau <= MIN_MAU;
  const baselineCost = useMemo(() => failsAtMinimum
    ? simulate(selection, spec, MIN_MAU, mode, assumptions).monthlyCostEstimateUsd
    : null, [failsAtMinimum, selection, spec, mode, assumptions]);
  const budgetSwap = useMemo(() => failsAtMinimum
    ? recommendSwaps(selection, spec, MIN_MAU, mode, assumptions)[0]
    : undefined, [failsAtMinimum, selection, spec, mode, assumptions]);
  const warnings = model.nodes.filter(({ inactivityWarning }) => inactivityWarning !== null);
  const critique = spec.killShotCritique;

  function applySettings(changedSpec: WorkloadSpec) {
    const nextSpec = { ...changedSpec, workload: { ...changedSpec.workload, initialMau: mau } };
    const plan = solve(nextSpec, mode, assumptions);
    setSpec(nextSpec);
    setSelection(plan.selection);
    setNotices(plan.notices);
    setSelected(null);
    setChangeMessage("Architecture recalculated.");
  }

  function swap(layer: Layer, id: ProviderId) {
    setSelection((current) => ({ ...current, [layer]: id }));
    setSelected(id);
    setChangeMessage(`Swapped to ${PROVIDERS[id].name}.`);
  }

  async function copyBlueprintLink(slug: string) {
    try {
      await navigator.clipboard.writeText(new URL(`/b/${slug}`, window.location.origin).href);
      setShareMessage("Link copied.");
    } catch {
      setShareMessage("Copy the blueprint link from your address bar.");
    }
  }

  return (
    <main className="workspace content-width">
      <header className="workspace-heading">
        <div>
          <span className="eyebrow">{presetSelection ? "Preset blueprint" : savedBlueprint ? "Saved blueprint" : "Manual mode"}</span>
          <h1>{spec.projectName}</h1>
        </div>
        {presetSelection && (
          <div className="workspace-actions">
            <label className="check-field"><input type="checkbox" checked={spec.noCreditCard} onChange={(event) => {
              const noCreditCard = event.currentTarget.checked;
              setSpec({ ...spec, noCreditCard });
            }} />No credit card</label>
            <button type="button" className="button button-outline" onClick={() => {
              setSelection(presetSelection);
              setSpec(initialSpec);
              setMau(initialSpec.workload.initialMau);
              setAssumptions(initialAssumptions);
              setMode(initialMode);
              setSelected(null);
              setChangeMessage("Preset reset.");
            }}>Reset preset</button>
          </div>
        )}
        {savedBlueprint && <div className="workspace-actions">
          <button className="button button-outline" type="button" onClick={() => { void copyBlueprintLink(savedBlueprint.slug); }}>
            Copy saved link
          </button>
          <span className="workspace-footnote" role="status">{shareMessage}</span>
        </div>}
        <StarterPackExport spec={spec} selection={selection} simulation={model} assumptions={assumptions} />
      </header>
      {!presetSelection && <ManualSettings spec={spec} onApply={applySettings} />}
      <TrafficControls mau={mau} mode={mode} onMauChange={setMau} onModeChange={setMode} />
      {notices.length > 0 && <ul className="workspace-notices">
        {notices.map((notice) => <li data-severity={notice.severity} key={notice.code}>{notice.message}</li>)}
      </ul>}
      {failsAtMinimum && (
        <div className="budget-warning" role="status">
          <div><strong>Not viable at $0</strong>{baselineCost !== null && <> · Modeled monthly cost at {MIN_MAU} MAU {costFormat.format(baselineCost)}</>}
            <p>{first && failureReason(first)}</p>
          </div>
          {budgetSwap && <button className="button button-outline" type="button" onClick={() => swap(budgetSwap.layer, budgetSwap.to)}>
            Try {PROVIDERS[budgetSwap.to].name} <span aria-hidden>↗</span>
          </button>}
        </div>
      )}
      <div className="workspace-grid">
        <div className="architecture">
          <div className="architecture-heading">
            <h2>Architecture</h2>
            <span>{model.nodes.length} {model.nodes.length === 1 ? "provider" : "providers"}</span>
          </div>
          <ArchitectureGraph nodes={model.nodes} selected={selected} onSelect={setSelected} />
        </div>
        <div className="workspace-sidebar">
          {inspected && <ProviderInspector key={inspected.providerId} node={inspected} spec={spec} selection={selection}
            model={model} assumptions={assumptions} onSwap={swap} onClose={() => {
              setSelected(null);
              document.getElementById(`provider-${inspected.providerId}`)?.focus();
            }} />}
          <aside className="side-panel" aria-label="Simulation findings">
            <div className="field-caption">First to break</div>
            <h2>{first ? PROVIDERS[first.providerId].name : "No modeled bottleneck"}</h2>
            {first && (
              <>
                <strong className="result-mau">{breakpointText(first.breakingMau)}</strong>
                <p>{failureReason(first)}</p>
                {first.storageBreakMonth !== null && <p>Storage reaches its limit in month {first.storageBreakMonth}.</p>}
              </>
            )}
            <div className="estimate-row"><span>Modeled monthly cost</span><strong>{model.monthlyCostEstimateUsd === null
              ? model.knownMonthlyCostLowerBoundUsd > 0 ? `At least ${costFormat.format(model.knownMonthlyCostLowerBoundUsd)}` : "Unknown"
              : costFormat.format(model.monthlyCostEstimateUsd)}</strong></div>
            {warnings.length > 0 && <div className="findings-section">
              <h3>Inactivity traps</h3>
              <ul>{warnings.map((node) => <li key={node.providerId}><strong>{PROVIDERS[node.providerId].name}</strong> {node.inactivityWarning}</li>)}</ul>
            </div>}
            {critique.hardestBottleneckTitle && (
              <div className="findings-section">
                <h3>Kill-shot critique</h3>
                <strong>{critique.hardestBottleneckTitle}</strong>
                <p>{critique.hardestBottleneckExplanation}</p>
                <p>{critique.hiddenTrapWarning}</p>
              </div>
            )}
            {initialAssumptions?.viralComputeMsPerRequest != null && (
              <details className="findings-section">
                <summary>Model assumptions</summary>
                <label className="field"><span>Viral CPU per request (ms)</span>
                  <input type="number" min={0} step="any" defaultValue={assumptions?.viralComputeMsPerRequest ?? undefined}
                    key={assumptions === initialAssumptions ? "original" : "edited"}
                    onBlur={(event) => {
                      const value = event.currentTarget.valueAsNumber;
                      if (Number.isFinite(value) && value >= 0) setAssumptions({ ...assumptions, viralComputeMsPerRequest: value });
                    }} />
                </label>
              </details>
            )}
          </aside>
        </div>
      </div>
      <p className="sr-only" role="status">{changeMessage}</p>
      <p className="workspace-footnote">Model range {numberFormat.format(MIN_MAU)}–{numberFormat.format(MAX_MAU)} monthly active users. Breakpoints use the catalog limits and the selected workload.</p>
    </main>
  );
}
