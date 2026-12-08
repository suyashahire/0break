import { PROVIDERS } from "../registry/providers";
import type { Layer } from "../registry/types";
import { MAX_BREAKING_MAU, simulate, type SimulationMode, type SimulationResult } from "../simulator/simulate";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";
import { eligibleProvidersForLayer, resolveLayers } from "./layers";
import { recommendSwaps, type SwapRecommendation } from "./swaps";

export type SolverNotice =
  | { severity: "info"; code: "payments_transaction_fees"; message: string }
  | { severity: "error"; code: "layer_unavailable"; layer: Layer; message: string };

type BudgetStatus = "within_budget" | "exceeds_budget" | "undetermined";

export interface SolverResult {
  selection: StackSelection;
  simulation: SimulationResult;
  notices: SolverNotice[];
  budgetStatus: BudgetStatus;
  impossibleAtZero: boolean;
  minimumViableBudgetUsd: number | null;
  cheapestSwap: SwapRecommendation | null;
}

interface Candidate {
  selection: StackSelection;
  simulation: SimulationResult;
  budgetStatus: BudgetStatus;
  migrationScore: number;
}

function budgetStatus(simulation: SimulationResult, mode: WorkloadSpec["budgetMode"]): BudgetStatus {
  const brokenNodes = simulation.nodes.filter((node) => node.status === "broken");
  if (brokenNodes.length === 0) return "within_budget";
  if (mode === "zero") return "exceeds_budget";
  if (mode === "under_25" && simulation.knownMonthlyCostLowerBoundUsd >= 25) return "exceeds_budget";

  // An upgrade starting price cannot establish that the higher plan covers this load.
  if (brokenNodes.some((node) => node.monthlyCost.kind !== "usage_estimate")) return "undetermined";

  const estimate = simulation.monthlyCostEstimateUsd;
  return mode === "scale" || (estimate !== null && estimate < 25) ? "within_budget" : "undetermined";
}

const budgetRank: Record<BudgetStatus, number> = {
  within_budget: 0, undetermined: 1, exceeds_budget: 2,
};
const escapeScore = { high: 3, medium: 2, low: 1 };

function compareCandidates(a: Candidate, b: Candidate, budget: WorkloadSpec["budgetMode"]): number {
  const aRunway = a.simulation.firstNodeToBreak?.breakingMau ?? MAX_BREAKING_MAU + 1;
  const bRunway = b.simulation.firstNodeToBreak?.breakingMau ?? MAX_BREAKING_MAU + 1;
  const aCost = a.simulation.monthlyCostEstimateUsd ?? Number.MAX_VALUE;
  const bCost = b.simulation.monthlyCostEstimateUsd ?? Number.MAX_VALUE;
  const budgetDifference = budgetRank[a.budgetStatus] - budgetRank[b.budgetStatus];
  const runwayDifference = bRunway - aRunway;
  if (budget === "under_25") {
    return budgetDifference || aCost - bCost || runwayDifference || b.migrationScore - a.migrationScore;
  }
  return budgetDifference || runwayDifference || b.migrationScore - a.migrationScore;
}

export function solve(
  spec: WorkloadSpec,
  mode: SimulationMode = "steady",
  assumptions: Partial<SimulationAssumptions> = {},
): SolverResult {
  const notices: SolverNotice[] = [];
  if (spec.capabilities.payments) {
    notices.push({
      severity: "info",
      code: "payments_transaction_fees",
      message: "Payment providers charge transaction fees. Those fees are separate from the infrastructure estimate.",
    });
  }

  let selections: StackSelection[] = [{}];
  for (const layer of resolveLayers(spec)) {
    const eligible = eligibleProvidersForLayer(layer, spec);
    if (eligible.length === 0) {
      notices.push({
        severity: "error",
        code: "layer_unavailable",
        layer,
        message: `No ${layer} provider meets the selected stack, capabilities, and policies.`,
      });
      continue;
    }

    const next = selections.flatMap((selection) => eligible
      .filter((provider) => provider.id !== "better-auth" || selection.database !== undefined)
      .map((provider) => ({ ...selection, [layer]: provider.id })));
    if (next.length > 0) selections = next;
  }

  const mau = spec.budgetMode === "zero" ? Math.max(100, spec.workload.initialMau) : spec.workload.initialMau;
  const candidates = selections.map((selection): Candidate => {
    const simulation = simulate(selection, spec, mau, mode, assumptions);
    return {
      selection,
      simulation,
      budgetStatus: budgetStatus(simulation, spec.budgetMode),
      migrationScore: simulation.nodes.reduce((score, { providerId }) =>
        score + escapeScore[PROVIDERS[providerId].escapeHatchScore], 0),
    };
  });
  candidates.sort((a, b) => compareCandidates(a, b, spec.budgetMode));
  const best = candidates[0];
  const missingLayer = notices.some((notice) => notice.severity === "error");
  const impossibleAtZero = spec.budgetMode === "zero" && !missingLayer && candidates.every(({ simulation }) =>
    (simulation.firstNodeToBreak?.breakingMau ?? Infinity) <= 100);
  const cheapestSwap = recommendSwaps(best.selection, spec, mau, mode, assumptions)[0] ?? null;
  let minimumViableBudgetUsd: number | null = null;
  if (impossibleAtZero) {
    for (const candidate of candidates) {
      const at100 = mau === 100 ? candidate.simulation : simulate(candidate.selection, spec, 100, mode, assumptions);
      const estimate = at100.monthlyCostEstimateUsd;
      if (budgetStatus(at100, "scale") === "within_budget" && estimate !== null
        && (minimumViableBudgetUsd === null || estimate < minimumViableBudgetUsd)) {
        minimumViableBudgetUsd = estimate;
      }
    }
  }

  return {
    selection: best.selection,
    simulation: best.simulation,
    notices,
    budgetStatus: missingLayer ? "undetermined" : best.budgetStatus,
    impossibleAtZero,
    minimumViableBudgetUsd,
    cheapestSwap,
  };
}
