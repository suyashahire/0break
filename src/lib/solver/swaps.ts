import type { Layer, ProviderId } from "../registry/types";
import { simulate, type SimulationMode, type SimulationResult } from "../simulator/simulate";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";
import { eligibleProvidersForLayer } from "./layers";

export interface SwapRecommendation {
  layer: Layer;
  from: ProviderId;
  to: ProviderId;
  selection: StackSelection;
  simulation: SimulationResult;
  previousBreakingMau: number | null;
  breakingMau: number | null;
  breakingMauDelta: number | null;
  clearsInactivityWarning: boolean;
}

const statusScore = { broken: 0, warning: 1, ok: 2 };
const runway = (mau: number | null) => mau ?? Number.POSITIVE_INFINITY;

function compareCost(a: SimulationResult, b: SimulationResult): number {
  const aCost = a.monthlyCostEstimateUsd;
  const bCost = b.monthlyCostEstimateUsd;
  if (aCost === null && bCost === null) {
    return a.knownMonthlyCostLowerBoundUsd - b.knownMonthlyCostLowerBoundUsd;
  }
  if (aCost === null) return 1;
  if (bCost === null) return -1;
  return aCost - bCost;
}

export function recommendSwaps(
  selection: StackSelection,
  spec: WorkloadSpec,
  mau = spec.workload.initialMau,
  mode: SimulationMode = "steady",
  assumptions: Partial<SimulationAssumptions> = {},
): SwapRecommendation[] {
  const previous = simulate(selection, spec, mau, mode, assumptions);
  const previousBreakingMau = previous.firstNodeToBreak?.breakingMau ?? null;
  const previousHasUnpricedFailure = previous.nodes.some(({ status, monthlyCost }) =>
    status === "broken" && monthlyCost.kind !== "usage_estimate");
  const recommendations: SwapRecommendation[] = [];

  for (const original of previous.nodes) {
    for (const layer of original.layers) {
      for (const candidate of eligibleProvidersForLayer(layer, spec)) {
        if (candidate.id === original.providerId) continue;
        if (candidate.id === "better-auth" && selection.database === undefined) continue;

        const next = { ...selection, [layer]: candidate.id };
        const simulation = simulate(next, spec, mau, mode, assumptions);
        const replacement = simulation.nodes.find((node) => node.providerId === candidate.id);
        if (!replacement) continue;
        const breakingMau = simulation.firstNodeToBreak?.breakingMau ?? null;
        const clearsInactivityWarning = original.inactivityWarning !== null && replacement.inactivityWarning === null;
        const gainsRunway = runway(breakingMau) > runway(previousBreakingMau);
        const improvesNode = runway(replacement.breakingMau) > runway(original.breakingMau)
          || statusScore[replacement.status] > statusScore[original.status]
          || clearsInactivityWarning;

        const lowersCost = compareCost(simulation, previous) < 0;
        const offersPaidPath = previousHasUnpricedFailure && simulation.monthlyCostEstimateUsd !== null
          && replacement.monthlyCost.kind === "usage_estimate";
        if (!offersPaidPath && (
          runway(breakingMau) < runway(previousBreakingMau) || (!gainsRunway && !improvesNode && !lowersCost)
        )) continue;

        recommendations.push({
          layer, from: original.providerId, to: candidate.id, selection: next, simulation,
          previousBreakingMau, breakingMau,
          breakingMauDelta: previousBreakingMau !== null && breakingMau !== null
            ? breakingMau - previousBreakingMau
            : null,
          clearsInactivityWarning,
        });
      }
    }
  }

  return recommendations.sort((a, b) => compareCost(a.simulation, b.simulation)
    || Number(b.breakingMau === null) - Number(a.breakingMau === null)
    || (b.breakingMau ?? 0) - (a.breakingMau ?? 0)
    || Number(b.clearsInactivityWarning) - Number(a.clearsInactivityWarning)
    || a.layer.localeCompare(b.layer, "en")
    || a.to.localeCompare(b.to, "en"));
}
