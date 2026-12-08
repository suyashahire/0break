import { SIMULATION_MODES, type SimulationMode } from "@/lib/simulator/simulate";
import { MAX_MAU, MIN_MAU } from "@/lib/workspace/intake";
import { MODE_LABELS, numberFormat } from "./presentation";

interface TrafficControlsProps {
  mode: SimulationMode;
  mau: number;
  onModeChange: (mode: SimulationMode) => void;
  onMauChange: (mau: number) => void;
}

export function TrafficControls({ mode, mau, onModeChange, onMauChange }: TrafficControlsProps) {
  return (
    <section className="traffic-controls" aria-label="Simulation controls">
      <fieldset className="mode-selector">
        <legend>Simulation mode</legend>
        <div>
          {SIMULATION_MODES.map((item) => (
            <label key={item}>
              <input type="radio" name="simulation-mode" checked={mode === item} onChange={() => onModeChange(item)} />
              <span>{MODE_LABELS[item]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="traffic-slider">
        <label htmlFor="traffic">Monthly active users</label>
        <output htmlFor="traffic">{numberFormat.format(mau)} <span>MAU</span></output>
        <input id="traffic" type="range" min={MIN_MAU} max={MAX_MAU} step={1} value={mau}
          onChange={(event) => onMauChange(Number(event.currentTarget.value))} />
        <form onSubmit={(event) => {
          event.preventDefault();
          const count = Number(new FormData(event.currentTarget).get("mau"));
          if (Number.isSafeInteger(count) && count >= MIN_MAU && count <= MAX_MAU) onMauChange(count);
        }} className="exact-traffic">
          <input aria-label="Set an exact monthly active user count" name="mau" type="number"
            placeholder="Exact MAU" min={MIN_MAU} max={MAX_MAU} required />
          <button type="submit">Set</button>
        </form>
      </div>
    </section>
  );
}
