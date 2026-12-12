import type { WorkloadSpec } from "../workload";
import type { Layer, Meter, Provider, ProviderId, Quota, QuotaUnit, QuotaWindow } from "./types";

export const KB = 1_000;
export const MB = 1_000_000;
export const GB = 1_000_000_000;

const verifiedDate = "2026-12-07" as const;

const paidVerifiedDate = "2026-12-09" as const;

function fixed(meter: Meter, unit: QuotaUnit, window: QuotaWindow, value: number): Quota {
  return { meter, unit, window, limit: { kind: "fixed", value } };
}

function provider(entry: Omit<Provider, "verifiedDate">): Provider {
  return { ...entry, verifiedDate };
}

export const PROVIDERS: Readonly<Record<ProviderId, Provider>> = {
  "vercel-hobby": provider({
    id: "vercel-hobby", name: "Vercel Hobby", layer: "frontend_compute",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: false, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("computeTransfer", "bytes", "month", 100 * GB),
      fixed("originTransfer", "bytes", "month", 10 * GB),
      fixed("monthlyRequests", "requests", "month", 1_000_000),
      fixed("cpuHours", "cpu_hours", "month", 4),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "Hobby is non-commercial. Origin transfer and active CPU can break before total transfer.",
    sourceUrl: "https://vercel.com/docs/plans/hobby",
    paidPricing: {
      planName: "Vercel Pro",
      baseMonthlyUsd: 20,
      includedCreditUsd: 20,
      includedQuotas: [
        fixed("computeTransfer", "bytes", "month", 1_000 * GB),
        fixed("originTransfer", "bytes", "month", 10 * GB),
      ],
      overageRates: [
        { meter: "computeTransfer", unitSize: GB, usdPerUnitSize: 0.15 },
        { meter: "originTransfer", unitSize: GB, usdPerUnitSize: 0.06 },
        { meter: "cpuHours", unitSize: 1, usdPerUnitSize: 0.128 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://vercel.com/docs/plans/pro",
    },
  }),
  "cloudflare-workers": provider({
    id: "cloudflare-workers", name: "Cloudflare Pages & Workers", layer: "frontend_compute",
    additionalLayers: ["backend_server"], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("builds", "builds", "month", 500),
      fixed("dailyRequests", "requests", "day", 100_000),
      fixed("requestCpu", "milliseconds", "request", 10),
      fixed("workerMemory", "bytes", "concurrent", 128 * MB),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "Workers returns Error 1027 when the daily request quota is exhausted.",
    sourceUrl: "https://developers.cloudflare.com/workers/platform/limits/",
    paidPricing: {
      planName: "Workers Paid",
      baseMonthlyUsd: 5,
      includedQuotas: [
        fixed("monthlyRequests", "requests", "month", 10_000_000),
        fixed("cpuHours", "cpu_hours", "month", 30_000_000 / 3_600_000),
      ],
      overageRates: [
        { meter: "monthlyRequests", unitSize: 1_000_000, usdPerUnitSize: 0.30 },
        { meter: "cpuHours", unitSize: 1, usdPerUnitSize: 0.072 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://developers.cloudflare.com/workers/platform/pricing/",
    },
  }),
  "render-free": provider({
    id: "render-free", name: "Render Free", layer: "backend_server",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "pauses",
    inactivityTrap: "Free web services spin down after 15 minutes idle and can take about 60 seconds to restart.",
    coldStartMs: 60_000,
    limits: [
      fixed("instanceHours", "instance_hours", "month", 750),
      fixed("computeTransfer", "bytes", "month", 5 * GB),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "high",
    caveat: "Render's separate free Postgres offering expires after 30 days.",
    sourceUrl: "https://render.com/docs/free",
    paidPricing: {
      planName: "Render Starter",
      baseMonthlyUsd: 7,
      includedQuotas: [
        fixed("computeTransfer", "bytes", "month", 5 * GB),
      ],
      overageRates: [
        { meter: "computeTransfer", unitSize: GB, usdPerUnitSize: 0.15 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://render.com/pricing",
    },
  }),
  "mongodb-atlas-m0": provider({
    id: "mongodb-atlas-m0", name: "MongoDB Atlas M0", layer: "database",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: "Atlas M0 pauses after 30 idle days.",
    coldStartMs: 0,
    limits: [
      fixed("databaseStorage", "bytes", "capacity", 512 * MB),
      fixed("connections", "connections", "concurrent", 500),
      fixed("dbOpsPerSecond", "operations", "second", 100),
      fixed("dbRollingEgress", "bytes", "rolling_7_days", 10 * GB),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "The operations-per-second cap can bottleneck sudden write spikes.",
    sourceUrl: "https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/",
    paidPricing: {
      planName: "Atlas Dedicated M10",
      baseMonthlyUsd: 56.94,
      includedQuotas: [
        fixed("databaseStorage", "bytes", "capacity", 10 * GB),
      ],
      overageRates: [
        { meter: "databaseStorage", unitSize: GB, usdPerUnitSize: 0.10 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://www.mongodb.com/pricing",
    },
  }),
  "supabase-free": provider({
    id: "supabase-free", name: "Supabase Free", layer: "database",
    additionalLayers: ["file_storage", "auth"], supportsRealtime: true,
    requiresCard: false, allowsCommercial: true, overageBehavior: "pauses",
    inactivityTrap: "Supabase Free projects pause after seven days of inactivity.",
    coldStartMs: 0,
    limits: [
      fixed("databaseStorage", "bytes", "capacity", 500 * MB),
      fixed("authMau", "active_users", "month", 50_000),
      fixed("mediaStorage", "bytes", "capacity", GB),
      fixed("supabaseEgress", "bytes", "month", 5 * GB),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "high",
    caveat: "The monthly egress allowance is shared across selected roles on the project.",
    sourceUrl: "https://supabase.com/pricing",
    paidPricing: {
      planName: "Supabase Pro",
      baseMonthlyUsd: 25,
      includedQuotas: [
        fixed("databaseStorage", "bytes", "capacity", 8 * GB),
        fixed("mediaStorage", "bytes", "capacity", 100 * GB),
        fixed("authMau", "active_users", "month", 100_000),
        fixed("supabaseEgress", "bytes", "month", 250 * GB),
      ],
      overageRates: [
        { meter: "databaseStorage", unitSize: GB, usdPerUnitSize: 0.125 },
        { meter: "mediaStorage", unitSize: GB, usdPerUnitSize: 0.0213 },
        { meter: "authMau", unitSize: 1, usdPerUnitSize: 0.00325 },
        { meter: "supabaseEgress", unitSize: GB, usdPerUnitSize: 0.09 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://supabase.com/pricing",
    },
  }),
  "neon-free": provider({
    id: "neon-free", name: "Neon Free", layer: "database",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: "Neon compute autosuspends after five minutes and can cold-start on the next query.",
    coldStartMs: 1_000,
    limits: [
      fixed("databaseStorage", "bytes", "capacity", GB),
      fixed("neonComputeHours", "compute_unit_hours", "month", 100),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "high",
    caveat: "The storage allowance applies per project and the free tier stalls at the cap.",
    sourceUrl: "https://neon.com/pricing",
    paidPricing: {
      planName: "Neon Launch",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [
        { meter: "databaseStorage", unitSize: GB, usdPerUnitSize: 0.35 },
        { meter: "neonComputeHours", unitSize: 1, usdPerUnitSize: 0.106 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://neon.com/pricing",
    },
  }),
  "cloudflare-r2": provider({
    id: "cloudflare-r2", name: "Cloudflare R2", layer: "file_storage",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: true, allowsCommercial: true, overageBehavior: "surprise_bill",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("mediaStorage", "bytes", "capacity", 10 * GB),
      fixed("mediaWrites", "operations", "month", 1_000_000),
      fixed("mediaReads", "operations", "month", 10_000_000),
      { meter: "mediaEgress", unit: "bytes", window: "month", limit: { kind: "unmetered" } },
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "high",
    caveat: "A card is required. Storage and operations can incur usage charges beyond the free allowance.",
    sourceUrl: "https://developers.cloudflare.com/r2/pricing/",
    paidPricing: {
      planName: "Cloudflare R2 Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [
        fixed("mediaStorage", "bytes", "capacity", 10 * GB),
        fixed("mediaWrites", "operations", "month", 1_000_000),
        fixed("mediaReads", "operations", "month", 10_000_000),
      ],
      overageRates: [
        { meter: "mediaStorage", unitSize: GB, usdPerUnitSize: 0.0185 },
        { meter: "mediaWrites", unitSize: 1_000_000, usdPerUnitSize: 4.50 },
        { meter: "mediaReads", unitSize: 1_000_000, usdPerUnitSize: 0.36 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://developers.cloudflare.com/r2/pricing/",
    },
  }),
  "upstash-blob": provider({
    id: "upstash-blob", name: "Upstash Blob", layer: "file_storage",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("mediaStorage", "bytes", "capacity", GB),
      fixed("mediaReads", "operations", "month", 10_000),
      fixed("mediaWrites", "operations", "month", 2_000),
      fixed("mediaEgress", "bytes", "month", 10 * GB),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "Reads or writes can exhaust the allowance before egress does.",
    sourceUrl: "https://upstash.com/pricing",
    paidPricing: {
      planName: "Upstash Blob Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [
        fixed("mediaEgress", "bytes", "month", 1_000 * GB),
      ],
      overageRates: [
        { meter: "mediaStorage", unitSize: GB, usdPerUnitSize: 0.02 },
        { meter: "mediaReads", unitSize: 1_000_000, usdPerUnitSize: 0.30 },
        { meter: "mediaWrites", unitSize: 1_000_000, usdPerUnitSize: 4.50 },
        { meter: "mediaEgress", unitSize: GB, usdPerUnitSize: 0.02 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://upstash.com/pricing",
    },
  }),
  "clerk-hobby": provider({
    id: "clerk-hobby", name: "Clerk Hobby", layer: "auth",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("retainedUsers", "retained_users", "month", 50_000),
      fixed("organizations", "organizations", "capacity", 100),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "low",
    caveat: "Clerk branding remains on Hobby and the spec documents a one-month grace period at the cap.",
    sourceUrl: "https://clerk.com/pricing",
    paidPricing: {
      planName: "Clerk Pro",
      baseMonthlyUsd: 25,
      includedQuotas: [
        fixed("retainedUsers", "retained_users", "month", 50_000),
      ],
      overageRates: [
        { meter: "retainedUsers", unitSize: 1, usdPerUnitSize: 0.02 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://clerk.com/pricing",
    },
  }),
  "better-auth": provider({
    id: "better-auth", name: "Better Auth (Self-Hosted)", layer: "auth",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      { meter: "authMau", unit: "active_users", window: "month", limit: { kind: "unmetered" } },
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "high",
    caveat: "Self-hosted auth adds storage and read/write work to the selected database.",
    sourceUrl: "https://www.better-auth.com/docs/installation",
  }),
  "upstash-redis": provider({
    id: "upstash-redis", name: "Upstash Redis", layer: "cache",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("cacheStorage", "bytes", "capacity", 250 * MB),
      fixed("cacheCommands", "commands", "month", 500_000),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "high",
    caveat: "Polling or per-request rate limiting can hit the command quota quickly.",
    sourceUrl: "https://upstash.com/pricing/redis",
    paidPricing: {
      planName: "Upstash Redis Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [
        { meter: "cacheCommands", unitSize: 100_000, usdPerUnitSize: 0.20 },
        { meter: "cacheStorage", unitSize: GB, usdPerUnitSize: 0.25 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://upstash.com/pricing/redis",
    },
  }),
  "inngest-free": provider({
    id: "inngest-free", name: "Inngest Free", layer: "background_jobs",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "pauses",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("jobExecutions", "executions", "month", 50_000),
      fixed("jobEvents", "events", "month", 500_000),
      fixed("concurrentSteps", "steps", "concurrent", 5),
    ],
    monthlyUpgradeStartUsd: 99, escapeHatchScore: "low",
    caveat: "Each workflow step counts as an execution.",
    sourceUrl: "https://www.inngest.com/pricing",
    paidPricing: {
      planName: "Inngest Pro",
      baseMonthlyUsd: 99,
      includedQuotas: [
        fixed("jobExecutions", "executions", "month", 1_000_000),
        fixed("concurrentSteps", "steps", "concurrent", 100),
      ],
      overageRates: [
        { meter: "jobExecutions", unitSize: 1_000_000, usdPerUnitSize: 50 },
        { meter: "concurrentSteps", unitSize: 25, usdPerUnitSize: 25 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://www.inngest.com/pricing",
    },
  }),
  "upstash-qstash": provider({
    id: "upstash-qstash", name: "Upstash QStash", layer: "background_jobs",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      { meter: "dailyMessages", unit: "messages", window: "day",
        limit: { kind: "fixed", value: 500, approximate: true } },
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "The paid message rate is available after switching off the free prototype plan.",
    sourceUrl: "https://upstash.com/pricing/qstash",
    usagePricing: { meter: "dailyMessages", units: 100_000, usd: 1 },
    paidPricing: {
      planName: "Upstash QStash Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [
        { meter: "dailyMessages", unitSize: 100_000, usdPerUnitSize: 1 },
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://upstash.com/pricing/qstash",
    },
  }),
  "gemini-free": provider({
    id: "gemini-free", name: "Gemini API Free", layer: "ai_llm",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      { meter: "aiRequestsPerMinute", unit: "requests", window: "minute",
        limit: { kind: "model_range", min: 5, max: 15 } },
      { meter: "aiRequestsPerDay", unit: "requests", window: "day", limit: { kind: "model_quota" } },
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "Quotas depend on the model. Free-tier prompts may be used to improve Google products.",
    sourceUrl: "https://ai.google.dev/gemini-api/docs/rate-limits",
    paidPricing: {
      planName: "Gemini API Paid (Flash)",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [],
      tokenPricing: { inputUsdPerMillion: 0.75, outputUsdPerMillion: 3.75 },
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    },
  }),
  "groq-free": provider({
    id: "groq-free", name: "Groq API Free", layer: "ai_llm",
    additionalLayers: [], supportsRealtime: false,
    requiresCard: false, allowsCommercial: true, overageBehavior: "hard_stop",
    inactivityTrap: null, coldStartMs: 0,
    limits: [
      fixed("aiRequestsPerMinute", "requests", "minute", 30),
      fixed("aiRequestsPerDay", "requests", "day", 1_000),
      fixed("aiTokensPerDay", "tokens", "day", 200_000),
    ],
    monthlyUpgradeStartUsd: null, escapeHatchScore: "medium",
    caveat: "Long prompts can exhaust the daily token allowance before the request allowance.",
    sourceUrl: "https://console.groq.com/docs/rate-limits",
    paidPricing: {
      planName: "Groq Developer",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [],
      tokenPricing: { inputUsdPerMillion: 0.15, outputUsdPerMillion: 0.60 },
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://groq.com/pricing",
    },
  }),
};

export const PROVIDER_LIST: readonly Provider[] = Object.values(PROVIDERS);

export function supportsLayer(entry: Provider, layer: Layer): boolean {
  return entry.layer === layer || entry.additionalLayers.includes(layer);
}

export type PolicyViolation = "commercial_use" | "card_required";

export function getPolicyViolations(
  entry: Provider,
  spec: Pick<WorkloadSpec, "useMode" | "noCreditCard">,
): PolicyViolation[] {
  const violations: PolicyViolation[] = [];
  if (spec.useMode === "commercial" && !entry.allowsCommercial) {
    violations.push("commercial_use");
  }
  if (spec.noCreditCard && entry.requiresCard) {
    violations.push("card_required");
  }
  return violations;
}
