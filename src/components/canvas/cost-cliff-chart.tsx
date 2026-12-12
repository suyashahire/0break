"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_UNIT_ECONOMICS,
  evaluateUnitEconomicsCurve,
  type PaymentProcessor,
  type UnitEconomicsInput,
} from "@/lib/simulator/economics";
import { simulate, type SimulationMode } from "@/lib/simulator/simulate";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import { MAX_MAU } from "@/lib/workspace/intake";
import { costFormat, numberFormat } from "./presentation";

interface CostCliffChartProps {
  selection: StackSelection;
  spec: WorkloadSpec;
  mode: SimulationMode;
  currentMau: number;
  firstBreakingMau?: number | null;
  assumptions?: Partial<SimulationAssumptions>;
  onSelectMau: (mau: number) => void;
}

function buildSamplePoints(maxMau: number): number[] {
  if (maxMau <= 100_000) {
    return [100, 500, 1_000, 2_500, 5_000, 10_000, 20_000, 35_000, 50_000, 75_000, 100_000];
  }
  const points = [100, 5_000, 25_000, 50_000, 100_000];
  const step = Math.round((maxMau - 100_000) / 5);
  for (let i = 1; i <= 5; i += 1) {
    points.push(i === 5 ? maxMau : 100_000 + step * i);
  }
  return points;
}

export function CostCliffChart({
  selection, spec, mode, currentMau, firstBreakingMau, assumptions, onSelectMau,
}: CostCliffChartProps) {
  const [showEconomics, setShowEconomics] = useState(false);
  const [economics, setEconomics] = useState<UnitEconomicsInput>(DEFAULT_UNIT_ECONOMICS);

  const chartMaxMau = firstBreakingMau && firstBreakingMau > 100_000
    ? Math.min(1_000_000, Math.ceil((firstBreakingMau * 1.45) / 10_000) * 10_000)
    : 100_000;

  const points = useMemo(() => buildSamplePoints(chartMaxMau).map((mau) => {
    const sim = simulate(selection, spec, mau, mode, assumptions);
    return {
      mau,
      usd: sim.paidUpgradeMonthlyUsd,
      brokenCount: sim.nodes.filter((node) => node.status === "broken").length,
    };
  }), [selection, spec, mode, assumptions, chartMaxMau]);

  const known = points.filter((point): point is { mau: number; usd: number; brokenCount: number } => point.usd !== null);

  const economicsCurve = useMemo(() => {
    if (!showEconomics || known.length < 2) return null;
    return evaluateUnitEconomicsCurve(
      selection,
      spec,
      mode,
      assumptions,
      economics,
      known.map((point) => point.mau),
    );
  }, [showEconomics, known, selection, spec, mode, assumptions, economics]);

  if (known.length < 2) {
    return (
      <section className="side-panel cost-cliff-panel" aria-label="Paid upgrade cliff">
        <div className="field-caption">$0 → $$$ Cost cliff</div>
        <p>One or more broken layers use custom enterprise pricing with no published self-serve rate.</p>
      </section>
    );
  }

  const maxUsd = Math.max(
    25,
    ...known.map((point) => point.usd),
    ...(economicsCurve ? economicsCurve.points.map((point) => point.netRevenueUsd) : []),
  );
  const width = 320;
  const height = 112;
  const padX = 10;
  const padY = 12;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const toX = (mau: number) => padX + ((mau - 100) / (chartMaxMau - 100)) * innerW;
  const toY = (usd: number) => padY + innerH - (usd / maxUsd) * innerH;
  const polyline = known.map((point) => `${toX(point.mau).toFixed(1)},${toY(point.usd).toFixed(1)}`).join(" ");
  const revenuePolyline = economicsCurve
    ? economicsCurve.points.map((point) => `${toX(point.mau).toFixed(1)},${toY(point.netRevenueUsd).toFixed(1)}`).join(" ")
    : "";
  const currentX = toX(Math.min(chartMaxMau, Math.max(100, currentMau)));
  const maxPoint = known[known.length - 1];
  const maxEconPoint = economicsCurve?.points[economicsCurve.points.length - 1];

  return (
    <section className="side-panel cost-cliff-panel" aria-label="Paid upgrade cost cliff">
      <div className="cost-cliff-header">
        <div>
          <div className="field-caption">$0 → $$$ Cost cliff</div>
          <strong>{costFormat.format(maxPoint.usd)}/mo at {numberFormat.format(chartMaxMau)} MAU</strong>
        </div>
        <button
          type="button"
          className={`button cache-toggle ${showEconomics ? "button-primary" : ""}`}
          aria-pressed={showEconomics}
          onClick={() => setShowEconomics((open) => !open)}
        >
          {showEconomics ? "Hide economics" : "Startup unit economics"}
        </button>
      </div>

      {showEconomics && (
        <div className="economics-controls">
          <label className="economics-field">
            <span>Price ($/mo)</span>
            <input
              type="number"
              min={1}
              max={9999}
              value={economics.monthlyPriceUsd}
              onChange={(event) => setEconomics((prev) => ({
                ...prev,
                monthlyPriceUsd: Math.max(0, Number(event.target.value) || 0),
              }))}
            />
          </label>
          <label className="economics-field">
            <span>Paid %</span>
            <input
              type="number"
              min={0.1}
              max={100}
              step={0.5}
              value={economics.paidConversionPct}
              onChange={(event) => setEconomics((prev) => ({
                ...prev,
                paidConversionPct: Math.min(100, Math.max(0, Number(event.target.value) || 0)),
              }))}
            />
          </label>
          <label className="economics-field">
            <span>Fees</span>
            <select
              value={economics.processor}
              onChange={(event) => setEconomics((prev) => ({
                ...prev,
                processor: event.target.value as PaymentProcessor,
              }))}
            >
              <option value="stripe">Stripe</option>
              <option value="mor">MoR 5%</option>
            </select>
          </label>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="cost-cliff-svg" role="img" aria-label={`Projected monthly upgrade cost from 100 to ${numberFormat.format(chartMaxMau)} MAU`}>
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#343d31" strokeWidth={1} />
        <line x1={currentX} y1={padY} x2={currentX} y2={height - padY} stroke="#c7f680" strokeDasharray="3 3" strokeOpacity={0.6} />
        {economicsCurve && (
          <polyline fill="none" stroke="#34d399" strokeWidth={2} strokeDasharray="4 2" points={revenuePolyline} />
        )}
        <polyline fill="none" stroke="#f4ce80" strokeWidth={2} points={polyline} />
        {known.map((point) => (
          <circle
            key={point.mau}
            cx={toX(point.mau)}
            cy={toY(point.usd)}
            r={point.brokenCount > 0 ? 3.5 : 2.5}
            fill={point.brokenCount > 0 ? "#f69f96" : "#c7f680"}
            className="cost-cliff-dot"
            onClick={() => onSelectMau(Math.min(MAX_MAU, point.mau))}
          >
            <title>{`${numberFormat.format(point.mau)} MAU: ${costFormat.format(point.usd)}/mo`}</title>
          </circle>
        ))}
      </svg>

      {economicsCurve && maxEconPoint && (
        <div className="economics-summary">
          <div className="economics-legend">
            <span className="legend-cost">Infra cost</span>
            <span className="legend-revenue">Net revenue ({costFormat.format(maxEconPoint.netRevenueUsd)})</span>
          </div>
          {economicsCurve.firstLossMau !== null ? (
            <strong className="economics-loss">
              Cash-flow negative at {numberFormat.format(economicsCurve.firstLossMau)} MAU
            </strong>
          ) : (
            <strong className="economics-profit">
              Net positive (+{costFormat.format(maxEconPoint.netProfitUsd)}/mo at {numberFormat.format(chartMaxMau)} MAU)
            </strong>
          )}
        </div>
      )}

      <div className="cost-cliff-scale">
        <span>100 MAU</span>
        <span>Click any dot to jump</span>
        <span>{numberFormat.format(chartMaxMau)} MAU</span>
      </div>
    </section>
  );
}
