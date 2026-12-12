import type { Meter, Provider, ProviderId } from "../registry/types";
import type { SimulationAssumptions } from "../workload";
import { DAYS_PER_MONTH, type Usage } from "./usage";

export interface PaidCostLineItem {
  readonly meter: Meter | "tokens";
  readonly billableUnits: number;
  readonly usd: number;
}

export interface PaidCostEstimate {
  readonly providerId: ProviderId;
  readonly planName: string;
  readonly baseMonthlyUsd: number;
  readonly grossOverageUsd: number;
  readonly creditAppliedUsd: number;
  readonly netOverageUsd: number;
  readonly totalMonthlyUsd: number;
  readonly items: readonly PaidCostLineItem[];
  readonly sourceUrl: string;
}

export function estimateProviderPaidCost(
  provider: Provider,
  monthlyUsage: Usage,
  assumptions: Readonly<SimulationAssumptions>,
): PaidCostEstimate | null {
  if (provider.id === "better-auth") {
    return {
      providerId: provider.id,
      planName: "Self-hosted",
      baseMonthlyUsd: 0,
      grossOverageUsd: 0,
      creditAppliedUsd: 0,
      netOverageUsd: 0,
      totalMonthlyUsd: 0,
      items: [],
      sourceUrl: provider.sourceUrl,
    };
  }

  const paid = provider.paidPricing;
  if (!paid) return null;

  const includedByMeter = new Map<Meter, number>();
  for (const quota of paid.includedQuotas) {
    if (quota.limit.kind === "fixed") {
      includedByMeter.set(quota.meter, quota.limit.value);
    }
  }

  const items: PaidCostLineItem[] = [];
  for (const rate of paid.overageRates) {
    const rawUsage = monthlyUsage[rate.meter];
    if (rawUsage == null) continue;
    const monthlyValue = rate.meter === "dailyMessages" ? rawUsage * DAYS_PER_MONTH : rawUsage;
    const included = includedByMeter.get(rate.meter) ?? 0;
    const billableUnits = Math.max(0, monthlyValue - included);
    if (billableUnits <= 0) continue;
    const usd = (billableUnits / rate.unitSize) * rate.usdPerUnitSize;
    items.push({ meter: rate.meter, billableUnits, usd });
  }

  if (paid.tokenPricing && monthlyUsage.aiTokensPerDay != null) {
    const monthlyTokens = monthlyUsage.aiTokensPerDay * DAYS_PER_MONTH;
    if (monthlyTokens > 0) {
      const inputTokens = monthlyTokens * assumptions.aiInputTokenShare;
      const outputTokens = monthlyTokens * (1 - assumptions.aiInputTokenShare);
      const usd = (inputTokens / 1_000_000) * paid.tokenPricing.inputUsdPerMillion
        + (outputTokens / 1_000_000) * paid.tokenPricing.outputUsdPerMillion;
      items.push({ meter: "tokens", billableUnits: monthlyTokens, usd });
    }
  }

  const grossOverageUsd = items.reduce((sum, item) => sum + item.usd, 0);
  const creditAppliedUsd = Math.min(grossOverageUsd, paid.includedCreditUsd ?? 0);
  const netOverageUsd = grossOverageUsd - creditAppliedUsd;

  return {
    providerId: provider.id,
    planName: paid.planName,
    baseMonthlyUsd: paid.baseMonthlyUsd,
    grossOverageUsd,
    creditAppliedUsd,
    netOverageUsd,
    totalMonthlyUsd: paid.baseMonthlyUsd + netOverageUsd,
    items,
    sourceUrl: paid.sourceUrl,
  };
}
