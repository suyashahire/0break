import {
  getPolicyViolations, PROVIDERS, supportsLayer, type PolicyViolation,
} from "../registry/providers";
import type { Layer, Meter, Provider, ProviderId, Quota } from "../registry/types";
import {
  DEFAULT_SIMULATION_ASSUMPTIONS, type SimulationAssumptions, type StackSelection, type WorkloadSpec,
} from "../workload";
import { estimateProviderPaidCost, type PaidCostEstimate } from "./cost";
import { calculateUsage, DAYS_PER_MONTH, type SimulationMode, type Usage } from "./usage";

export { SIMULATION_MODES, type SimulationMode } from "./usage";
export type { PaidCostEstimate, PaidCostLineItem } from "./cost";

export const MAX_BREAKING_MAU = 1_000_000;

export type Status = "ok" | "warning" | "broken";

export interface MetricResult {
  quota: Quota;
  usage: number | null;
  limit: number | null;
  ratio: number | null;
  status: Status | null;
}

export type MonthlyCost =
  | { kind: "free" | "starting_price" | "usage_estimate"; usd: number }
  | { kind: "unknown"; usd: null };

export interface FailoverNodeStatus {
  providerId: ProviderId;
  status: Status;
  ratio: number;
}

export interface NodeResult {
  providerId: ProviderId;
  layers: readonly Layer[];
  status: Status;
  ratio: number;
  metrics: MetricResult[];
  limitingMeter: Meter | null;
  breakingMau: number | null;
  breakingMeter: Meter | null;
  storageBreakMonth: number | null;
  policyViolations: PolicyViolation[];
  inactivityWarning: string | null;
  overageBehavior: Provider["overageBehavior"];
  monthlyCost: MonthlyCost;
  paidUpgradeEstimate: PaidCostEstimate | null;
  failoverNode?: FailoverNodeStatus;
}

export interface SimulationResult {
  mode: SimulationMode;
  mau: number;
  nodes: NodeResult[];
  firstNodeToBreak: NodeResult | null;
  monthlyCostEstimateUsd: number | null;
  knownMonthlyCostLowerBoundUsd: number;
  paidUpgradeMonthlyUsd: number | null;
}

interface SelectedProvider {
  provider: Provider;
  layers: Layer[];
}

function selectedProviders(selection: StackSelection): SelectedProvider[] {
  const groups = new Map<ProviderId, SelectedProvider>();
  for (const layer of Object.keys(selection).sort() as Layer[]) {
    const id = selection[layer];
    if (id === undefined) continue;
    const provider = PROVIDERS[id];
    if (!provider || !supportsLayer(provider, layer)) {
      throw new RangeError(`Provider "${id}" does not support "${layer}".`);
    }
    const existing = groups.get(id);
    if (existing) {
      existing.layers.push(layer);
    } else {
      groups.set(id, { provider, layers: [layer] });
    }
  }
  return [...groups.values()];
}

function effectiveLimit(quota: Quota, assumptions: Readonly<SimulationAssumptions>): number | null {
  switch (quota.limit.kind) {
    case "fixed":
      return quota.limit.value;
    case "unmetered":
      return null;
    case "model_range":
      if (!Number.isInteger(assumptions.geminiRequestsPerMinute)
        || assumptions.geminiRequestsPerMinute < quota.limit.min
        || assumptions.geminiRequestsPerMinute > quota.limit.max) {
        throw new RangeError("Gemini RPM must be within the documented model range.");
      }
      return assumptions.geminiRequestsPerMinute;
    case "model_quota":
      return assumptions.geminiRequestsPerDay;
  }
}

function atLeast(ratio: number, threshold: number): boolean {
  // Account for floating-point error from multiplying fractional usage rates.
  return ratio >= threshold || threshold - ratio <= 4 * Number.EPSILON * threshold;
}

function metricStatus(ratio: number): Status {
  if (atLeast(ratio, 1)) return "broken";
  return atLeast(ratio, 0.7) ? "warning" : "ok";
}

function firstBreakingMau(isBroken: (mau: number) => boolean): number | null {
  if (!isBroken(MAX_BREAKING_MAU)) return null;
  let low = 1;
  let high = MAX_BREAKING_MAU;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (isBroken(middle)) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }
  return low;
}

function estimateCost(
  provider: Provider,
  brokenMetrics: readonly MetricResult[],
  policyViolations: readonly PolicyViolation[],
  monthlyUsage: Usage,
): MonthlyCost {
  if (policyViolations.length > 0) return { kind: "unknown", usd: null };
  if (brokenMetrics.length === 0) return { kind: "free", usd: 0 };

  const pricing = provider.usagePricing;
  if (pricing && brokenMetrics.every((metric) => metric.quota.meter === pricing.meter)) {
    const dailyUsage = monthlyUsage[pricing.meter];
    if (dailyUsage != null) {
      const billableMessages = Math.max(dailyUsage * DAYS_PER_MONTH, brokenMetrics[0].usage ?? 0);
      // The documented QStash rate is for total messages after moving to the paid plan.
      return {
        kind: "usage_estimate",
        usd: billableMessages * pricing.usd / pricing.units,
      };
    }
  }
  return provider.monthlyUpgradeStartUsd === null
    ? { kind: "unknown", usd: null }
    : { kind: "starting_price", usd: provider.monthlyUpgradeStartUsd };
}

export function simulate(
  selection: StackSelection,
  spec: WorkloadSpec,
  mau: number,
  mode: SimulationMode,
  overrides: Partial<SimulationAssumptions> = {},
): SimulationResult {
  if (!Number.isSafeInteger(mau) || mau < 0) {
    throw new RangeError("Simulated MAU must be a non-negative safe integer.");
  }

  for (const value of Object.values(spec.workload)) {
    if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) {
      throw new RangeError("Workload metrics must be finite non-negative numbers.");
    }
  }
  const assumptions = { ...DEFAULT_SIMULATION_ASSUMPTIONS, ...overrides };
  for (const value of Object.values(assumptions)) {
    if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) {
      throw new RangeError("Simulation assumptions must be finite non-negative numbers or null.");
    }
  }
  if (
    assumptions.retainedUserShare > 1
    || assumptions.vercelOriginTransferShare > 1
    || assumptions.cacheHitRatio > 1
    || assumptions.aiInputTokenShare > 1
  ) {
    throw new RangeError("Fractional traffic shares must be between zero and one.");
  }
  if (assumptions.geminiRequestsPerDay === 0) {
    throw new RangeError("A supplied Gemini daily quota must be positive.");
  }

  const providers = selectedProviders(selection);
  const cacheProvider = selection.cache !== undefined ? PROVIDERS[selection.cache] : null;
  const cachePolicyBroken = cacheProvider !== null && getPolicyViolations(cacheProvider, spec).length > 0;
  const cacheActiveByMau = new Map<number, boolean>();
  function isCacheActiveAt(activeUsers: number): boolean {
    if (!cacheProvider || cachePolicyBroken) return false;
    const cached = cacheActiveByMau.get(activeUsers);
    if (cached !== undefined) return cached;
    const cacheUsage = calculateUsage(selection, spec.workload, assumptions, activeUsers, mode)(["cache"]);
    const active = !cacheProvider.limits.some((quota) => {
      const limit = effectiveLimit(quota, assumptions);
      const used = cacheUsage[quota.meter] ?? null;
      return used !== null && limit !== null && atLeast(used / limit, 1);
    });
    cacheActiveByMau.set(activeUsers, active);
    return active;
  }

  const usageByMau = new Map<number, ReturnType<typeof calculateUsage>>();
  function usageAt(activeUsers: number) {
    let usage = usageByMau.get(activeUsers);
    if (!usage) {
      usage = calculateUsage(selection, spec.workload, assumptions, activeUsers, mode, undefined, isCacheActiveAt(activeUsers));
      usageByMau.set(activeUsers, usage);
    }
    return usage;
  }

  const nodes = providers.map(({ provider, layers }): NodeResult => {
    const fallbackProvider = assumptions.llmFailoverEnabled && provider.layer === "ai_llm"
      ? PROVIDERS[provider.id === "gemini-free" ? "groq-free" : "gemini-free"]
      : null;
    const fallbackLimitByMeter = new Map<Meter, number | null>();
    if (fallbackProvider) {
      for (const quota of fallbackProvider.limits) {
        fallbackLimitByMeter.set(quota.meter, effectiveLimit(quota, assumptions));
      }
    }

    const limits = provider.limits.map((quota) => {
      const base = effectiveLimit(quota, assumptions);
      const extra = fallbackLimitByMeter.get(quota.meter) ?? null;
      return base !== null && extra !== null ? base + extra : base;
    });
    const policyViolations = getPolicyViolations(provider, spec);
    const inactivityWarning = spec.workload.isDemoOrPortfolio ? provider.inactivityTrap : null;

    function metricsAt(activeUsers: number): MetricResult[] {
      const usage = usageAt(activeUsers)(layers);
      return provider.limits.map((quota, index) => {
        const used = usage[quota.meter] ?? null;
        const limit = limits[index];
        const ratio = used !== null && limit !== null ? used / limit : null;
        return { quota, usage: used, limit, ratio, status: ratio === null ? null : metricStatus(ratio) };
      });
    }

    const metrics = metricsAt(mau);
    const limitingMetric = metrics.reduce<MetricResult | null>((largest, metric) => {
      if (metric.ratio === null || (largest?.ratio != null && metric.ratio <= largest.ratio)) {
        return largest;
      }
      return metric;
    }, null);
    const brokenMetrics = metrics.filter((metric) => metric.status === "broken");
    const breakingMau = policyViolations.length > 0
      ? 0
      : firstBreakingMau((activeUsers) => metricsAt(activeUsers).some((metric) => metric.status === "broken"));
    const breakingMeter = breakingMau !== null && breakingMau > 0
      ? metricsAt(breakingMau).find((metric) => metric.status === "broken")?.quota.meter ?? null
      : null;
    const storageMetrics = brokenMetrics.filter(
      ({ quota }) => quota.meter === "databaseStorage" || quota.meter === "mediaStorage",
    );
    let storageBreakMonth: number | null = null;
    if (mode === "storage_creep" && storageMetrics.length > 0) {
      for (let month = 1; month <= 12; month += 1) {
        const usage = calculateUsage(selection, spec.workload, assumptions, mau, mode, month, isCacheActiveAt(mau))(layers);
        if (storageMetrics.some(({ quota, limit }) => limit !== null && atLeast((usage[quota.meter] ?? 0) / limit, 1))) {
          storageBreakMonth = month;
          break;
        }
      }
    }

    const projectedMonthUsage = calculateUsage(selection, spec.workload, assumptions, mau, "steady", 1, isCacheActiveAt(mau))(layers);
    const isBroken = brokenMetrics.length > 0 || policyViolations.length > 0;
    const paidUpgradeEstimate = isBroken ? estimateProviderPaidCost(provider, projectedMonthUsage, assumptions) : null;

    let failoverNode: FailoverNodeStatus | undefined;
    if (fallbackProvider) {
      const rpmQuota = provider.limits.find((quota) => quota.meter === "aiRequestsPerMinute");
      const primaryRpm = rpmQuota ? effectiveLimit(rpmQuota, assumptions) : null;
      const primaryUsage = usageAt(mau)(layers);
      const usedRpm = primaryUsage.aiRequestsPerMinute ?? 0;
      const fallbackRpm = fallbackLimitByMeter.get("aiRequestsPerMinute") ?? null;
      const overflowRpm = primaryRpm !== null ? Math.max(0, usedRpm - primaryRpm) : 0;
      const overflowRatio = overflowRpm > 0 && fallbackRpm ? overflowRpm / fallbackRpm : 0;
      failoverNode = {
        providerId: fallbackProvider.id,
        status: isBroken ? "broken" : overflowRpm > 0 ? metricStatus(overflowRatio) : "ok",
        ratio: overflowRpm > 0 ? overflowRatio : (limitingMetric?.ratio ?? 0),
      };
    }

    return {
      providerId: provider.id,
      layers,
      status: isBroken
        ? "broken"
        : inactivityWarning || limitingMetric?.status === "warning" ? "warning" : "ok",
      ratio: limitingMetric?.ratio ?? 0,
      metrics,
      limitingMeter: limitingMetric?.quota.meter ?? null,
      breakingMau,
      breakingMeter,
      storageBreakMonth,
      policyViolations,
      inactivityWarning,
      overageBehavior: provider.overageBehavior,
      monthlyCost: estimateCost(provider, brokenMetrics, policyViolations, projectedMonthUsage),
      paidUpgradeEstimate,
      ...(failoverNode ? { failoverNode } : {}),
    };
  });

  const firstNodeToBreak = nodes.reduce<NodeResult | null>((first, node) => {
    if (node.breakingMau === null) return first;
    if (first?.breakingMau == null || node.breakingMau < first.breakingMau) return node;
    if (node.breakingMau === first.breakingMau && node.providerId < first.providerId) return node;
    return first;
  }, null);
  const knownMonthlyCostLowerBoundUsd = nodes.reduce((sum, node) => {
    const cost = node.monthlyCost;
    return sum + (cost.kind === "starting_price" || cost.kind === "usage_estimate" ? cost.usd : 0);
  }, 0);
  const monthlyCostEstimateUsd = nodes.every(({ monthlyCost }) =>
    monthlyCost.kind === "free" || monthlyCost.kind === "usage_estimate")
    ? knownMonthlyCostLowerBoundUsd
    : null;
  const brokenNodes = nodes.filter((node) => node.status === "broken");
  const paidUpgradeMonthlyUsd = brokenNodes.every((node) => node.paidUpgradeEstimate !== null)
    ? brokenNodes.reduce((sum, node) => sum + (node.paidUpgradeEstimate?.totalMonthlyUsd ?? 0), 0)
    : null;

  return {
    mode, mau, nodes, firstNodeToBreak, monthlyCostEstimateUsd, knownMonthlyCostLowerBoundUsd, paidUpgradeMonthlyUsd,
  };
}
