"use client";

import { ArrowRightLeft, ShieldCheck, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { PROVIDERS } from "@/lib/registry/providers";
import type { Layer } from "@/lib/registry/types";
import { simulate, type SimulationMode } from "@/lib/simulator/simulate";
import { buildPopularDefaultSelection } from "@/lib/solver/diagnosis";
import { solveSpeedrun, type SpeedrunWinner } from "@/lib/solver/speedrun";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import {
  breakpointText, costFormat, failureReason, LAYER_LABELS, numberFormat, STATUS_LABELS,
} from "./presentation";

interface SpeedrunDuelProps {
  selection: StackSelection;
  spec: WorkloadSpec;
  mau: number;
  mode: SimulationMode;
  assumptions?: Partial<SimulationAssumptions>;
  onAdoptStack: (nextSelection: StackSelection, label: string) => void;
}

type DuelChallengerId = SpeedrunWinner["category"] | "popular_default";

const WINNER_LABELS: Record<SpeedrunWinner["category"], { title: string; subtitle: string }> = {
  max_runway: { title: "Max $0 runway", subtitle: "All eligible free tiers (card allowed)" },
  no_card: { title: "No-card speedrun", subtitle: "Zero credit card required" },
  low_lock_in: { title: "Low lock-in", subtitle: "Highest core portability without sacrificing runway" },
};

function matchesSelection(a: StackSelection, b: StackSelection): boolean {
  const keysA = Object.keys(a).filter((key) => a[key as Layer] !== undefined);
  const keysB = Object.keys(b).filter((key) => b[key as Layer] !== undefined);
  return keysA.length === keysB.length && keysA.every((key) => a[key as Layer] === b[key as Layer]);
}

export function SpeedrunDuel({ selection, spec, mau, mode, assumptions, onAdoptStack }: SpeedrunDuelProps) {
  const speedrun = useMemo(() => solveSpeedrun(spec, mode, assumptions), [spec, mode, assumptions]);
  const popularSelection = useMemo(() => buildPopularDefaultSelection(spec), [spec]);
  const winners = [speedrun.maxRunway, speedrun.noCard, speedrun.lowLockIn] as const;
  const [challengerId, setChallengerId] = useState<DuelChallengerId>("popular_default");

  const challengerSelection = challengerId === "popular_default"
    ? popularSelection
    : (winners.find((item) => item.category === challengerId)?.selection ?? speedrun.maxRunway.selection);
  const challengerTitle = challengerId === "popular_default"
    ? "Popular default (Vercel + Supabase)"
    : WINNER_LABELS[challengerId].title;

  const currentSim = useMemo(
    () => simulate(selection, spec, mau, mode, assumptions),
    [selection, spec, mau, mode, assumptions],
  );
  const challengerSim = useMemo(
    () => simulate(challengerSelection, spec, mau, mode, assumptions),
    [challengerSelection, spec, mau, mode, assumptions],
  );

  const currentBreak = currentSim.firstNodeToBreak?.breakingMau ?? null;
  const challengerBreak = challengerSim.firstNodeToBreak?.breakingMau ?? null;
  const delta = currentBreak !== null && challengerBreak !== null ? challengerBreak - currentBreak : null;

  const allLayers = Array.from(
    new Set([...Object.keys(selection), ...Object.keys(challengerSelection)]),
  ) as Layer[];

  return (
    <section className="speedrun-panel" aria-label="Zero-dollar speedrun and stack duel">
      <div className="speedrun-cards">
        {winners.map((winner) => {
          const meta = WINNER_LABELS[winner.category];
          const active = winner.category === challengerId;
          const isCurrent = matchesSelection(selection, winner.selection);
          const gain = currentBreak !== null && winner.breakingMau !== null
            ? winner.breakingMau - currentBreak
            : null;
          return (
            <article key={winner.category} className={`side-panel speedrun-card ${active ? "speedrun-active" : ""}`}>
              <div className="speedrun-card-head">
                <div>
                  <span className="eyebrow">{meta.title}</span>
                  <h3>{breakpointText(winner.breakingMau)}</h3>
                </div>
                <Trophy size={18} aria-hidden="true" className="speedrun-trophy" />
              </div>
              <p>{meta.subtitle}</p>
              <div className="speedrun-badges">
                {isCurrent && <span className="status status-ok"><i /> Active stack</span>}
                {winner.usedCacheShield && <span className="status status-ok"><i /> Cache shield</span>}
                <span className="overage-label">Portability {winner.averageEscapeScore.toFixed(1)}/3</span>
                {gain !== null && gain !== 0 && (
                  <b className={gain > 0 ? "positive" : "negative"}>
                    {gain > 0 ? "+" : ""}{numberFormat.format(gain)} MAU vs yours
                  </b>
                )}
              </div>
              <ul className="speedrun-stack-list">
                {winner.simulation.nodes.map((node) => (
                  <li key={node.providerId}>
                    <span>{node.layers.map((layer) => LAYER_LABELS[layer]).join(" + ")}</span>
                    <strong>{PROVIDERS[node.providerId].name}</strong>
                  </li>
                ))}
              </ul>
              <div className="speedrun-card-actions">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setChallengerId(winner.category)}
                >
                  <ArrowRightLeft size={14} aria-hidden="true" /> {active ? "In duel" : "Compare"}
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={isCurrent}
                  onClick={() => onAdoptStack(winner.selection, meta.title)}
                >
                  <ShieldCheck size={14} aria-hidden="true" /> {isCurrent ? "Active" : "Adopt"}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="side-panel duel-panel">
        <div className="duel-header">
          <div>
            <span className="eyebrow">Side-by-side stack duel at {numberFormat.format(mau)} MAU</span>
            <h3>Your current stack vs. {challengerTitle}</h3>
          </div>
          <div className="duel-controls">
            <button
              type="button"
              className={`cache-toggle ${challengerId === "popular_default" ? "intensity-active" : ""}`}
              onClick={() => setChallengerId("popular_default")}
            >
              Duel vs. Popular Default
            </button>
            {delta !== null && (
              <strong className={`duel-delta ${delta <= 0 ? "positive" : "negative"}`}>
                {delta <= 0
                  ? `Yours +${numberFormat.format(Math.abs(delta))} MAU`
                  : `Challenger +${numberFormat.format(delta)} MAU`}
              </strong>
            )}
          </div>
        </div>

        <div className="duel-columns">
          <div className="duel-col">
            <span className="field-caption">Stack A · Current</span>
            <strong>{breakpointText(currentBreak)}</strong>
            <p>{currentSim.firstNodeToBreak ? `${PROVIDERS[currentSim.firstNodeToBreak.providerId].name} (${failureReason(currentSim.firstNodeToBreak)})` : "No bottleneck"}</p>
            <span className="overage-label">
              Upgrade cost at {numberFormat.format(mau)} MAU:{" "}
              {currentSim.paidUpgradeMonthlyUsd !== null ? costFormat.format(currentSim.paidUpgradeMonthlyUsd) : "Unknown"}
            </span>
          </div>
          <div className="duel-col duel-col-challenger">
            <span className="field-caption">Stack B · {challengerTitle}</span>
            <strong>{breakpointText(challengerBreak)}</strong>
            <p>{challengerSim.firstNodeToBreak ? `${PROVIDERS[challengerSim.firstNodeToBreak.providerId].name} (${failureReason(challengerSim.firstNodeToBreak)})` : "No bottleneck"}</p>
            <span className="overage-label">
              Upgrade cost at {numberFormat.format(mau)} MAU:{" "}
              {challengerSim.paidUpgradeMonthlyUsd !== null ? costFormat.format(challengerSim.paidUpgradeMonthlyUsd) : "Unknown"}
            </span>
          </div>
        </div>

        <div className="duel-diff-list">
          {allLayers.map((layer) => {
            const leftId = selection[layer];
            const rightId = challengerSelection[layer];
            const leftNode = leftId ? currentSim.nodes.find((n) => n.providerId === leftId) : undefined;
            const rightNode = rightId ? challengerSim.nodes.find((n) => n.providerId === rightId) : undefined;
            return (
              <div key={layer} className="duel-diff-row">
                <span className="duel-layer">{LAYER_LABELS[layer]}</span>
                <span className="duel-cell">
                  {leftId ? PROVIDERS[leftId].name : "—"}
                  {leftNode && <em className={`status status-${leftNode.status}`}>{STATUS_LABELS[leftNode.status]}</em>}
                </span>
                <span className="duel-cell">
                  {rightId ? PROVIDERS[rightId].name : "—"}
                  {rightNode && <em className={`status status-${rightNode.status}`}>{STATUS_LABELS[rightNode.status]}</em>}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
