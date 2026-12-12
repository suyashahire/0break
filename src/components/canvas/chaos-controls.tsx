import { Pause, Play, RotateCcw } from "lucide-react";
import {
  CHAOS_SCENARIO_META, CHAOS_SCENARIOS, type ChaosScenarioId, type ChaosSimulationResult, type ChaosTick,
} from "@/lib/simulator/chaos";
import { chaosStateTone, numberFormat } from "./presentation";

export type ChaosIntensity = 1 | 5 | 20;
const INTENSITY_OPTIONS: readonly ChaosIntensity[] = [1, 5, 20];

interface ChaosControlsProps {
  scenarioId: ChaosScenarioId;
  intensity: ChaosIntensity;
  second: number;
  playing: boolean;
  tick: ChaosTick;
  onScenarioChange: (scenario: ChaosScenarioId) => void;
  onIntensityChange: (intensity: ChaosIntensity) => void;
  onSecondChange: (second: number) => void;
  onTogglePlay: () => void;
  onReset: () => void;
}

export function ChaosControls({
  scenarioId, intensity, second, playing, tick, onScenarioChange, onIntensityChange, onSecondChange, onTogglePlay, onReset,
}: ChaosControlsProps) {
  const scenario = CHAOS_SCENARIO_META[scenarioId];

  return (
    <section className="canvas-dock chaos-controls" aria-label="Launch chaos replay controls">
      <fieldset className="mode-selector">
        <legend>Disaster scenario &amp; burst scale</legend>
        <div>
          {CHAOS_SCENARIOS.map((id) => (
            <label key={id}>
              <input type="radio" name="chaos-scenario" checked={scenarioId === id} onChange={() => onScenarioChange(id)} />
              <span>{CHAOS_SCENARIO_META[id].label}</span>
            </label>
          ))}
          <span className="intensity-group" role="group" aria-label="Burst intensity multiplier">
            {INTENSITY_OPTIONS.map((scale) => (
              <button
                key={scale}
                type="button"
                className={intensity === scale ? "intensity-active" : undefined}
                onClick={() => onIntensityChange(scale)}
              >
                {scale}x
              </button>
            ))}
          </span>
        </div>
        <p className="chaos-summary">{scenario.summary}</p>
      </fieldset>
      <div className="chaos-playback">
        <div className="chaos-playback-header">
          <div className="chaos-buttons">
            <button type="button" className="button button-primary" onClick={onTogglePlay}>
              {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {playing ? "Pause" : second >= scenario.durationSeconds ? "Replay" : "Simulate launch"}
            </button>
            <button type="button" className="button button-outline" onClick={onReset} aria-label="Reset replay">
              <RotateCcw size={15} aria-hidden="true" />
            </button>
          </div>
          <output className="chaos-clock">
            00:{String(second).padStart(2, "0")} <span>/ 00:{scenario.durationSeconds}</span>
          </output>
        </div>
        <input
          aria-label="Replay timeline second"
          type="range"
          min={0}
          max={scenario.durationSeconds}
          step={1}
          value={second}
          onChange={(event) => onSecondChange(Number(event.currentTarget.value))}
        />
        <div className="chaos-telemetry">
          <span>Incoming <strong>{numberFormat.format(tick.incomingRps)} req/s</strong></span>
          <span>Served <strong>{numberFormat.format(tick.servedRps)} req/s</strong></span>
          <span className={tick.blockedRps > 0 ? "telemetry-broken" : undefined}>
            Blocked <strong>{numberFormat.format(tick.blockedRps)} req/s</strong>
          </span>
        </div>
      </div>
    </section>
  );
}

export function ChaosTicker({
  simulation, second, playing,
}: {
  simulation: ChaosSimulationResult;
  second: number;
  playing: boolean;
}) {
  const visibleEvents = simulation.events.filter((event) => event.second <= second);
  const prePlay = second === 0 && !playing;
  const headline = prePlay
    ? "Ready to launch"
    : simulation.survivedFullReplay
      ? "Survived 30s burst"
      : `First break at 00:${String(simulation.firstFailureSecond ?? 0).padStart(2, "0")}`;

  return (
    <aside className="side-panel" aria-label="Live chaos event log">
      <div className="field-caption">Launch telemetry</div>
      <h2>{headline}</h2>
      <p>Peak burst {numberFormat.format(simulation.peakIncomingRps)} req/s · {simulation.scenario.label}</p>
      <div className="findings-section">
        <h3>Event feed</h3>
        {visibleEvents.length === 0 ? (
          <p>Press Simulate launch or scrub forward to inspect bottleneck cascades.</p>
        ) : (
          <ol className="chaos-events">
            {visibleEvents.map((event, index) => (
              <li key={`${event.second}-${event.providerId}-${index}`} data-tone={chaosStateTone(event.state)}>
                <span className="chaos-event-time">00:{String(event.second).padStart(2, "0")}</span>
                <span>{event.message}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
