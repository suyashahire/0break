import { formatMeterName } from "../registry/labels";
import { PROVIDERS } from "../registry/providers";
import type { ProviderId } from "../registry/types";
import { simulate, type NodeResult, type SimulationMode, type SimulationResult } from "../simulator/simulate";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";
import { recommendSwaps, type SwapRecommendation } from "./swaps";

export type BottleneckShapeId =
  | "media_egress"
  | "burst_ai"
  | "background_jobs"
  | "read_heavy_feed"
  | "commercial_no_card"
  | "balanced_mvp";

export interface BottleneckShape {
  readonly id: BottleneckShapeId;
  readonly label: string;
  readonly summary: string;
}

export interface PopularDefaultComparison {
  readonly popularSelection: StackSelection;
  readonly popularSimulation: SimulationResult;
  readonly currentSimulation: SimulationResult;
  readonly sameAsPopular: boolean;
  readonly currentBeatsPopular: boolean;
  readonly currentBreakingMau: number | null;
  readonly popularBreakingMau: number | null;
  readonly summary: string;
}

export interface GrowthStage {
  readonly stage: 1 | 2 | 3;
  readonly title: string;
  readonly triggerMau: number | null;
  readonly providerId: ProviderId | null;
  readonly headline: string;
  readonly detail: string;
  readonly estimatedMonthlyUsd: number | null;
  readonly escapeSwap: SwapRecommendation | null;
}

export function diagnoseBottleneckShape(spec: WorkloadSpec): BottleneckShape {
  const { capabilities, workload, useMode, noCreditCard } = spec;

  if (
    (capabilities.fileUploads || workload.avgMediaUploadMbPerUser > 0)
    && (workload.avgMediaViewsPerUpload >= 4 || workload.avgMediaUploadMbPerUser >= 5)
  ) {
    return {
      id: "media_egress",
      label: "Media / Egress-Heavy",
      summary: "Bandwidth amplification from repeated asset views breaks shared-egress free tiers before compute or DB storage.",
    };
  }

  if (capabilities.aiLlm || workload.aiCallsPerUserPerMonth > 0) {
    return {
      id: "burst_ai",
      label: "Burst / Viral AI",
      summary: "LLM requests-per-minute limits and synchronous 10 ms serverless CPU caps collide under traffic spikes.",
    };
  }

  if (capabilities.backgroundJobs || workload.bgJobStepsPerTrigger > 0) {
    return {
      id: "background_jobs",
      label: "Always-On Background Jobs",
      summary: "Multi-step workflow executions multiply quickly against free job ceilings and steep paid tier jumps.",
    };
  }

  if (workload.readsPerSession >= 8 && workload.readsPerSession >= Math.max(1, workload.writesPerSession) * 2) {
    return {
      id: "read_heavy_feed",
      label: "Read-Heavy Feed",
      summary: "High read-to-write ratios exhaust DB egress and compute unit hours unless shielded by a cache layer.",
    };
  }

  if (useMode === "commercial" || noCreditCard) {
    return {
      id: "commercial_no_card",
      label: "Commercial / No-Card",
      summary: "Policy restrictions eliminate non-commercial hobby hosts and card-gated object stores before traffic scales.",
    };
  }

  return {
    id: "balanced_mvp",
    label: "Balanced MVP",
    summary: "Steady compute requests and baseline database growth govern your initial free-tier runway.",
  };
}

export function buildPopularDefaultSelection(spec: WorkloadSpec): StackSelection {
  const selection: Partial<Record<keyof StackSelection, ProviderId>> = {
    frontend_compute: "vercel-hobby",
    database: spec.stackPreference === "mern" ? "mongodb-atlas-m0" : "supabase-free",
  };
  if (spec.stackPreference === "python_fastapi" || spec.stackPreference === "mern") {
    selection.backend_server = "render-free";
  }
  if (spec.capabilities.auth) {
    selection.auth = spec.stackPreference === "mern" ? "clerk-hobby" : "supabase-free";
  }
  if (spec.capabilities.fileUploads) {
    selection.file_storage = "supabase-free";
  }
  if (spec.capabilities.backgroundJobs) {
    selection.background_jobs = "inngest-free";
  }
  if (spec.capabilities.aiLlm) {
    selection.ai_llm = "gemini-free";
  }
  return selection;
}

function sameSelection(a: StackSelection, b: StackSelection): boolean {
  const keysA = Object.keys(a).filter((key) => a[key as keyof StackSelection] !== undefined);
  const keysB = Object.keys(b).filter((key) => b[key as keyof StackSelection] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => a[key as keyof StackSelection] === b[key as keyof StackSelection]);
}

function runwayRank(mau: number | null): number {
  return mau ?? Number.POSITIVE_INFINITY;
}

export function compareAgainstPopularDefault(
  selection: StackSelection,
  spec: WorkloadSpec,
  mode: SimulationMode = "steady",
  assumptions: Partial<SimulationAssumptions> = {},
): PopularDefaultComparison {
  const popularSelection = buildPopularDefaultSelection(spec);
  const mau = Math.max(100, spec.workload.initialMau);
  const currentSimulation = simulate(selection, spec, mau, mode, assumptions);
  const popularSimulation = simulate(popularSelection, spec, mau, mode, assumptions);
  const currentBreakingMau = currentSimulation.firstNodeToBreak?.breakingMau ?? null;
  const popularBreakingMau = popularSimulation.firstNodeToBreak?.breakingMau ?? null;
  const isSame = sameSelection(selection, popularSelection);
  const currentBeatsPopular = !isSame && runwayRank(currentBreakingMau) > runwayRank(popularBreakingMau);

  const popularFirst = popularSimulation.firstNodeToBreak;
  let summary: string;
  if (isSame) {
    summary = "Your current stack matches the popular default. Inspect swaps or $0 Speedrun to extend runway.";
  } else if (popularFirst?.breakingMau === 0) {
    const provider = PROVIDERS[popularFirst.providerId].name;
    summary = `Avoids ${provider}'s zero-user policy failure on the popular default while keeping traffic viable.`;
  } else if (currentBeatsPopular && popularFirst) {
    summary = `Extends modeled runway beyond the popular default (${PROVIDERS[popularFirst.providerId].name} breaks at ${popularFirst.breakingMau?.toLocaleString("en-US") ?? "—"} MAU).`;
  } else {
    summary = "Compare breaking MAU and policy constraints side-by-side before locking in your stack.";
  }

  return {
    popularSelection,
    popularSimulation,
    currentSimulation,
    sameAsPopular: isSame,
    currentBeatsPopular,
    currentBreakingMau,
    popularBreakingMau,
    summary,
  };
}

export function buildGrowthLadder(
  selection: StackSelection,
  spec: WorkloadSpec,
  mode: SimulationMode = "steady",
  assumptions: Partial<SimulationAssumptions> = {},
): readonly GrowthStage[] {
  const mau = Math.max(100, spec.workload.initialMau);
  const sim = simulate(selection, spec, mau, mode, assumptions);
  const orderedBreaks = [...sim.nodes]
    .filter((node): node is NodeResult & { breakingMau: number } => node.breakingMau !== null)
    .sort((a, b) => a.breakingMau - b.breakingMau || a.providerId.localeCompare(b.providerId, "en"));

  const first = orderedBreaks[0] ?? null;
  const second = orderedBreaks.find((node) => node.providerId !== first?.providerId) ?? null;

  const stage1Viable = first === null || first.breakingMau > 100;
  const stage1: GrowthStage = {
    stage: 1,
    title: "Launch ($0/mo)",
    triggerMau: 100,
    providerId: null,
    headline: stage1Viable ? "Ship at $0.00/mo with zero paid infrastructure" : "Resolve zero-user / baseline cliff before launch",
    detail: stage1Viable
      ? first
        ? `All ${sim.nodes.length} selected layers run free until ${first.breakingMau.toLocaleString("en-US")} MAU.`
        : `All ${sim.nodes.length} selected layers stay within free ceilings across the 1M MAU model range.`
      : `${PROVIDERS[first.providerId].name} hits its limit at ${first.breakingMau.toLocaleString("en-US")} MAU (${first.policyViolations.length > 0 ? "policy restriction" : first.breakingMeter ?? "quota"}).`,
    estimatedMonthlyUsd: stage1Viable ? 0 : null,
    escapeSwap: null,
  };

  let stage2: GrowthStage;
  if (!first) {
    stage2 = {
      stage: 2,
      title: "First Real Upgrade",
      triggerMau: null,
      providerId: null,
      headline: "No paid upgrade triggered in modeled range",
      detail: "Your current workload stays inside every selected provider's free allowance up to 1,000,000 MAU.",
      estimatedMonthlyUsd: 0,
      escapeSwap: null,
    };
  } else {
    const provider = PROVIDERS[first.providerId];
    const atBreakSim = simulate(selection, spec, Math.max(1, first.breakingMau), mode, assumptions);
    const brokenAtTrigger = atBreakSim.nodes.find((node) => node.providerId === first.providerId);
    const upgrade = brokenAtTrigger?.paidUpgradeEstimate ?? null;
    const swaps = recommendSwaps(selection, spec, Math.max(100, first.breakingMau), mode, assumptions)
      .filter((swap) => swap.from === first.providerId);

    const stage2Meter = first.policyViolations.length > 0 ? "policy restriction" : formatMeterName(first.breakingMeter).toLowerCase();
    stage2 = {
      stage: 2,
      title: "First Real Upgrade",
      triggerMau: first.breakingMau,
      providerId: first.providerId,
      headline: first.breakingMau === 0
        ? `Swap ${provider.name} immediately (policy break at 0 MAU)`
        : upgrade
          ? `At ~${first.breakingMau.toLocaleString("en-US")} MAU, upgrade ${provider.name} (${upgrade.planName})`
          : `At ~${first.breakingMau.toLocaleString("en-US")} MAU, ${provider.name} hits its ${stage2Meter} limit`,
      detail: upgrade
        ? `Keep every other layer at $0 and move only ${provider.name} to ${upgrade.planName} (~$${upgrade.totalMonthlyUsd.toFixed(2)}/mo at break point).`
        : `${provider.name} has no published flat self-serve upgrade rate; consider swapping layers or gating usage.`,
      estimatedMonthlyUsd: upgrade?.totalMonthlyUsd ?? null,
      escapeSwap: swaps[0] ?? null,
    };
  }

  let stage3: GrowthStage;
  if (!second) {
    stage3 = {
      stage: 3,
      title: "Next Bottleneck",
      triggerMau: null,
      providerId: null,
      headline: "No secondary bottleneck inside modeled range",
      detail: "After resolving the primary bottleneck, remaining layers stay clear across the modeled traffic curve.",
      estimatedMonthlyUsd: null,
      escapeSwap: null,
    };
  } else {
    const provider = PROVIDERS[second.providerId];
    const atSecondSim = simulate(selection, spec, Math.max(1, second.breakingMau), mode, assumptions);
    const brokenSecond = atSecondSim.nodes.find((node) => node.providerId === second.providerId);
    const upgrade = brokenSecond?.paidUpgradeEstimate ?? null;
    const swaps = recommendSwaps(selection, spec, Math.max(100, second.breakingMau), mode, assumptions)
      .filter((swap) => swap.from === second.providerId);

    const stage3Meter = formatMeterName(second.breakingMeter).toLowerCase();
    stage3 = {
      stage: 3,
      title: "Next Bottleneck",
      triggerMau: second.breakingMau,
      providerId: second.providerId,
      headline: `At ~${second.breakingMau.toLocaleString("en-US")} MAU, ${provider.name} breaks next (${stage3Meter})`,
      detail: swaps[0]
        ? `Escape hatch: swap ${provider.name} to ${PROVIDERS[swaps[0].to].name} to extend runway, or upgrade ${upgrade ? `to ${upgrade.planName} (~$${upgrade.totalMonthlyUsd.toFixed(2)}/mo)` : "your plan"}.`
        : upgrade
          ? `Upgrade ${provider.name} to ${upgrade.planName} (~$${upgrade.totalMonthlyUsd.toFixed(2)}/mo at trigger).`
          : `Plan capacity or caching ahead of ${second.breakingMau.toLocaleString("en-US")} MAU on ${provider.name}.`,
      estimatedMonthlyUsd: upgrade?.totalMonthlyUsd ?? null,
      escapeSwap: swaps[0] ?? null,
    };
  }

  return [stage1, stage2, stage3];
}
