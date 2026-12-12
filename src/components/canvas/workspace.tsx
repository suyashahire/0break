"use client";

import { Flame, Gauge, Moon, SlidersHorizontal, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ProviderInspector } from "@/components/drawer/provider-inspector";
import { StarterPackExport } from "@/components/export/starter-pack-export";
import { PROVIDERS } from "@/lib/registry/providers";
import { findBlueprintDrift } from "@/lib/registry/radar";
import type { Layer, ProviderId } from "@/lib/registry/types";
import { CHAOS_SCENARIO_META, simulateChaos, type ChaosScenarioId } from "@/lib/simulator/chaos";
import { simulate, type SimulationMode } from "@/lib/simulator/simulate";
import { solve } from "@/lib/solver/solve";
import { recommendSwaps } from "@/lib/solver/swaps";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import { MAX_MAU, MIN_MAU } from "@/lib/workspace/intake";
import { SAVED_BLUEPRINT_SLUG } from "@/lib/workspace/generate";
import { ArchitectureGraph } from "./architecture-graph";
import { PlaybookPanels, VerdictSummaryBanner } from "./architecture-verdict";
import { ChaosControls, ChaosTicker, type ChaosIntensity } from "./chaos-controls";
import { CostCliffChart } from "./cost-cliff-chart";
import { ManualSettings } from "./manual-settings";
import { breakpointText, costFormat, failureReason, numberFormat } from "./presentation";
import { SleepTestPanel } from "./sleep-test-panel";
import { SpeedrunDuel } from "./speedrun-duel";
import { TrafficControls } from "./traffic-controls";

type WorkbenchTab = "simulator" | "chaos" | "sleep" | "speedrun";

interface WorkspaceProps {
  initialSpec: WorkloadSpec;
  initialMode?: SimulationMode;
  presetSelection?: StackSelection;
  initialSelection?: StackSelection;
  savedBlueprint?: { slug: string; selection: StackSelection; createdAt?: string };
  initialAssumptions?: Partial<SimulationAssumptions>;
}

export function Workspace({ initialSpec, initialMode = "steady", presetSelection, initialSelection, savedBlueprint, initialAssumptions }: WorkspaceProps) {
  const router = useRouter();
  const [spec, setSpec] = useState(initialSpec);
  const [mau, setMau] = useState(spec.workload.initialMau);
  const [mode, setMode] = useState(initialMode);
  const [tab, setTab] = useState<WorkbenchTab>("simulator");
  const [assumptions, setAssumptions] = useState(initialAssumptions);
  const [initialPlan] = useState(() => presetSelection ? null : solve(initialSpec, initialMode, initialAssumptions));
  const [selection, setSelection] = useState<StackSelection>(() =>
    presetSelection
    ?? savedBlueprint?.selection
    ?? (initialSelection ? { ...(initialPlan?.selection ?? {}), ...initialSelection } : initialPlan?.selection)
    ?? {},
  );
  const [notices, setNotices] = useState(() => initialPlan?.notices ?? []);
  const [selected, setSelected] = useState<ProviderId | null>(null);
  const [changeMessage, setChangeMessage] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [savingBlueprint, setSavingBlueprint] = useState(false);

  const [chaosScenario, setChaosScenario] = useState<ChaosScenarioId>("hn_front_page");
  const [chaosIntensity, setChaosIntensity] = useState<ChaosIntensity>(1);
  const [chaosSecond, setChaosSecond] = useState(0);
  const [chaosPlaying, setChaosPlaying] = useState(false);
  const [workloadOpen, setWorkloadOpen] = useState(false);

  const model = useMemo(() => simulate(selection, spec, mau, mode, assumptions), [selection, spec, mau, mode, assumptions]);
  const chaosSim = useMemo(
    () => simulateChaos(selection, spec, chaosScenario, assumptions, chaosIntensity),
    [selection, spec, chaosScenario, assumptions, chaosIntensity],
  );
  const chaosDuration = CHAOS_SCENARIO_META[chaosScenario].durationSeconds;
  const currentChaosTick = chaosSim.ticks[Math.min(chaosSecond, chaosSim.ticks.length - 1)];

  useEffect(() => {
    if (!chaosPlaying || tab !== "chaos") return;
    if (chaosSecond >= chaosDuration) {
      const id = window.setTimeout(() => setChaosPlaying(false), 0);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => setChaosSecond((current) => current + 1), 450);
    return () => window.clearTimeout(id);
  }, [chaosPlaying, chaosSecond, chaosDuration, tab]);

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
  const hasCache = selection.cache !== undefined;
  const asyncQueueOffload = Boolean(assumptions?.asyncQueueOffload && selection.background_jobs !== undefined);
  const llmFailoverEnabled = Boolean(assumptions?.llmFailoverEnabled && selection.ai_llm !== undefined);
  const driftEntries = useMemo(
    () => (savedBlueprint?.createdAt ? findBlueprintDrift(selection, savedBlueprint.createdAt) : []),
    [savedBlueprint, selection],
  );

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

  function toggleCacheShield() {
    if (hasCache) {
      setSelection((current) => {
        const next = { ...current };
        delete next.cache;
        return next;
      });
      if (selected === "upstash-redis") setSelected(null);
      setChangeMessage("Removed Upstash Redis cache shield.");
    } else {
      setSelection((current) => ({ ...current, cache: "upstash-redis" }));
      setChangeMessage("Added Upstash Redis cache shield.");
    }
  }

  function toggleQueueOffload() {
    if (asyncQueueOffload) {
      setAssumptions({ ...assumptions, asyncQueueOffload: false });
      setChangeMessage("Disabled async queue offload.");
    } else {
      if (selection.background_jobs === undefined) {
        setSelection((current) => ({ ...current, background_jobs: "inngest-free" }));
      }
      setAssumptions({ ...assumptions, asyncQueueOffload: true });
      setChangeMessage("Enabled async queue offload.");
    }
  }

  function toggleLlmFailover() {
    const next = !llmFailoverEnabled;
    setAssumptions({ ...assumptions, llmFailoverEnabled: next });
    setChangeMessage(next ? "Enabled LLM RPM failover." : "Disabled LLM RPM failover.");
  }

  function adoptSpeedrun(nextSelection: StackSelection, label: string) {
    setSelection(nextSelection);
    setSelected(null);
    setTab("simulator");
    setChangeMessage(`Adopted ${label} stack.`);
  }

  async function copyBlueprintLink(slug: string) {
    try {
      await navigator.clipboard.writeText(new URL(`/b/${slug}`, window.location.origin).href);
      setShareMessage("Link copied.");
    } catch {
      setShareMessage("Copy the blueprint link from your address bar.");
    }
  }

  async function copyReadmeBadge(slug: string) {
    try {
      const origin = window.location.origin;
      const snippet = `[![0break Autopsy](${origin}/api/og/${encodeURIComponent(slug)})](${origin}/b/${encodeURIComponent(slug)})`;
      await navigator.clipboard.writeText(snippet);
      setShareMessage("README badge copied.");
    } catch {
      setShareMessage("Copy failed; use /api/og/" + slug);
    }
  }

  async function saveManualShareLink() {
    if (savingBlueprint) return;
    setSavingBlueprint(true);
    setShareMessage("");
    try {
      const response = await fetch("/api/blueprints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec: { ...spec, workload: { ...spec.workload, initialMau: mau } }, selection }),
      });
      const body: { slug?: unknown; message?: unknown } | null = await response.json().catch(() => null);
      if (response.ok && typeof body?.slug === "string" && SAVED_BLUEPRINT_SLUG.test(body.slug)) {
        router.push(`/b/${body.slug}`);
        return;
      }
      setShareMessage(typeof body?.message === "string" ? body.message : "Save unavailable right now.");
    } catch {
      setShareMessage("Could not save blueprint link.");
    } finally {
      setSavingBlueprint(false);
    }
  }

  async function submitToArena(slug: string) {
    if (savingBlueprint) return;
    setSavingBlueprint(true);
    setShareMessage("");
    try {
      const response = await fetch(`/api/blueprints/${encodeURIComponent(slug)}/submit`, { method: "POST" });
      setShareMessage(response.ok ? "Submitted for Arena review." : "Submission unavailable right now.");
    } catch {
      setShareMessage("Could not submit blueprint.");
    } finally {
      setSavingBlueprint(false);
    }
  }

  return (
    <main className="workspace content-width">
      <header className="workspace-heading">
        <div>
          <span className="eyebrow">{presetSelection ? "Preset blueprint" : savedBlueprint ? "Saved blueprint" : "Manual mode"}</span>
          <h1>{spec.projectName}</h1>
        </div>
        <div className="workspace-actions" role="group" aria-label="Blueprint actions">
          {presetSelection && (
            <>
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
                setChaosPlaying(false);
                setChaosSecond(0);
                setChangeMessage("Preset reset.");
              }}>Reset preset</button>
            </>
          )}
          {savedBlueprint && (
            <>
              <button className="button button-outline" type="button" onClick={() => { void copyBlueprintLink(savedBlueprint.slug); }}>
                Copy saved link
              </button>
              <button className="button button-outline" type="button" disabled={savingBlueprint} onClick={() => { void submitToArena(savedBlueprint.slug); }}>
                Submit to Arena
              </button>
            </>
          )}
          {(presetSelection || savedBlueprint) && (
            <button
              className="button button-outline"
              type="button"
              onClick={() => {
                const targetSlug = savedBlueprint?.slug ?? spec.slugSuggestion;
                void copyReadmeBadge(targetSlug);
              }}
            >
              Copy README badge
            </button>
          )}
          {!presetSelection && (
            <button
              className="button button-outline"
              type="button"
              aria-haspopup="dialog"
              onClick={() => setWorkloadOpen(true)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" /> Edit workload
            </button>
          )}
          {!presetSelection && !savedBlueprint && (
            <button className="button button-outline" type="button" disabled={savingBlueprint} onClick={() => { void saveManualShareLink(); }}>
              {savingBlueprint ? "Saving…" : "Save share link"}
            </button>
          )}
          <StarterPackExport spec={spec} selection={selection} simulation={model} assumptions={assumptions} />
          <span className={shareMessage ? "workspace-footnote" : "sr-only"} role="status">{shareMessage}</span>
        </div>
      </header>
      {!presetSelection && (
        <ManualSettings
          spec={spec}
          open={workloadOpen}
          onClose={() => setWorkloadOpen(false)}
          onApply={applySettings}
        />
      )}
      <nav className="workbench-tabs" aria-label="Analysis views">
        <button type="button" aria-current={tab === "simulator" ? "page" : undefined} onClick={() => { setChaosPlaying(false); setTab("simulator"); }}>
          <Gauge size={15} aria-hidden="true" /> Simulator
        </button>
        <button type="button" aria-current={tab === "chaos" ? "page" : undefined} onClick={() => setTab("chaos")}>
          <Flame size={15} aria-hidden="true" /> Chaos replay
        </button>
        <button type="button" aria-current={tab === "sleep" ? "page" : undefined} onClick={() => { setChaosPlaying(false); setTab("sleep"); }}>
          <Moon size={15} aria-hidden="true" /> Sleep test
        </button>
        <button type="button" aria-current={tab === "speedrun" ? "page" : undefined} onClick={() => { setChaosPlaying(false); setTab("speedrun"); }}>
          <Trophy size={15} aria-hidden="true" /> $0 Speedrun &amp; duel
        </button>
      </nav>

      {notices.length > 0 && <ul className="workspace-notices">
        {notices.map((notice) => <li data-severity={notice.severity} key={notice.code}>{notice.message}</li>)}
      </ul>}
      {driftEntries.length > 0 && (
        <div className="budget-warning" role="status">
          <div>
            <strong>Rug-Pull Radar alert</strong>
            <p>
              Since this blueprint was saved, {driftEntries.map((entry) => entry.title).join("; ")}.{" "}
              <Link href="/radar" className="text-link">View changelog</Link>
            </p>
          </div>
        </div>
      )}
      {tab === "simulator" && failsAtMinimum && (
        <div className="budget-warning" role="status">
          <div><strong>Not viable at $0</strong>{baselineCost !== null && <> · Modeled monthly cost at {MIN_MAU} MAU {costFormat.format(baselineCost)}</>}
            <p>{first && failureReason(first)}</p>
          </div>
          {budgetSwap && <button className="button button-outline" type="button" onClick={() => swap(budgetSwap.layer, budgetSwap.to)}>
            Try {PROVIDERS[budgetSwap.to].name} <span aria-hidden>↗</span>
          </button>}
        </div>
      )}

      {(tab === "simulator" || tab === "chaos") && (
        <div className="workspace-grid">
          <div className="architecture">
            <div className="canvas-shell">
              {tab === "simulator" ? (
                <TrafficControls mau={mau} mode={mode} onMauChange={setMau} onModeChange={setMode} />
              ) : (
                <ChaosControls
                  scenarioId={chaosScenario}
                  intensity={chaosIntensity}
                  second={chaosSecond}
                  playing={chaosPlaying}
                  tick={currentChaosTick}
                  onScenarioChange={(nextScenario) => {
                    setChaosScenario(nextScenario);
                    setChaosSecond(0);
                    setChaosPlaying(false);
                  }}
                  onIntensityChange={(nextIntensity) => {
                    setChaosIntensity(nextIntensity);
                    setChaosSecond(0);
                    setChaosPlaying(false);
                  }}
                  onSecondChange={(nextSecond) => {
                    setChaosPlaying(false);
                    setChaosSecond(nextSecond);
                  }}
                  onTogglePlay={() => {
                    if (!chaosPlaying && chaosSecond >= chaosDuration) setChaosSecond(0);
                    setChaosPlaying((prev) => !prev);
                  }}
                  onReset={() => {
                    setChaosPlaying(false);
                    setChaosSecond(0);
                  }}
                />
              )}
              <div className="architecture-heading canvas-bar">
                <h2>Architecture</h2>
                <div className="architecture-meta">
                  <span>{model.nodes.length} {model.nodes.length === 1 ? "provider" : "providers"}</span>
                  {model.nodes.length > 0 && <span className="architecture-swap-hint">Click any node to swap</span>}
                  <button type="button" className={`cache-toggle ${hasCache ? "intensity-active" : ""}`} onClick={toggleCacheShield}>
                    {hasCache ? "Remove Redis cache" : "+ Cache shield"}
                  </button>
                  <button type="button" className={`cache-toggle ${asyncQueueOffload ? "intensity-active" : ""}`} onClick={toggleQueueOffload}>
                    {asyncQueueOffload ? "Queue offload on" : "+ Queue offload"}
                  </button>
                  {selection.ai_llm !== undefined && (
                    <button type="button" className={`cache-toggle ${llmFailoverEnabled ? "intensity-active" : ""}`} onClick={toggleLlmFailover}>
                      {llmFailoverEnabled ? "LLM failover on" : "+ LLM failover"}
                    </button>
                  )}
                </div>
              </div>
              <ArchitectureGraph
                nodes={model.nodes}
                chaosTick={tab === "chaos" ? currentChaosTick : null}
                chaosPlaying={tab === "chaos" && chaosPlaying}
                asyncQueueOffload={asyncQueueOffload}
                llmFailoverEnabled={llmFailoverEnabled}
                selected={selected}
                onSelect={setSelected}
              />
            </div>
            {tab === "simulator" && (
              <>
                <VerdictSummaryBanner selection={selection} spec={spec} mode={mode} assumptions={assumptions} />
                <PlaybookPanels selection={selection} spec={spec} mode={mode} assumptions={assumptions} onSwap={swap} />
              </>
            )}
          </div>
          <div className="workspace-sidebar">
            {inspected && <ProviderInspector key={inspected.providerId} node={inspected} spec={spec} selection={selection}
              model={model} assumptions={assumptions} onSwap={swap} onClose={() => {
                setSelected(null);
                document.getElementById(`provider-${inspected.providerId}`)?.focus();
              }} />}
            {tab === "chaos" ? (
              <ChaosTicker simulation={chaosSim} second={chaosSecond} playing={chaosPlaying} />
            ) : (
              <>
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
                <CostCliffChart
                  selection={selection}
                  spec={spec}
                  mode={mode}
                  currentMau={mau}
                  firstBreakingMau={first?.breakingMau}
                  assumptions={assumptions}
                  onSelectMau={setMau}
                />
              </>
            )}
          </div>
        </div>
      )}

      {tab === "sleep" && (
        <SleepTestPanel selection={selection} spec={spec} assumptions={assumptions} />
      )}

      {tab === "speedrun" && (
        <SpeedrunDuel
          selection={selection}
          spec={spec}
          mau={mau}
          mode={mode}
          assumptions={assumptions}
          onAdoptStack={adoptSpeedrun}
        />
      )}

      <p className="sr-only" role="status">{changeMessage}</p>
      <p className="workspace-footnote">Model range {numberFormat.format(MIN_MAU)}–{numberFormat.format(MAX_MAU)} monthly active users. Breakpoints use the catalog limits and the selected workload.</p>
    </main>
  );
}
