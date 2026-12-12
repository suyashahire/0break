import { PROVIDERS } from "../registry/providers";
import { MAX_BREAKING_MAU, simulate, type SimulationMode, type SimulationResult } from "../simulator/simulate";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";
import { eligibleProvidersForLayer, resolveLayers } from "./layers";
import { solve } from "./solve";

export interface SpeedrunWinner {
  readonly category: "max_runway" | "no_card" | "low_lock_in";
  readonly selection: StackSelection;
  readonly simulation: SimulationResult;
  readonly breakingMau: number | null;
  readonly baselineBreakingMau: number | null;
  readonly breakingMauGain: number | null;
  readonly usedCacheShield: boolean;
  readonly averageEscapeScore: number;
}

export interface SpeedrunResult {
  readonly baselineSelection: StackSelection;
  readonly baselineBreakingMau: number | null;
  readonly maxRunway: SpeedrunWinner;
  readonly noCard: SpeedrunWinner;
  readonly lowLockIn: SpeedrunWinner;
}

const escapeScoreValue = { high: 3, medium: 2, low: 1 } as const;

interface EvaluatedCandidate {
  selection: StackSelection;
  simulation: SimulationResult;
  breakingMau: number | null;
  migrationScore: number;
  averageEscapeScore: number;
}

function buildSelections(spec: WorkloadSpec, includeCache: boolean): StackSelection[] {
  let selections: StackSelection[] = [{}];
  for (const layer of resolveLayers(spec, { includeCache })) {
    const eligible = eligibleProvidersForLayer(layer, spec);
    if (eligible.length === 0) continue;
    const next = selections.flatMap((selection) => eligible
      .filter((provider) => provider.id !== "better-auth" || selection.database !== undefined)
      .map((provider) => ({ ...selection, [layer]: provider.id })));
    if (next.length > 0) selections = next;
  }
  return selections;
}

function evaluateCandidates(
  spec: WorkloadSpec,
  mode: SimulationMode,
  assumptions: Partial<SimulationAssumptions>,
): EvaluatedCandidate[] {
  const mau = Math.max(100, spec.workload.initialMau);
  const rawSelections = [
    ...buildSelections(spec, false),
    ...buildSelections(spec, true),
  ];

  return rawSelections.map((selection) => {
    const simulation = simulate(selection, spec, mau, mode, assumptions);
    // Exclude optional cache from average escape score so bolting on Redis cannot inflate portability.
    const coreNodes = simulation.nodes.filter((node) => !node.layers.every((layer) => layer === "cache"));
    const scoredNodes = coreNodes.length > 0 ? coreNodes : simulation.nodes;
    const migrationScore = scoredNodes.reduce(
      (score, { providerId }) => score + escapeScoreValue[PROVIDERS[providerId].escapeHatchScore],
      0,
    );
    return {
      selection,
      simulation,
      breakingMau: simulation.firstNodeToBreak?.breakingMau ?? null,
      migrationScore,
      averageEscapeScore: scoredNodes.length > 0 ? migrationScore / scoredNodes.length : 0,
    };
  });
}

function runwayRank(mau: number | null): number {
  return mau ?? MAX_BREAKING_MAU + 1;
}

function toWinner(
  category: SpeedrunWinner["category"],
  candidate: EvaluatedCandidate,
  baselineBreakingMau: number | null,
): SpeedrunWinner {
  const breakingMauGain = baselineBreakingMau !== null && candidate.breakingMau !== null
    ? candidate.breakingMau - baselineBreakingMau
    : null;
  return {
    category,
    selection: candidate.selection,
    simulation: candidate.simulation,
    breakingMau: candidate.breakingMau,
    baselineBreakingMau,
    breakingMauGain,
    usedCacheShield: candidate.selection.cache !== undefined,
    averageEscapeScore: candidate.averageEscapeScore,
  };
}

export function solveSpeedrun(
  spec: WorkloadSpec,
  mode: SimulationMode = "steady",
  assumptions: Partial<SimulationAssumptions> = {},
): SpeedrunResult {
  const baseline = solve({ ...spec, budgetMode: "zero" }, mode, assumptions);
  const baselineBreakingMau = baseline.simulation.firstNodeToBreak?.breakingMau ?? null;

  const cardAllowedSpec: WorkloadSpec = { ...spec, budgetMode: "zero", noCreditCard: false };
  const cardCandidates = evaluateCandidates(cardAllowedSpec, mode, assumptions);
  cardCandidates.sort((a, b) =>
    runwayRank(b.breakingMau) - runwayRank(a.breakingMau)
    || b.migrationScore - a.migrationScore
    || a.simulation.nodes.length - b.simulation.nodes.length);

  const noCardSpec: WorkloadSpec = { ...spec, budgetMode: "zero", noCreditCard: true };
  const noCardCandidates = evaluateCandidates(noCardSpec, mode, assumptions);
  noCardCandidates.sort((a, b) =>
    runwayRank(b.breakingMau) - runwayRank(a.breakingMau)
    || b.migrationScore - a.migrationScore
    || a.simulation.nodes.length - b.simulation.nodes.length);

  const portabilityPool = evaluateCandidates({ ...spec, budgetMode: "zero" }, mode, assumptions);
  portabilityPool.sort((a, b) =>
    b.averageEscapeScore - a.averageEscapeScore
    || runwayRank(b.breakingMau) - runwayRank(a.breakingMau)
    || a.simulation.nodes.length - b.simulation.nodes.length);

  return {
    baselineSelection: baseline.selection,
    baselineBreakingMau,
    maxRunway: toWinner("max_runway", cardCandidates[0], baselineBreakingMau),
    noCard: toWinner("no_card", noCardCandidates[0], baselineBreakingMau),
    lowLockIn: toWinner("low_lock_in", portabilityPool[0], baselineBreakingMau),
  };
}
