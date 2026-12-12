#!/usr/bin/env node

// src/lib/mcp/cli.ts
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

// src/lib/registry/providers.ts
var KB = 1e3;
var MB = 1e6;
var GB = 1e9;
var verifiedDate = "2026-12-07";
var paidVerifiedDate = "2026-12-09";
function fixed(meter, unit, window, value) {
  return { meter, unit, window, limit: { kind: "fixed", value } };
}
function provider(entry) {
  return { ...entry, verifiedDate };
}
var PROVIDERS = {
  "vercel-hobby": provider({
    id: "vercel-hobby",
    name: "Vercel Hobby",
    layer: "frontend_compute",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: false,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("computeTransfer", "bytes", "month", 100 * GB),
      fixed("originTransfer", "bytes", "month", 10 * GB),
      fixed("monthlyRequests", "requests", "month", 1e6),
      fixed("cpuHours", "cpu_hours", "month", 4)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "Hobby is non-commercial. Origin transfer and active CPU can break before total transfer.",
    sourceUrl: "https://vercel.com/docs/plans/hobby",
    paidPricing: {
      planName: "Vercel Pro",
      baseMonthlyUsd: 20,
      includedCreditUsd: 20,
      includedQuotas: [
        fixed("computeTransfer", "bytes", "month", 1e3 * GB),
        fixed("originTransfer", "bytes", "month", 10 * GB)
      ],
      overageRates: [
        { meter: "computeTransfer", unitSize: GB, usdPerUnitSize: 0.15 },
        { meter: "originTransfer", unitSize: GB, usdPerUnitSize: 0.06 },
        { meter: "cpuHours", unitSize: 1, usdPerUnitSize: 0.128 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://vercel.com/docs/plans/pro"
    }
  }),
  "cloudflare-workers": provider({
    id: "cloudflare-workers",
    name: "Cloudflare Pages & Workers",
    layer: "frontend_compute",
    additionalLayers: ["backend_server"],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("builds", "builds", "month", 500),
      fixed("dailyRequests", "requests", "day", 1e5),
      fixed("requestCpu", "milliseconds", "request", 10),
      fixed("workerMemory", "bytes", "concurrent", 128 * MB)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "Workers returns Error 1027 when the daily request quota is exhausted.",
    sourceUrl: "https://developers.cloudflare.com/workers/platform/limits/",
    paidPricing: {
      planName: "Workers Paid",
      baseMonthlyUsd: 5,
      includedQuotas: [
        fixed("monthlyRequests", "requests", "month", 1e7),
        fixed("cpuHours", "cpu_hours", "month", 3e7 / 36e5)
      ],
      overageRates: [
        { meter: "monthlyRequests", unitSize: 1e6, usdPerUnitSize: 0.3 },
        { meter: "cpuHours", unitSize: 1, usdPerUnitSize: 0.072 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://developers.cloudflare.com/workers/platform/pricing/"
    }
  }),
  "render-free": provider({
    id: "render-free",
    name: "Render Free",
    layer: "backend_server",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "pauses",
    inactivityTrap: "Free web services spin down after 15 minutes idle and can take about 60 seconds to restart.",
    coldStartMs: 6e4,
    limits: [
      fixed("instanceHours", "instance_hours", "month", 750),
      fixed("computeTransfer", "bytes", "month", 5 * GB)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "high",
    caveat: "Render's separate free Postgres offering expires after 30 days.",
    sourceUrl: "https://render.com/docs/free",
    paidPricing: {
      planName: "Render Starter",
      baseMonthlyUsd: 7,
      includedQuotas: [
        fixed("computeTransfer", "bytes", "month", 5 * GB)
      ],
      overageRates: [
        { meter: "computeTransfer", unitSize: GB, usdPerUnitSize: 0.15 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://render.com/pricing"
    }
  }),
  "mongodb-atlas-m0": provider({
    id: "mongodb-atlas-m0",
    name: "MongoDB Atlas M0",
    layer: "database",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: "Atlas M0 pauses after 30 idle days.",
    coldStartMs: 0,
    limits: [
      fixed("databaseStorage", "bytes", "capacity", 512 * MB),
      fixed("connections", "connections", "concurrent", 500),
      fixed("dbOpsPerSecond", "operations", "second", 100),
      fixed("dbRollingEgress", "bytes", "rolling_7_days", 10 * GB)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "The operations-per-second cap can bottleneck sudden write spikes.",
    sourceUrl: "https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/",
    paidPricing: {
      planName: "Atlas Dedicated M10",
      baseMonthlyUsd: 56.94,
      includedQuotas: [
        fixed("databaseStorage", "bytes", "capacity", 10 * GB)
      ],
      overageRates: [
        { meter: "databaseStorage", unitSize: GB, usdPerUnitSize: 0.1 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://www.mongodb.com/pricing"
    }
  }),
  "supabase-free": provider({
    id: "supabase-free",
    name: "Supabase Free",
    layer: "database",
    additionalLayers: ["file_storage", "auth"],
    supportsRealtime: true,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "pauses",
    inactivityTrap: "Supabase Free projects pause after seven days of inactivity.",
    coldStartMs: 0,
    limits: [
      fixed("databaseStorage", "bytes", "capacity", 500 * MB),
      fixed("authMau", "active_users", "month", 5e4),
      fixed("mediaStorage", "bytes", "capacity", GB),
      fixed("supabaseEgress", "bytes", "month", 5 * GB)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "high",
    caveat: "The monthly egress allowance is shared across selected roles on the project.",
    sourceUrl: "https://supabase.com/pricing",
    paidPricing: {
      planName: "Supabase Pro",
      baseMonthlyUsd: 25,
      includedQuotas: [
        fixed("databaseStorage", "bytes", "capacity", 8 * GB),
        fixed("mediaStorage", "bytes", "capacity", 100 * GB),
        fixed("authMau", "active_users", "month", 1e5),
        fixed("supabaseEgress", "bytes", "month", 250 * GB)
      ],
      overageRates: [
        { meter: "databaseStorage", unitSize: GB, usdPerUnitSize: 0.125 },
        { meter: "mediaStorage", unitSize: GB, usdPerUnitSize: 0.0213 },
        { meter: "authMau", unitSize: 1, usdPerUnitSize: 325e-5 },
        { meter: "supabaseEgress", unitSize: GB, usdPerUnitSize: 0.09 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://supabase.com/pricing"
    }
  }),
  "neon-free": provider({
    id: "neon-free",
    name: "Neon Free",
    layer: "database",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: "Neon compute autosuspends after five minutes and can cold-start on the next query.",
    coldStartMs: 1e3,
    limits: [
      fixed("databaseStorage", "bytes", "capacity", GB),
      fixed("neonComputeHours", "compute_unit_hours", "month", 100)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "high",
    caveat: "The storage allowance applies per project and the free tier stalls at the cap.",
    sourceUrl: "https://neon.com/pricing",
    paidPricing: {
      planName: "Neon Launch",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [
        { meter: "databaseStorage", unitSize: GB, usdPerUnitSize: 0.35 },
        { meter: "neonComputeHours", unitSize: 1, usdPerUnitSize: 0.106 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://neon.com/pricing"
    }
  }),
  "cloudflare-r2": provider({
    id: "cloudflare-r2",
    name: "Cloudflare R2",
    layer: "file_storage",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: true,
    allowsCommercial: true,
    overageBehavior: "surprise_bill",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("mediaStorage", "bytes", "capacity", 10 * GB),
      fixed("mediaWrites", "operations", "month", 1e6),
      fixed("mediaReads", "operations", "month", 1e7),
      { meter: "mediaEgress", unit: "bytes", window: "month", limit: { kind: "unmetered" } }
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "high",
    caveat: "A card is required. Storage and operations can incur usage charges beyond the free allowance.",
    sourceUrl: "https://developers.cloudflare.com/r2/pricing/",
    paidPricing: {
      planName: "Cloudflare R2 Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [
        fixed("mediaStorage", "bytes", "capacity", 10 * GB),
        fixed("mediaWrites", "operations", "month", 1e6),
        fixed("mediaReads", "operations", "month", 1e7)
      ],
      overageRates: [
        { meter: "mediaStorage", unitSize: GB, usdPerUnitSize: 0.0185 },
        { meter: "mediaWrites", unitSize: 1e6, usdPerUnitSize: 4.5 },
        { meter: "mediaReads", unitSize: 1e6, usdPerUnitSize: 0.36 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://developers.cloudflare.com/r2/pricing/"
    }
  }),
  "upstash-blob": provider({
    id: "upstash-blob",
    name: "Upstash Blob",
    layer: "file_storage",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("mediaStorage", "bytes", "capacity", GB),
      fixed("mediaReads", "operations", "month", 1e4),
      fixed("mediaWrites", "operations", "month", 2e3),
      fixed("mediaEgress", "bytes", "month", 10 * GB)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "Reads or writes can exhaust the allowance before egress does.",
    sourceUrl: "https://upstash.com/pricing",
    paidPricing: {
      planName: "Upstash Blob Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [
        fixed("mediaEgress", "bytes", "month", 1e3 * GB)
      ],
      overageRates: [
        { meter: "mediaStorage", unitSize: GB, usdPerUnitSize: 0.02 },
        { meter: "mediaReads", unitSize: 1e6, usdPerUnitSize: 0.3 },
        { meter: "mediaWrites", unitSize: 1e6, usdPerUnitSize: 4.5 },
        { meter: "mediaEgress", unitSize: GB, usdPerUnitSize: 0.02 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://upstash.com/pricing"
    }
  }),
  "clerk-hobby": provider({
    id: "clerk-hobby",
    name: "Clerk Hobby",
    layer: "auth",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("retainedUsers", "retained_users", "month", 5e4),
      fixed("organizations", "organizations", "capacity", 100)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "low",
    caveat: "Clerk branding remains on Hobby and the spec documents a one-month grace period at the cap.",
    sourceUrl: "https://clerk.com/pricing",
    paidPricing: {
      planName: "Clerk Pro",
      baseMonthlyUsd: 25,
      includedQuotas: [
        fixed("retainedUsers", "retained_users", "month", 5e4)
      ],
      overageRates: [
        { meter: "retainedUsers", unitSize: 1, usdPerUnitSize: 0.02 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://clerk.com/pricing"
    }
  }),
  "better-auth": provider({
    id: "better-auth",
    name: "Better Auth (Self-Hosted)",
    layer: "auth",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      { meter: "authMau", unit: "active_users", window: "month", limit: { kind: "unmetered" } }
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "high",
    caveat: "Self-hosted auth adds storage and read/write work to the selected database.",
    sourceUrl: "https://www.better-auth.com/docs/installation"
  }),
  "upstash-redis": provider({
    id: "upstash-redis",
    name: "Upstash Redis",
    layer: "cache",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("cacheStorage", "bytes", "capacity", 250 * MB),
      fixed("cacheCommands", "commands", "month", 5e5)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "high",
    caveat: "Polling or per-request rate limiting can hit the command quota quickly.",
    sourceUrl: "https://upstash.com/pricing/redis",
    paidPricing: {
      planName: "Upstash Redis Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [
        { meter: "cacheCommands", unitSize: 1e5, usdPerUnitSize: 0.2 },
        { meter: "cacheStorage", unitSize: GB, usdPerUnitSize: 0.25 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://upstash.com/pricing/redis"
    }
  }),
  "inngest-free": provider({
    id: "inngest-free",
    name: "Inngest Free",
    layer: "background_jobs",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "pauses",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("jobExecutions", "executions", "month", 5e4),
      fixed("jobEvents", "events", "month", 5e5),
      fixed("concurrentSteps", "steps", "concurrent", 5)
    ],
    monthlyUpgradeStartUsd: 99,
    escapeHatchScore: "low",
    caveat: "Each workflow step counts as an execution.",
    sourceUrl: "https://www.inngest.com/pricing",
    paidPricing: {
      planName: "Inngest Pro",
      baseMonthlyUsd: 99,
      includedQuotas: [
        fixed("jobExecutions", "executions", "month", 1e6),
        fixed("concurrentSteps", "steps", "concurrent", 100)
      ],
      overageRates: [
        { meter: "jobExecutions", unitSize: 1e6, usdPerUnitSize: 50 },
        { meter: "concurrentSteps", unitSize: 25, usdPerUnitSize: 25 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://www.inngest.com/pricing"
    }
  }),
  "upstash-qstash": provider({
    id: "upstash-qstash",
    name: "Upstash QStash",
    layer: "background_jobs",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      {
        meter: "dailyMessages",
        unit: "messages",
        window: "day",
        limit: { kind: "fixed", value: 500, approximate: true }
      }
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "The paid message rate is available after switching off the free prototype plan.",
    sourceUrl: "https://upstash.com/pricing/qstash",
    usagePricing: { meter: "dailyMessages", units: 1e5, usd: 1 },
    paidPricing: {
      planName: "Upstash QStash Pay-As-You-Go",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [
        { meter: "dailyMessages", unitSize: 1e5, usdPerUnitSize: 1 }
      ],
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://upstash.com/pricing/qstash"
    }
  }),
  "gemini-free": provider({
    id: "gemini-free",
    name: "Gemini API Free",
    layer: "ai_llm",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      {
        meter: "aiRequestsPerMinute",
        unit: "requests",
        window: "minute",
        limit: { kind: "model_range", min: 5, max: 15 }
      },
      { meter: "aiRequestsPerDay", unit: "requests", window: "day", limit: { kind: "model_quota" } }
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "Quotas depend on the model. Free-tier prompts may be used to improve Google products.",
    sourceUrl: "https://ai.google.dev/gemini-api/docs/rate-limits",
    paidPricing: {
      planName: "Gemini API Paid (Flash)",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [],
      tokenPricing: { inputUsdPerMillion: 0.75, outputUsdPerMillion: 3.75 },
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://ai.google.dev/gemini-api/docs/pricing"
    }
  }),
  "groq-free": provider({
    id: "groq-free",
    name: "Groq API Free",
    layer: "ai_llm",
    additionalLayers: [],
    supportsRealtime: false,
    requiresCard: false,
    allowsCommercial: true,
    overageBehavior: "hard_stop",
    inactivityTrap: null,
    coldStartMs: 0,
    limits: [
      fixed("aiRequestsPerMinute", "requests", "minute", 30),
      fixed("aiRequestsPerDay", "requests", "day", 1e3),
      fixed("aiTokensPerDay", "tokens", "day", 2e5)
    ],
    monthlyUpgradeStartUsd: null,
    escapeHatchScore: "medium",
    caveat: "Long prompts can exhaust the daily token allowance before the request allowance.",
    sourceUrl: "https://console.groq.com/docs/rate-limits",
    paidPricing: {
      planName: "Groq Developer",
      baseMonthlyUsd: 0,
      includedQuotas: [],
      overageRates: [],
      tokenPricing: { inputUsdPerMillion: 0.15, outputUsdPerMillion: 0.6 },
      verifiedDate: paidVerifiedDate,
      sourceUrl: "https://groq.com/pricing"
    }
  })
};
var PROVIDER_LIST = Object.values(PROVIDERS);
function supportsLayer(entry, layer) {
  return entry.layer === layer || entry.additionalLayers.includes(layer);
}
function getPolicyViolations(entry, spec) {
  const violations = [];
  if (spec.useMode === "commercial" && !entry.allowsCommercial) {
    violations.push("commercial_use");
  }
  if (spec.noCreditCard && entry.requiresCard) {
    violations.push("card_required");
  }
  return violations;
}

// src/lib/workload.ts
var DEFAULT_SIMULATION_ASSUMPTIONS = Object.freeze({
  buildsPerMonth: null,
  workerMemoryMb: null,
  computeResponseKb: 10,
  vercelOriginTransferShare: 0.5,
  renderInstanceHoursPerMonth: 720,
  dbConnectionsPerViralVisitor: 1,
  neonComputeMsPerOperation: 2,
  neonComputeUnits: 1,
  retainedUserShare: 1,
  clerkOrganizations: null,
  mediaUploadsPerUser: 1,
  cacheKbPerUser: 1,
  cacheCommandsPerRequest: 1,
  cacheHitRatio: 0.75,
  jobTriggersPerSession: 1,
  jobStepDurationMs: 1e3,
  aiTokensPerCall: 1e3,
  aiInputTokenShare: 0.7,
  geminiRequestsPerMinute: 5,
  geminiRequestsPerDay: null,
  viralComputeMsPerRequest: null,
  asyncQueueOffload: false,
  offloadedComputeMs: 2,
  llmFailoverEnabled: false
});

// src/lib/simulator/usage.ts
var DAYS_PER_MONTH = 30;
var MINUTES_PER_SPIKE = 5;
var SECONDS_PER_SPIKE = MINUTES_PER_SPIKE * 60;
var MS_PER_HOUR = 36e5;
function calculateUsage(selection, workload, assumptions, mau, mode, storageMonths = mode === "storage_creep" ? 12 : 1, cacheShieldActive = true) {
  const viral = mode === "viral_spike";
  const indexOverhead = mode === "storage_creep" ? 1.35 : 1;
  const viralVisitors = viral && mau > 0 ? Math.max(150, Math.ceil(mau * 0.05)) : 0;
  const sessions = mau * workload.sessionsPerUserPerMonth;
  const apiRequests = sessions * workload.apiRequestsPerSession;
  const authWork = selection.auth === "better-auth";
  const cacheHitRatio = selection.cache !== void 0 && cacheShieldActive ? assumptions.cacheHitRatio : 0;
  const rawDbReads = sessions * (workload.readsPerSession + Number(authWork));
  const dbReads = rawDbReads * (1 - cacheHitRatio);
  const dbWrites = sessions * workload.writesPerSession + (authWork ? mau : 0);
  const dbEgress = dbReads * workload.avgDbRowKb * KB;
  const operationsPerViralVisit = (workload.readsPerSession + Number(authWork)) * (1 - cacheHitRatio) + workload.writesPerSession + Number(authWork);
  const uploadCount = workload.avgMediaUploadMbPerUser > 0 ? assumptions.mediaUploadsPerUser : 0;
  const mediaBytes = uploadCount > 0 ? mau * workload.avgMediaUploadMbPerUser * MB : 0;
  const deliveriesPerUpload = mode === "egress" ? workload.avgMediaViewsPerUpload : 1;
  const mediaEgress = mediaBytes * deliveriesPerUpload;
  const offloadActive = assumptions.asyncQueueOffload && selection.background_jobs !== void 0;
  const effectiveJobSteps = offloadActive ? Math.max(2, workload.bgJobStepsPerTrigger) : workload.bgJobStepsPerTrigger;
  const monthlyJobs = sessions * assumptions.jobTriggersPerSession;
  const monthlyAiCalls = mau * workload.aiCallsPerUserPerMonth;
  const callsPerVisit = workload.sessionsPerUserPerMonth > 0 ? workload.aiCallsPerUserPerMonth / workload.sessionsPerUserPerMonth : workload.aiCallsPerUserPerMonth;
  const spikeAiCalls = viralVisitors * callsPerVisit;
  const viralDbConnections = operationsPerViralVisit > 0 ? viralVisitors * assumptions.dbConnectionsPerViralVisitor : 0;
  const dailyAiCalls = Math.max(monthlyAiCalls / DAYS_PER_MONTH, spikeAiCalls);
  return (layers) => {
    const hostsFrontend = layers.includes("frontend_compute");
    const hostsBackend = layers.includes("backend_server");
    const database = layers.includes("database");
    const storage = layers.includes("file_storage");
    const auth = layers.includes("auth");
    const frontendOnly = hostsFrontend && selection.backend_server !== void 0 && !hostsBackend;
    const requestsPerVisit = frontendOnly ? 1 : workload.apiRequestsPerSession;
    const computeRequests = sessions * requestsPerVisit;
    const responseBytes = computeRequests * assumptions.computeResponseKb * KB;
    const rawCpuPerRequest = viral ? assumptions.viralComputeMsPerRequest ?? workload.avgComputeMsPerRequest : workload.avgComputeMsPerRequest;
    const cpuPerRequest = offloadActive ? Math.min(rawCpuPerRequest, assumptions.offloadedComputeMs) : rawCpuPerRequest;
    return {
      computeTransfer: responseBytes,
      originTransfer: responseBytes * assumptions.vercelOriginTransferShare,
      monthlyRequests: computeRequests,
      cpuHours: computeRequests * cpuPerRequest / MS_PER_HOUR,
      builds: assumptions.buildsPerMonth,
      dailyRequests: Math.max(computeRequests / DAYS_PER_MONTH, viralVisitors * requestsPerVisit),
      requestCpu: computeRequests > 0 || viralVisitors * requestsPerVisit > 0 ? cpuPerRequest : 0,
      workerMemory: assumptions.workerMemoryMb === null ? null : assumptions.workerMemoryMb * MB,
      instanceHours: assumptions.renderInstanceHoursPerMonth,
      databaseStorage: database ? mau * workload.avgDbRowKb * KB * (storageMonths + Number(authWork)) * indexOverhead : 0,
      connections: viral ? viralDbConnections : null,
      dbOpsPerSecond: viral ? viralVisitors * operationsPerViralVisit / SECONDS_PER_SPIKE : null,
      dbRollingEgress: dbEgress * 7 / DAYS_PER_MONTH,
      supabaseEgress: (database ? dbEgress : 0) + (storage ? mediaEgress : 0),
      neonComputeHours: (dbReads + dbWrites) * assumptions.neonComputeMsPerOperation * assumptions.neonComputeUnits / MS_PER_HOUR,
      mediaStorage: storage ? mediaBytes * storageMonths : 0,
      mediaReads: storage ? mau * uploadCount * deliveriesPerUpload : 0,
      mediaWrites: storage ? mau * uploadCount : 0,
      mediaEgress: storage ? mediaEgress : 0,
      authMau: auth ? mau : 0,
      retainedUsers: auth ? mau * assumptions.retainedUserShare : 0,
      organizations: assumptions.clerkOrganizations,
      cacheStorage: mau * assumptions.cacheKbPerUser * KB,
      cacheCommands: apiRequests * assumptions.cacheCommandsPerRequest,
      jobExecutions: monthlyJobs * effectiveJobSteps,
      jobEvents: monthlyJobs,
      concurrentSteps: viral ? viralVisitors * assumptions.jobTriggersPerSession * effectiveJobSteps * assumptions.jobStepDurationMs / (SECONDS_PER_SPIKE * 1e3) : null,
      dailyMessages: Math.max(monthlyJobs / DAYS_PER_MONTH, viralVisitors * assumptions.jobTriggersPerSession),
      aiRequestsPerMinute: viral ? spikeAiCalls / MINUTES_PER_SPIKE : null,
      aiRequestsPerDay: dailyAiCalls,
      aiTokensPerDay: dailyAiCalls * assumptions.aiTokensPerCall
    };
  };
}

// src/lib/simulator/cost.ts
function estimateProviderPaidCost(provider2, monthlyUsage, assumptions) {
  if (provider2.id === "better-auth") {
    return {
      providerId: provider2.id,
      planName: "Self-hosted",
      baseMonthlyUsd: 0,
      grossOverageUsd: 0,
      creditAppliedUsd: 0,
      netOverageUsd: 0,
      totalMonthlyUsd: 0,
      items: [],
      sourceUrl: provider2.sourceUrl
    };
  }
  const paid = provider2.paidPricing;
  if (!paid) return null;
  const includedByMeter = /* @__PURE__ */ new Map();
  for (const quota of paid.includedQuotas) {
    if (quota.limit.kind === "fixed") {
      includedByMeter.set(quota.meter, quota.limit.value);
    }
  }
  const items = [];
  for (const rate of paid.overageRates) {
    const rawUsage = monthlyUsage[rate.meter];
    if (rawUsage == null) continue;
    const monthlyValue = rate.meter === "dailyMessages" ? rawUsage * DAYS_PER_MONTH : rawUsage;
    const included = includedByMeter.get(rate.meter) ?? 0;
    const billableUnits = Math.max(0, monthlyValue - included);
    if (billableUnits <= 0) continue;
    const usd = billableUnits / rate.unitSize * rate.usdPerUnitSize;
    items.push({ meter: rate.meter, billableUnits, usd });
  }
  if (paid.tokenPricing && monthlyUsage.aiTokensPerDay != null) {
    const monthlyTokens = monthlyUsage.aiTokensPerDay * DAYS_PER_MONTH;
    if (monthlyTokens > 0) {
      const inputTokens = monthlyTokens * assumptions.aiInputTokenShare;
      const outputTokens = monthlyTokens * (1 - assumptions.aiInputTokenShare);
      const usd = inputTokens / 1e6 * paid.tokenPricing.inputUsdPerMillion + outputTokens / 1e6 * paid.tokenPricing.outputUsdPerMillion;
      items.push({ meter: "tokens", billableUnits: monthlyTokens, usd });
    }
  }
  const grossOverageUsd = items.reduce((sum, item) => sum + item.usd, 0);
  const creditAppliedUsd = Math.min(grossOverageUsd, paid.includedCreditUsd ?? 0);
  const netOverageUsd = grossOverageUsd - creditAppliedUsd;
  return {
    providerId: provider2.id,
    planName: paid.planName,
    baseMonthlyUsd: paid.baseMonthlyUsd,
    grossOverageUsd,
    creditAppliedUsd,
    netOverageUsd,
    totalMonthlyUsd: paid.baseMonthlyUsd + netOverageUsd,
    items,
    sourceUrl: paid.sourceUrl
  };
}

// src/lib/simulator/simulate.ts
var MAX_BREAKING_MAU = 1e6;
function selectedProviders(selection) {
  const groups = /* @__PURE__ */ new Map();
  for (const layer of Object.keys(selection).sort()) {
    const id = selection[layer];
    if (id === void 0) continue;
    const provider2 = PROVIDERS[id];
    if (!provider2 || !supportsLayer(provider2, layer)) {
      throw new RangeError(`Provider "${id}" does not support "${layer}".`);
    }
    const existing = groups.get(id);
    if (existing) {
      existing.layers.push(layer);
    } else {
      groups.set(id, { provider: provider2, layers: [layer] });
    }
  }
  return [...groups.values()];
}
function effectiveLimit(quota, assumptions) {
  switch (quota.limit.kind) {
    case "fixed":
      return quota.limit.value;
    case "unmetered":
      return null;
    case "model_range":
      if (!Number.isInteger(assumptions.geminiRequestsPerMinute) || assumptions.geminiRequestsPerMinute < quota.limit.min || assumptions.geminiRequestsPerMinute > quota.limit.max) {
        throw new RangeError("Gemini RPM must be within the documented model range.");
      }
      return assumptions.geminiRequestsPerMinute;
    case "model_quota":
      return assumptions.geminiRequestsPerDay;
  }
}
function atLeast(ratio, threshold) {
  return ratio >= threshold || threshold - ratio <= 4 * Number.EPSILON * threshold;
}
function metricStatus(ratio) {
  if (atLeast(ratio, 1)) return "broken";
  return atLeast(ratio, 0.7) ? "warning" : "ok";
}
function firstBreakingMau(isBroken) {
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
function estimateCost(provider2, brokenMetrics, policyViolations, monthlyUsage) {
  if (policyViolations.length > 0) return { kind: "unknown", usd: null };
  if (brokenMetrics.length === 0) return { kind: "free", usd: 0 };
  const pricing = provider2.usagePricing;
  if (pricing && brokenMetrics.every((metric) => metric.quota.meter === pricing.meter)) {
    const dailyUsage = monthlyUsage[pricing.meter];
    if (dailyUsage != null) {
      const billableMessages = Math.max(dailyUsage * DAYS_PER_MONTH, brokenMetrics[0].usage ?? 0);
      return {
        kind: "usage_estimate",
        usd: billableMessages * pricing.usd / pricing.units
      };
    }
  }
  return provider2.monthlyUpgradeStartUsd === null ? { kind: "unknown", usd: null } : { kind: "starting_price", usd: provider2.monthlyUpgradeStartUsd };
}
function simulate(selection, spec, mau, mode, overrides = {}) {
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
  if (assumptions.retainedUserShare > 1 || assumptions.vercelOriginTransferShare > 1 || assumptions.cacheHitRatio > 1 || assumptions.aiInputTokenShare > 1) {
    throw new RangeError("Fractional traffic shares must be between zero and one.");
  }
  if (assumptions.geminiRequestsPerDay === 0) {
    throw new RangeError("A supplied Gemini daily quota must be positive.");
  }
  const providers = selectedProviders(selection);
  const cacheProvider = selection.cache !== void 0 ? PROVIDERS[selection.cache] : null;
  const cachePolicyBroken = cacheProvider !== null && getPolicyViolations(cacheProvider, spec).length > 0;
  const cacheActiveByMau = /* @__PURE__ */ new Map();
  function isCacheActiveAt(activeUsers) {
    if (!cacheProvider || cachePolicyBroken) return false;
    const cached = cacheActiveByMau.get(activeUsers);
    if (cached !== void 0) return cached;
    const cacheUsage = calculateUsage(selection, spec.workload, assumptions, activeUsers, mode)(["cache"]);
    const active = !cacheProvider.limits.some((quota) => {
      const limit = effectiveLimit(quota, assumptions);
      const used = cacheUsage[quota.meter] ?? null;
      return used !== null && limit !== null && atLeast(used / limit, 1);
    });
    cacheActiveByMau.set(activeUsers, active);
    return active;
  }
  const usageByMau = /* @__PURE__ */ new Map();
  function usageAt(activeUsers) {
    let usage = usageByMau.get(activeUsers);
    if (!usage) {
      usage = calculateUsage(selection, spec.workload, assumptions, activeUsers, mode, void 0, isCacheActiveAt(activeUsers));
      usageByMau.set(activeUsers, usage);
    }
    return usage;
  }
  const nodes = providers.map(({ provider: provider2, layers }) => {
    const fallbackProvider = assumptions.llmFailoverEnabled && provider2.layer === "ai_llm" ? PROVIDERS[provider2.id === "gemini-free" ? "groq-free" : "gemini-free"] : null;
    const fallbackLimitByMeter = /* @__PURE__ */ new Map();
    if (fallbackProvider) {
      for (const quota of fallbackProvider.limits) {
        fallbackLimitByMeter.set(quota.meter, effectiveLimit(quota, assumptions));
      }
    }
    const limits = provider2.limits.map((quota) => {
      const base = effectiveLimit(quota, assumptions);
      const extra = fallbackLimitByMeter.get(quota.meter) ?? null;
      return base !== null && extra !== null ? base + extra : base;
    });
    const policyViolations = getPolicyViolations(provider2, spec);
    const inactivityWarning = spec.workload.isDemoOrPortfolio ? provider2.inactivityTrap : null;
    function metricsAt(activeUsers) {
      const usage = usageAt(activeUsers)(layers);
      return provider2.limits.map((quota, index) => {
        const used = usage[quota.meter] ?? null;
        const limit = limits[index];
        const ratio = used !== null && limit !== null ? used / limit : null;
        return { quota, usage: used, limit, ratio, status: ratio === null ? null : metricStatus(ratio) };
      });
    }
    const metrics = metricsAt(mau);
    const limitingMetric = metrics.reduce((largest, metric) => {
      if (metric.ratio === null || largest?.ratio != null && metric.ratio <= largest.ratio) {
        return largest;
      }
      return metric;
    }, null);
    const brokenMetrics = metrics.filter((metric) => metric.status === "broken");
    const breakingMau = policyViolations.length > 0 ? 0 : firstBreakingMau((activeUsers) => metricsAt(activeUsers).some((metric) => metric.status === "broken"));
    const breakingMeter = breakingMau !== null && breakingMau > 0 ? metricsAt(breakingMau).find((metric) => metric.status === "broken")?.quota.meter ?? null : null;
    const storageMetrics = brokenMetrics.filter(
      ({ quota }) => quota.meter === "databaseStorage" || quota.meter === "mediaStorage"
    );
    let storageBreakMonth = null;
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
    const paidUpgradeEstimate = isBroken ? estimateProviderPaidCost(provider2, projectedMonthUsage, assumptions) : null;
    let failoverNode;
    if (fallbackProvider) {
      const rpmQuota = provider2.limits.find((quota) => quota.meter === "aiRequestsPerMinute");
      const primaryRpm = rpmQuota ? effectiveLimit(rpmQuota, assumptions) : null;
      const primaryUsage = usageAt(mau)(layers);
      const usedRpm = primaryUsage.aiRequestsPerMinute ?? 0;
      const fallbackRpm = fallbackLimitByMeter.get("aiRequestsPerMinute") ?? null;
      const overflowRpm = primaryRpm !== null ? Math.max(0, usedRpm - primaryRpm) : 0;
      const overflowRatio = overflowRpm > 0 && fallbackRpm ? overflowRpm / fallbackRpm : 0;
      failoverNode = {
        providerId: fallbackProvider.id,
        status: isBroken ? "broken" : overflowRpm > 0 ? metricStatus(overflowRatio) : "ok",
        ratio: overflowRpm > 0 ? overflowRatio : limitingMetric?.ratio ?? 0
      };
    }
    return {
      providerId: provider2.id,
      layers,
      status: isBroken ? "broken" : inactivityWarning || limitingMetric?.status === "warning" ? "warning" : "ok",
      ratio: limitingMetric?.ratio ?? 0,
      metrics,
      limitingMeter: limitingMetric?.quota.meter ?? null,
      breakingMau,
      breakingMeter,
      storageBreakMonth,
      policyViolations,
      inactivityWarning,
      overageBehavior: provider2.overageBehavior,
      monthlyCost: estimateCost(provider2, brokenMetrics, policyViolations, projectedMonthUsage),
      paidUpgradeEstimate,
      ...failoverNode ? { failoverNode } : {}
    };
  });
  const firstNodeToBreak = nodes.reduce((first, node) => {
    if (node.breakingMau === null) return first;
    if (first?.breakingMau == null || node.breakingMau < first.breakingMau) return node;
    if (node.breakingMau === first.breakingMau && node.providerId < first.providerId) return node;
    return first;
  }, null);
  const knownMonthlyCostLowerBoundUsd = nodes.reduce((sum, node) => {
    const cost = node.monthlyCost;
    return sum + (cost.kind === "starting_price" || cost.kind === "usage_estimate" ? cost.usd : 0);
  }, 0);
  const monthlyCostEstimateUsd = nodes.every(({ monthlyCost }) => monthlyCost.kind === "free" || monthlyCost.kind === "usage_estimate") ? knownMonthlyCostLowerBoundUsd : null;
  const brokenNodes = nodes.filter((node) => node.status === "broken");
  const paidUpgradeMonthlyUsd = brokenNodes.every((node) => node.paidUpgradeEstimate !== null) ? brokenNodes.reduce((sum, node) => sum + (node.paidUpgradeEstimate?.totalMonthlyUsd ?? 0), 0) : null;
  return {
    mode,
    mau,
    nodes,
    firstNodeToBreak,
    monthlyCostEstimateUsd,
    knownMonthlyCostLowerBoundUsd,
    paidUpgradeMonthlyUsd
  };
}

// src/lib/registry/labels.ts
var METER_LABELS = {
  computeTransfer: "Outbound transfer",
  originTransfer: "Origin transfer",
  monthlyRequests: "Monthly requests",
  cpuHours: "Active CPU hours",
  builds: "Monthly builds",
  dailyRequests: "Daily requests",
  requestCpu: "CPU per request",
  workerMemory: "Worker memory",
  instanceHours: "Instance hours",
  databaseStorage: "Database storage",
  connections: "Concurrent connections",
  dbOpsPerSecond: "Operations per second",
  dbRollingEgress: "Seven-day database egress",
  supabaseEgress: "Shared egress",
  neonComputeHours: "Compute unit hours",
  mediaStorage: "Media storage",
  mediaReads: "Media reads",
  mediaWrites: "Media writes",
  mediaEgress: "Media egress",
  authMau: "Active users",
  retainedUsers: "Retained users",
  organizations: "Organizations",
  cacheStorage: "Cache storage",
  cacheCommands: "Cache commands",
  jobExecutions: "Job executions",
  jobEvents: "Job events",
  concurrentSteps: "Concurrent steps",
  dailyMessages: "Daily messages",
  aiRequestsPerMinute: "AI requests / minute",
  aiRequestsPerDay: "AI requests / day",
  aiTokensPerDay: "AI tokens / day"
};
function formatMeterName(meter) {
  return meter ? METER_LABELS[meter] : "Quota utilization";
}

// src/lib/solver/layers.ts
function resolveLayers(spec, options = {}) {
  const layers = ["frontend_compute", "database"];
  if (spec.stackPreference === "python_fastapi" || spec.stackPreference === "mern") {
    layers.push("backend_server");
  }
  if (spec.capabilities.auth) layers.push("auth");
  if (spec.capabilities.fileUploads) layers.push("file_storage");
  if (options.includeCache) layers.push("cache");
  if (spec.capabilities.backgroundJobs) layers.push("background_jobs");
  if (spec.capabilities.aiLlm) layers.push("ai_llm");
  return layers;
}
function eligibleProvidersForLayer(layer, spec) {
  return PROVIDER_LIST.filter((provider2) => {
    if (!supportsLayer(provider2, layer) || getPolicyViolations(provider2, spec).length > 0) {
      return false;
    }
    if (layer === "database") {
      if (spec.stackPreference === "mern" && provider2.id !== "mongodb-atlas-m0") return false;
      if (spec.capabilities.realtime && !provider2.supportsRealtime) return false;
    }
    if (layer === "backend_server" && (spec.stackPreference === "python_fastapi" || spec.stackPreference === "mern")) {
      return provider2.id === "render-free";
    }
    return true;
  });
}

// src/lib/solver/swaps.ts
var statusScore = { broken: 0, warning: 1, ok: 2 };
var runway = (mau) => mau ?? Number.POSITIVE_INFINITY;
function compareCost(a, b) {
  const aCost = a.monthlyCostEstimateUsd;
  const bCost = b.monthlyCostEstimateUsd;
  if (aCost === null && bCost === null) {
    return a.knownMonthlyCostLowerBoundUsd - b.knownMonthlyCostLowerBoundUsd;
  }
  if (aCost === null) return 1;
  if (bCost === null) return -1;
  return aCost - bCost;
}
function recommendSwaps(selection, spec, mau = spec.workload.initialMau, mode = "steady", assumptions = {}) {
  const previous = simulate(selection, spec, mau, mode, assumptions);
  const previousBreakingMau = previous.firstNodeToBreak?.breakingMau ?? null;
  const previousHasUnpricedFailure = previous.nodes.some(({ status, monthlyCost }) => status === "broken" && monthlyCost.kind !== "usage_estimate");
  const recommendations = [];
  for (const original of previous.nodes) {
    for (const layer of original.layers) {
      for (const candidate of eligibleProvidersForLayer(layer, spec)) {
        if (candidate.id === original.providerId) continue;
        if (candidate.id === "better-auth" && selection.database === void 0) continue;
        const next = { ...selection, [layer]: candidate.id };
        const simulation = simulate(next, spec, mau, mode, assumptions);
        const replacement = simulation.nodes.find((node) => node.providerId === candidate.id);
        if (!replacement) continue;
        const breakingMau = simulation.firstNodeToBreak?.breakingMau ?? null;
        const clearsInactivityWarning = original.inactivityWarning !== null && replacement.inactivityWarning === null;
        const gainsRunway = runway(breakingMau) > runway(previousBreakingMau);
        const improvesNode = runway(replacement.breakingMau) > runway(original.breakingMau) || statusScore[replacement.status] > statusScore[original.status] || clearsInactivityWarning;
        const lowersCost = compareCost(simulation, previous) < 0;
        const offersPaidPath = previousHasUnpricedFailure && simulation.monthlyCostEstimateUsd !== null && replacement.monthlyCost.kind === "usage_estimate";
        if (!offersPaidPath && (runway(breakingMau) < runway(previousBreakingMau) || !gainsRunway && !improvesNode && !lowersCost)) continue;
        recommendations.push({
          layer,
          from: original.providerId,
          to: candidate.id,
          selection: next,
          simulation,
          previousBreakingMau,
          breakingMau,
          breakingMauDelta: previousBreakingMau !== null && breakingMau !== null ? breakingMau - previousBreakingMau : null,
          clearsInactivityWarning
        });
      }
    }
  }
  return recommendations.sort((a, b) => compareCost(a.simulation, b.simulation) || Number(b.breakingMau === null) - Number(a.breakingMau === null) || (b.breakingMau ?? 0) - (a.breakingMau ?? 0) || Number(b.clearsInactivityWarning) - Number(a.clearsInactivityWarning) || a.layer.localeCompare(b.layer, "en") || a.to.localeCompare(b.to, "en"));
}

// src/lib/solver/diagnosis.ts
function diagnoseBottleneckShape(spec) {
  const { capabilities, workload, useMode, noCreditCard } = spec;
  if ((capabilities.fileUploads || workload.avgMediaUploadMbPerUser > 0) && (workload.avgMediaViewsPerUpload >= 4 || workload.avgMediaUploadMbPerUser >= 5)) {
    return {
      id: "media_egress",
      label: "Media / Egress-Heavy",
      summary: "Bandwidth amplification from repeated asset views breaks shared-egress free tiers before compute or DB storage."
    };
  }
  if (capabilities.aiLlm || workload.aiCallsPerUserPerMonth > 0) {
    return {
      id: "burst_ai",
      label: "Burst / Viral AI",
      summary: "LLM requests-per-minute limits and synchronous 10 ms serverless CPU caps collide under traffic spikes."
    };
  }
  if (capabilities.backgroundJobs || workload.bgJobStepsPerTrigger > 0) {
    return {
      id: "background_jobs",
      label: "Always-On Background Jobs",
      summary: "Multi-step workflow executions multiply quickly against free job ceilings and steep paid tier jumps."
    };
  }
  if (workload.readsPerSession >= 8 && workload.readsPerSession >= Math.max(1, workload.writesPerSession) * 2) {
    return {
      id: "read_heavy_feed",
      label: "Read-Heavy Feed",
      summary: "High read-to-write ratios exhaust DB egress and compute unit hours unless shielded by a cache layer."
    };
  }
  if (useMode === "commercial" || noCreditCard) {
    return {
      id: "commercial_no_card",
      label: "Commercial / No-Card",
      summary: "Policy restrictions eliminate non-commercial hobby hosts and card-gated object stores before traffic scales."
    };
  }
  return {
    id: "balanced_mvp",
    label: "Balanced MVP",
    summary: "Steady compute requests and baseline database growth govern your initial free-tier runway."
  };
}
function buildGrowthLadder(selection, spec, mode = "steady", assumptions = {}) {
  const mau = Math.max(100, spec.workload.initialMau);
  const sim = simulate(selection, spec, mau, mode, assumptions);
  const orderedBreaks = [...sim.nodes].filter((node) => node.breakingMau !== null).sort((a, b) => a.breakingMau - b.breakingMau || a.providerId.localeCompare(b.providerId, "en"));
  const first = orderedBreaks[0] ?? null;
  const second = orderedBreaks.find((node) => node.providerId !== first?.providerId) ?? null;
  const stage1Viable = first === null || first.breakingMau > 100;
  const stage1 = {
    stage: 1,
    title: "Launch ($0/mo)",
    triggerMau: 100,
    providerId: null,
    headline: stage1Viable ? "Ship at $0.00/mo with zero paid infrastructure" : "Resolve zero-user / baseline cliff before launch",
    detail: stage1Viable ? first ? `All ${sim.nodes.length} selected layers run free until ${first.breakingMau.toLocaleString("en-US")} MAU.` : `All ${sim.nodes.length} selected layers stay within free ceilings across the 1M MAU model range.` : `${PROVIDERS[first.providerId].name} hits its limit at ${first.breakingMau.toLocaleString("en-US")} MAU (${first.policyViolations.length > 0 ? "policy restriction" : first.breakingMeter ?? "quota"}).`,
    estimatedMonthlyUsd: stage1Viable ? 0 : null,
    escapeSwap: null
  };
  let stage2;
  if (!first) {
    stage2 = {
      stage: 2,
      title: "First Real Upgrade",
      triggerMau: null,
      providerId: null,
      headline: "No paid upgrade triggered in modeled range",
      detail: "Your current workload stays inside every selected provider's free allowance up to 1,000,000 MAU.",
      estimatedMonthlyUsd: 0,
      escapeSwap: null
    };
  } else {
    const provider2 = PROVIDERS[first.providerId];
    const atBreakSim = simulate(selection, spec, Math.max(1, first.breakingMau), mode, assumptions);
    const brokenAtTrigger = atBreakSim.nodes.find((node) => node.providerId === first.providerId);
    const upgrade = brokenAtTrigger?.paidUpgradeEstimate ?? null;
    const swaps = recommendSwaps(selection, spec, Math.max(100, first.breakingMau), mode, assumptions).filter((swap) => swap.from === first.providerId);
    const stage2Meter = first.policyViolations.length > 0 ? "policy restriction" : formatMeterName(first.breakingMeter).toLowerCase();
    stage2 = {
      stage: 2,
      title: "First Real Upgrade",
      triggerMau: first.breakingMau,
      providerId: first.providerId,
      headline: first.breakingMau === 0 ? `Swap ${provider2.name} immediately (policy break at 0 MAU)` : upgrade ? `At ~${first.breakingMau.toLocaleString("en-US")} MAU, upgrade ${provider2.name} (${upgrade.planName})` : `At ~${first.breakingMau.toLocaleString("en-US")} MAU, ${provider2.name} hits its ${stage2Meter} limit`,
      detail: upgrade ? `Keep every other layer at $0 and move only ${provider2.name} to ${upgrade.planName} (~$${upgrade.totalMonthlyUsd.toFixed(2)}/mo at break point).` : `${provider2.name} has no published flat self-serve upgrade rate; consider swapping layers or gating usage.`,
      estimatedMonthlyUsd: upgrade?.totalMonthlyUsd ?? null,
      escapeSwap: swaps[0] ?? null
    };
  }
  let stage3;
  if (!second) {
    stage3 = {
      stage: 3,
      title: "Next Bottleneck",
      triggerMau: null,
      providerId: null,
      headline: "No secondary bottleneck inside modeled range",
      detail: "After resolving the primary bottleneck, remaining layers stay clear across the modeled traffic curve.",
      estimatedMonthlyUsd: null,
      escapeSwap: null
    };
  } else {
    const provider2 = PROVIDERS[second.providerId];
    const atSecondSim = simulate(selection, spec, Math.max(1, second.breakingMau), mode, assumptions);
    const brokenSecond = atSecondSim.nodes.find((node) => node.providerId === second.providerId);
    const upgrade = brokenSecond?.paidUpgradeEstimate ?? null;
    const swaps = recommendSwaps(selection, spec, Math.max(100, second.breakingMau), mode, assumptions).filter((swap) => swap.from === second.providerId);
    const stage3Meter = formatMeterName(second.breakingMeter).toLowerCase();
    stage3 = {
      stage: 3,
      title: "Next Bottleneck",
      triggerMau: second.breakingMau,
      providerId: second.providerId,
      headline: `At ~${second.breakingMau.toLocaleString("en-US")} MAU, ${provider2.name} breaks next (${stage3Meter})`,
      detail: swaps[0] ? `Escape hatch: swap ${provider2.name} to ${PROVIDERS[swaps[0].to].name} to extend runway, or upgrade ${upgrade ? `to ${upgrade.planName} (~$${upgrade.totalMonthlyUsd.toFixed(2)}/mo)` : "your plan"}.` : upgrade ? `Upgrade ${provider2.name} to ${upgrade.planName} (~$${upgrade.totalMonthlyUsd.toFixed(2)}/mo at trigger).` : `Plan capacity or caching ahead of ${second.breakingMau.toLocaleString("en-US")} MAU on ${provider2.name}.`,
      estimatedMonthlyUsd: upgrade?.totalMonthlyUsd ?? null,
      escapeSwap: swaps[0] ?? null
    };
  }
  return [stage1, stage2, stage3];
}

// src/lib/solver/solve.ts
function budgetStatus(simulation, mode) {
  const brokenNodes = simulation.nodes.filter((node) => node.status === "broken");
  if (brokenNodes.length === 0) return "within_budget";
  if (mode === "zero") return "exceeds_budget";
  if (mode === "under_25" && simulation.knownMonthlyCostLowerBoundUsd >= 25) return "exceeds_budget";
  if (brokenNodes.some((node) => node.monthlyCost.kind !== "usage_estimate")) return "undetermined";
  const estimate = simulation.monthlyCostEstimateUsd;
  return mode === "scale" || estimate !== null && estimate < 25 ? "within_budget" : "undetermined";
}
var budgetRank = {
  within_budget: 0,
  undetermined: 1,
  exceeds_budget: 2
};
var escapeScore = { high: 3, medium: 2, low: 1 };
function compareCandidates(a, b, budget) {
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
function solve(spec, mode = "steady", assumptions = {}) {
  const notices = [];
  if (spec.capabilities.payments) {
    notices.push({
      severity: "info",
      code: "payments_transaction_fees",
      message: "Payment providers charge transaction fees. Those fees are separate from the infrastructure estimate."
    });
  }
  let selections = [{}];
  for (const layer of resolveLayers(spec)) {
    const eligible = eligibleProvidersForLayer(layer, spec);
    if (eligible.length === 0) {
      notices.push({
        severity: "error",
        code: "layer_unavailable",
        layer,
        message: `No ${layer} provider meets the selected stack, capabilities, and policies.`
      });
      continue;
    }
    const next = selections.flatMap((selection) => eligible.filter((provider2) => provider2.id !== "better-auth" || selection.database !== void 0).map((provider2) => ({ ...selection, [layer]: provider2.id })));
    if (next.length > 0) selections = next;
  }
  const mau = spec.budgetMode === "zero" ? Math.max(100, spec.workload.initialMau) : spec.workload.initialMau;
  const candidates = selections.map((selection) => {
    const simulation = simulate(selection, spec, mau, mode, assumptions);
    return {
      selection,
      simulation,
      budgetStatus: budgetStatus(simulation, spec.budgetMode),
      migrationScore: simulation.nodes.reduce((score, { providerId }) => score + escapeScore[PROVIDERS[providerId].escapeHatchScore], 0)
    };
  });
  candidates.sort((a, b) => compareCandidates(a, b, spec.budgetMode));
  const best = candidates[0];
  const missingLayer = notices.some((notice) => notice.severity === "error");
  const impossibleAtZero = spec.budgetMode === "zero" && !missingLayer && candidates.every(({ simulation }) => (simulation.firstNodeToBreak?.breakingMau ?? Infinity) <= 100);
  const cheapestSwap = recommendSwaps(best.selection, spec, mau, mode, assumptions)[0] ?? null;
  let minimumViableBudgetUsd = null;
  if (impossibleAtZero) {
    for (const candidate of candidates) {
      const at100 = mau === 100 ? candidate.simulation : simulate(candidate.selection, spec, 100, mode, assumptions);
      const estimate = at100.monthlyCostEstimateUsd;
      if (budgetStatus(at100, "scale") === "within_budget" && estimate !== null && (minimumViableBudgetUsd === null || estimate < minimumViableBudgetUsd)) {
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
    cheapestSwap
  };
}

// src/lib/solver/speedrun.ts
var escapeScoreValue = { high: 3, medium: 2, low: 1 };
function buildSelections(spec, includeCache) {
  let selections = [{}];
  for (const layer of resolveLayers(spec, { includeCache })) {
    const eligible = eligibleProvidersForLayer(layer, spec);
    if (eligible.length === 0) continue;
    const next = selections.flatMap((selection) => eligible.filter((provider2) => provider2.id !== "better-auth" || selection.database !== void 0).map((provider2) => ({ ...selection, [layer]: provider2.id })));
    if (next.length > 0) selections = next;
  }
  return selections;
}
function evaluateCandidates(spec, mode, assumptions) {
  const mau = Math.max(100, spec.workload.initialMau);
  const rawSelections = [
    ...buildSelections(spec, false),
    ...buildSelections(spec, true)
  ];
  return rawSelections.map((selection) => {
    const simulation = simulate(selection, spec, mau, mode, assumptions);
    const coreNodes = simulation.nodes.filter((node) => !node.layers.every((layer) => layer === "cache"));
    const scoredNodes = coreNodes.length > 0 ? coreNodes : simulation.nodes;
    const migrationScore = scoredNodes.reduce(
      (score, { providerId }) => score + escapeScoreValue[PROVIDERS[providerId].escapeHatchScore],
      0
    );
    return {
      selection,
      simulation,
      breakingMau: simulation.firstNodeToBreak?.breakingMau ?? null,
      migrationScore,
      averageEscapeScore: scoredNodes.length > 0 ? migrationScore / scoredNodes.length : 0
    };
  });
}
function runwayRank(mau) {
  return mau ?? MAX_BREAKING_MAU + 1;
}
function toWinner(category, candidate, baselineBreakingMau) {
  const breakingMauGain = baselineBreakingMau !== null && candidate.breakingMau !== null ? candidate.breakingMau - baselineBreakingMau : null;
  return {
    category,
    selection: candidate.selection,
    simulation: candidate.simulation,
    breakingMau: candidate.breakingMau,
    baselineBreakingMau,
    breakingMauGain,
    usedCacheShield: candidate.selection.cache !== void 0,
    averageEscapeScore: candidate.averageEscapeScore
  };
}
function solveSpeedrun(spec, mode = "steady", assumptions = {}) {
  const baseline = solve({ ...spec, budgetMode: "zero" }, mode, assumptions);
  const baselineBreakingMau = baseline.simulation.firstNodeToBreak?.breakingMau ?? null;
  const cardAllowedSpec = { ...spec, budgetMode: "zero", noCreditCard: false };
  const cardCandidates = evaluateCandidates(cardAllowedSpec, mode, assumptions);
  cardCandidates.sort((a, b) => runwayRank(b.breakingMau) - runwayRank(a.breakingMau) || b.migrationScore - a.migrationScore || a.simulation.nodes.length - b.simulation.nodes.length);
  const noCardSpec = { ...spec, budgetMode: "zero", noCreditCard: true };
  const noCardCandidates = evaluateCandidates(noCardSpec, mode, assumptions);
  noCardCandidates.sort((a, b) => runwayRank(b.breakingMau) - runwayRank(a.breakingMau) || b.migrationScore - a.migrationScore || a.simulation.nodes.length - b.simulation.nodes.length);
  const portabilityPool = evaluateCandidates({ ...spec, budgetMode: "zero" }, mode, assumptions);
  portabilityPool.sort((a, b) => b.averageEscapeScore - a.averageEscapeScore || runwayRank(b.breakingMau) - runwayRank(a.breakingMau) || a.simulation.nodes.length - b.simulation.nodes.length);
  return {
    baselineSelection: baseline.selection,
    baselineBreakingMau,
    maxRunway: toWinner("max_runway", cardCandidates[0], baselineBreakingMau),
    noCard: toWinner("no_card", noCardCandidates[0], baselineBreakingMau),
    lowLockIn: toWinner("low_lock_in", portabilityPool[0], baselineBreakingMau)
  };
}

// src/lib/solver/wiring.ts
function deriveWiringRules(selection, spec, assumptions) {
  const rules = [];
  const compute = selection.frontend_compute;
  const backend = selection.backend_server;
  const db = selection.database;
  const storage = selection.file_storage;
  const auth = selection.auth;
  const cache = selection.cache;
  const jobs = selection.background_jobs;
  const ai = selection.ai_llm;
  if (compute === "cloudflare-workers" && storage === "cloudflare-r2") {
    rules.push({
      id: "workers-r2-presigned",
      pairLabel: "Cloudflare Workers + R2",
      rule: "Never proxy file uploads through Workers (hits 10 ms CPU / 128 MB RAM caps)\u2014issue presigned upload URLs straight from browser to R2.",
      providers: ["cloudflare-workers", "cloudflare-r2"]
    });
  } else if (compute === "cloudflare-workers" && storage) {
    rules.push({
      id: "workers-storage-direct",
      pairLabel: "Cloudflare Workers + Storage",
      rule: "Generate short-lived signed upload URLs in Workers and stream binary payloads directly between browser and object storage.",
      providers: ["cloudflare-workers", storage]
    });
  }
  if (cache === "upstash-redis" && db) {
    rules.push({
      id: "redis-db-cache-ttl",
      pairLabel: "Upstash Redis + Database",
      rule: "Cache public read endpoints with a short TTL (e.g. 60s) so ~75% of read traffic never burns DB compute hours, egress, or M0 ops/sec.",
      providers: ["upstash-redis", db]
    });
  }
  if (auth === "better-auth" && db) {
    rules.push({
      id: "better-auth-colocated-db",
      pairLabel: "Better Auth + Primary DB",
      rule: "Keep auth tables inside your primary database instead of adding a separate paid MAU meter; index session lookups and monitor DB storage growth.",
      providers: ["better-auth", db]
    });
  }
  if (compute === "cloudflare-workers" && ai) {
    rules.push({
      id: "workers-llm-streaming",
      pairLabel: "Cloudflare Workers + AI Model",
      rule: "Stream LLM responses immediately and keep document or PDF parsing outside Workers so active CPU stays under the 10 ms per-request limit.",
      providers: ["cloudflare-workers", ai]
    });
  }
  if (storage === "supabase-free") {
    rules.push({
      id: "supabase-storage-egress-cache",
      pairLabel: "Supabase Storage Egress",
      rule: "Serve public assets behind an edge CDN cache or immutable cache headers so repeat views do not exhaust Supabase's 5 GB shared monthly egress.",
      providers: ["supabase-free"]
    });
  }
  if (storage === "cloudflare-r2") {
    rules.push({
      id: "r2-upload-throttling",
      pairLabel: "Cloudflare R2 Guardrails",
      rule: "Enforce client-side file size caps and authenticated upload rate limits before issuing presigned URLs\u2014R2 requires a card and bills Class A/B ops past free tiers.",
      providers: ["cloudflare-r2"]
    });
  }
  if (backend === "render-free" && (db === "supabase-free" || db === "neon-free")) {
    rules.push({
      id: "render-db-cold-start",
      pairLabel: "Render Free + Postgres",
      rule: "Keep DB connection pools small and handle initial cold-start timeouts gracefully (Render spins down after 15m idle; Neon autosuspends after 5m).",
      providers: ["render-free", db]
    });
  }
  if (jobs === "inngest-free") {
    rules.push({
      id: "inngest-batch-steps",
      pairLabel: "Inngest Step Budget",
      rule: "Batch fine-grained loops into coarse workflow steps\u2014every step counts as 1 execution toward the 50k/mo ceiling before the $99/mo Pro jump.",
      providers: ["inngest-free"]
    });
  }
  if (db === "mongodb-atlas-m0") {
    rules.push({
      id: "atlas-m0-indexed-limits",
      pairLabel: "MongoDB Atlas M0 Queries",
      rule: "Enforce explicit `.limit()` bounds and compound indexes on every `.find()` query so bursts do not hit 100 ops/sec or 10 GB rolling 7-day egress.",
      providers: ["mongodb-atlas-m0"]
    });
  }
  if (spec.capabilities.payments && compute) {
    rules.push({
      id: "payments-webhook-idempotency",
      pairLabel: "Payments + Compute",
      rule: "Verify payment webhooks server-side with idempotency keys and never run long fulfillment loops synchronously inside edge request handlers.",
      providers: [compute]
    });
  }
  if (assumptions?.asyncQueueOffload && jobs) {
    rules.push({
      id: "workers-queue-offload",
      pairLabel: "Compute \u2192 Async Queue Offload",
      rule: "Enqueue slow mutations and webhook follow-ups immediately so synchronous request handlers finish under the ~2 ms edge CPU budget.",
      providers: compute ? [compute, jobs] : [jobs]
    });
  }
  if (assumptions?.llmFailoverEnabled && ai) {
    const fallbackAi = ai === "gemini-free" ? "groq-free" : "gemini-free";
    rules.push({
      id: "llm-rpm-failover",
      pairLabel: "AI Primary + RPM Failover",
      rule: "Catch primary HTTP 429 rate-limit responses cleanly and fail over requests to the secondary free LLM provider with identical streaming schema.",
      providers: [ai, fallbackAi]
    });
  }
  if (rules.length === 0) {
    rules.push({
      id: "baseline-pagination-guard",
      pairLabel: "Baseline Query Hygiene",
      rule: "Paginate every list query, set explicit cache headers on public reads, and keep credentials server-side.",
      providers: []
    });
  }
  return rules;
}

// src/lib/mri/scan.ts
var DEPENDENCY_PROVIDERS = [
  [/^@supabase\/(supabase-js|ssr|auth-helpers)/, "supabase-free", "database"],
  [/^@neondatabase\/serverless/, "neon-free", "database"],
  [/^(mongoose|mongodb)$/, "mongodb-atlas-m0", "database"],
  [/^@clerk\//, "clerk-hobby", "auth"],
  [/^better-auth$/, "better-auth", "auth"],
  [/^@upstash\/redis$/, "upstash-redis", "cache"],
  [/^@upstash\/qstash$/, "upstash-qstash", "background_jobs"],
  [/^@upstash\/blob$/, "upstash-blob", "file_storage"],
  [/^inngest$/, "inngest-free", "background_jobs"],
  [/^@google\/(generative-ai|genai)$/, "gemini-free", "ai_llm"],
  [/^groq-sdk$/, "groq-free", "ai_llm"],
  [/^@opennextjs\/cloudflare$/, "cloudflare-workers", "frontend_compute"],
  [/^@vercel\//, "vercel-hobby", "frontend_compute"]
];
var ENV_PROVIDERS = [
  [/\bMONGODB_URI\b/, "mongodb-atlas-m0", "database"],
  [/\bSUPABASE_URL\b|\bNEXT_PUBLIC_SUPABASE_URL\b/, "supabase-free", "database"],
  [/\bSUPABASE_STORAGE_BUCKET\b/, "supabase-free", "file_storage"],
  [/\bR2_ACCOUNT_ID\b|\bR2_BUCKET_NAME\b/, "cloudflare-r2", "file_storage"],
  [/\bUPSTASH_BLOB_TOKEN\b/, "upstash-blob", "file_storage"],
  [/\bCLERK_SECRET_KEY\b|\bNEXT_PUBLIC_CLERK_PUBLISHABLE_KEY\b/, "clerk-hobby", "auth"],
  [/\bBETTER_AUTH_SECRET\b/, "better-auth", "auth"],
  [/\bUPSTASH_REDIS_REST_URL\b/, "upstash-redis", "cache"],
  [/\bINNGEST_EVENT_KEY\b/, "inngest-free", "background_jobs"],
  [/\bQSTASH_TOKEN\b/, "upstash-qstash", "background_jobs"],
  [/\bGEMINI_API_KEY\b/, "gemini-free", "ai_llm"],
  [/\bGROQ_API_KEY\b/, "groq-free", "ai_llm"]
];
function basename(path2) {
  const parts = path2.split("/");
  return parts[parts.length - 1] ?? path2;
}
function lineOf(content, index) {
  return content.slice(0, index).split("\n").length;
}
function assignProvider(selection, id, preferredLayer) {
  const provider2 = PROVIDERS[id];
  const layer = preferredLayer && supportsLayer(provider2, preferredLayer) ? preferredLayer : provider2.layer;
  if (!selection[layer]) selection[layer] = id;
}
function scanRepositoryFiles(files, fallbackName = "Scanned repository") {
  const selection = {};
  const capabilities = {
    auth: false,
    payments: false,
    realtime: false,
    fileUploads: false,
    backgroundJobs: false,
    aiLlm: false
  };
  let projectName = fallbackName;
  let stackPreference = "auto";
  const findings = [];
  const allDependencies = /* @__PURE__ */ new Set();
  for (const file of files) {
    const name = basename(file.path).toLowerCase();
    if (name === "package.json") {
      try {
        const pkg = JSON.parse(file.content);
        if (typeof pkg.name === "string" && pkg.name.trim()) {
          projectName = pkg.name.trim().slice(0, 70);
        }
        for (const group of [pkg.dependencies, pkg.devDependencies]) {
          if (!group || typeof group !== "object") continue;
          for (const dep of Object.keys(group)) allDependencies.add(dep);
        }
      } catch {
      }
    } else if (name === "wrangler.jsonc" || name === "wrangler.toml") {
      assignProvider(selection, "cloudflare-workers", "frontend_compute");
    } else if (name === "vercel.json") {
      assignProvider(selection, "vercel-hobby", "frontend_compute");
    } else if (name === "render.yaml") {
      assignProvider(selection, "render-free", "backend_server");
    } else if (name === "requirements.txt" || name === "pyproject.toml") {
      if (/fastapi|uvicorn/i.test(file.content)) stackPreference = "python_fastapi";
      if (/pymongo|motor/i.test(file.content)) assignProvider(selection, "mongodb-atlas-m0", "database");
      if (/supabase/i.test(file.content)) assignProvider(selection, "supabase-free", "database");
      if (/google-generativeai|google-genai/i.test(file.content)) assignProvider(selection, "gemini-free", "ai_llm");
      if (/groq/i.test(file.content)) assignProvider(selection, "groq-free", "ai_llm");
    }
    if (name.startsWith(".env") || name === "wrangler.jsonc" || name === "wrangler.toml") {
      for (const [pattern, providerId, layer] of ENV_PROVIDERS) {
        if (pattern.test(file.content)) {
          assignProvider(selection, providerId, layer);
        }
      }
      if (/DATABASE_URL=.*neon\.tech/i.test(file.content)) {
        assignProvider(selection, "neon-free", "database");
      }
    }
  }
  for (const dep of allDependencies) {
    for (const [pattern, providerId, layer] of DEPENDENCY_PROVIDERS) {
      if (pattern.test(dep)) assignProvider(selection, providerId, layer);
    }
    if (dep === "stripe" || dep.startsWith("@lemonsqueezy/") || dep.startsWith("@polar-sh/")) {
      capabilities.payments = true;
    }
    if (dep === "socket.io" || dep === "socket.io-client" || dep === "pusher" || dep === "ably") {
      capabilities.realtime = true;
    }
    if (dep === "uploadthing" || dep === "@aws-sdk/client-s3" || dep === "@upstash/blob") {
      capabilities.fileUploads = true;
    }
    if (dep === "ai") capabilities.aiLlm = true;
  }
  if (allDependencies.has("next")) stackPreference = "nextjs";
  else if (allDependencies.has("express") && (allDependencies.has("mongoose") || allDependencies.has("mongodb"))) {
    stackPreference = "mern";
  }
  let extraApiRequests = 0;
  let extraReads = 0;
  let extraMediaViews = 0;
  let maxComputeMs = 4;
  const sourcePattern = /\.(ts|tsx|js|jsx|mjs|cjs|py)$/i;
  for (const file of files) {
    if (!sourcePattern.test(file.path) || file.path.includes("node_modules")) continue;
    const intervalMatch = file.content.match(/setInterval\s*\((?:\([^)]*\)|[^)])*?,\s*(\d{2,5})\s*\)/);
    if (intervalMatch && /fetch\s*\(|axios\./.test(file.content)) {
      const ms = Number(intervalMatch[1]);
      if (Number.isFinite(ms) && ms > 0 && ms <= 15e3) {
        const pollsPerMin = Math.round(6e4 / ms);
        extraApiRequests = Math.max(extraApiRequests, pollsPerMin * 3);
        findings.push({
          severity: "critical",
          rule: "polling_interval",
          file: file.path,
          line: lineOf(file.content, intervalMatch.index ?? 0),
          message: `Polling interval every ${ms} ms alongside network fetch.`,
          impact: `Adds ~${pollsPerMin} requests/min per active tab; burns Redis commands and daily Worker quotas.`
        });
      }
    }
    const imgMatch = file.content.match(/<(?:img|Image)\b[^>]*?(?:supabase\.co\/storage|r2\.dev|blob\.upstash)[^>]*>/i);
    if (imgMatch) {
      capabilities.fileUploads = true;
      extraMediaViews = Math.max(extraMediaViews, 20);
      findings.push({
        severity: "warning",
        rule: "raw_storage_img",
        file: file.path,
        line: lineOf(file.content, imgMatch.index ?? 0),
        message: "Direct uncached storage URL inside image tag.",
        impact: "Amplifies outbound egress on every page render (critical against Supabase's 5 GB egress cap)."
      });
    }
    const unboundedMatch = file.content.match(/\.find\s*\(\s*\{\s*\}\s*\)(?![^;]{0,80}\.limit\s*\()/);
    if (unboundedMatch) {
      extraReads = Math.max(extraReads, 18);
      findings.push({
        severity: "warning",
        rule: "unbounded_query",
        file: file.path,
        line: lineOf(file.content, unboundedMatch.index ?? 0),
        message: "Unbounded collection scan `.find({})` without `.limit()`.",
        impact: "Multiplies rows transferred per session and accelerates DB rolling egress exhaustion."
      });
    }
    const isRouteFile = /(?:route|api|worker|server)\.(?:ts|js|py)$/i.test(file.path) || file.path.includes("/api/");
    const heavyMatch = file.content.match(/\b(pdf-parse|sharp|bcrypt|pbkdf2Sync|scryptSync)\b/);
    if (isRouteFile && heavyMatch) {
      maxComputeMs = Math.max(maxComputeMs, 12);
      findings.push({
        severity: "critical",
        rule: "heavy_sync_compute",
        file: file.path,
        line: lineOf(file.content, heavyMatch.index ?? 0),
        message: `Heavy CPU library \`${heavyMatch[1]}\` imported in server/route handler.`,
        impact: "Risks exceeding Cloudflare Workers' 10 ms CPU-per-request limit under load."
      });
    }
  }
  if (selection.auth) capabilities.auth = true;
  if (selection.file_storage) capabilities.fileUploads = true;
  if (selection.background_jobs) capabilities.backgroundJobs = true;
  if (selection.ai_llm) capabilities.aiLlm = true;
  if (selection.database === "supabase-free" && files.some((file) => /\.channel\s*\(/.test(file.content))) {
    capabilities.realtime = true;
  }
  const workloadOverrides = {};
  if (extraApiRequests > 0) workloadOverrides.apiRequestsPerSession = extraApiRequests;
  if (extraReads > 0) workloadOverrides.readsPerSession = extraReads;
  if (extraMediaViews > 0) {
    workloadOverrides.avgMediaUploadMbPerUser = 1;
    workloadOverrides.avgMediaViewsPerUpload = extraMediaViews;
  }
  if (maxComputeMs > 4) workloadOverrides.avgComputeMsPerRequest = maxComputeMs;
  return {
    projectName,
    stackPreference,
    detectedSelection: selection,
    capabilities,
    workloadOverrides,
    detectedProviders: [...new Set(Object.values(selection))],
    findings,
    filesScanned: files.length
  };
}
function buildMriWorkspaceHash(scan) {
  const params = new URLSearchParams();
  params.set("pitch", scan.projectName);
  if (scan.stackPreference !== "auto") params.set("stack", scan.stackPreference);
  for (const [key, enabled] of Object.entries(scan.capabilities)) {
    if (enabled) params.set(key, "on");
  }
  if (scan.workloadOverrides.apiRequestsPerSession) {
    params.set("apiReqs", String(scan.workloadOverrides.apiRequestsPerSession));
  }
  if (scan.workloadOverrides.readsPerSession) {
    params.set("reads", String(scan.workloadOverrides.readsPerSession));
  }
  if (scan.workloadOverrides.avgMediaViewsPerUpload) {
    params.set("payload", "images");
    params.set("mediaViews", String(scan.workloadOverrides.avgMediaViewsPerUpload));
  }
  if (scan.workloadOverrides.avgComputeMsPerRequest) {
    params.set("computeMs", String(scan.workloadOverrides.avgComputeMsPerRequest));
  }
  const selectionEntries = Object.entries(scan.detectedSelection).map(([layer, id]) => `${layer}:${id}`).join(",");
  if (selectionEntries) params.set("providers", selectionEntries);
  return params.toString();
}

// src/lib/mcp/tools.ts
var MCP_TOOLS = [
  {
    name: "audit_stack_change",
    description: "Deterministically simulate a free-tier stack selection and return breaking MAU, bottleneck node, ToS violations, wiring rules, and growth ladder.",
    inputSchema: {
      type: "object",
      properties: {
        selection: {
          type: "object",
          description: "Map of layer -> ProviderId (e.g. frontend_compute: 'cloudflare-workers', database: 'neon-free')."
        },
        mau: { type: "number", description: "Target monthly active users to test (default 1000)." },
        mode: { type: "string", enum: ["steady", "viral_spike", "storage_creep", "egress"] },
        useMode: { type: "string", enum: ["personal", "commercial"] },
        noCreditCard: { type: "boolean" },
        capabilities: { type: "object" },
        workload: { type: "object" },
        assumptions: { type: "object" }
      },
      required: ["selection"]
    }
  },
  {
    name: "scan_local_repo",
    description: "Scan repository files (package.json, .env.example, source files) for free-tier footguns and compute the detected stack breaking point.",
    inputSchema: {
      type: "object",
      properties: {
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              content: { type: "string" }
            },
            required: ["path", "content"]
          }
        },
        projectName: { type: "string" },
        mau: { type: "number" },
        useMode: { type: "string", enum: ["personal", "commercial"] },
        mode: { type: "string", enum: ["steady", "viral_spike", "storage_creep", "egress"] },
        assumptions: { type: "object" }
      },
      required: ["files"]
    }
  },
  {
    name: "speedrun_optimize",
    description: "Run the deterministic Constraint Solver across all eligible free-tier providers to find the maximum-$0 MAU, no-card, and low-lock-in stacks.",
    inputSchema: {
      type: "object",
      properties: {
        useMode: { type: "string", enum: ["personal", "commercial"] },
        noCreditCard: { type: "boolean" },
        mode: { type: "string", enum: ["steady", "viral_spike", "storage_creep", "egress"] },
        capabilities: { type: "object" },
        workload: { type: "object" },
        assumptions: { type: "object" }
      }
    }
  }
];
function buildWorkloadSpec(args) {
  const rawCaps = args.capabilities ?? {};
  const rawWorkload = args.workload ?? {};
  const rawMau = typeof args.mau === "number" && Number.isFinite(args.mau) ? Math.max(100, Math.round(args.mau)) : typeof rawWorkload.initialMau === "number" && Number.isFinite(rawWorkload.initialMau) ? Math.max(100, Math.round(rawWorkload.initialMau)) : 1e3;
  const projectName = typeof args.projectName === "string" && args.projectName.trim() ? args.projectName.trim().slice(0, 70) : "Local Workspace";
  return {
    projectName,
    slugSuggestion: projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "local-workspace",
    budgetMode: "zero",
    useMode: args.useMode === "commercial" ? "commercial" : "personal",
    noCreditCard: Boolean(args.noCreditCard),
    stackPreference: "auto",
    capabilities: {
      auth: Boolean(rawCaps.auth),
      payments: Boolean(rawCaps.payments),
      realtime: Boolean(rawCaps.realtime),
      fileUploads: Boolean(rawCaps.fileUploads),
      backgroundJobs: Boolean(rawCaps.backgroundJobs),
      aiLlm: Boolean(rawCaps.aiLlm)
    },
    workload: {
      initialMau: rawMau,
      sessionsPerUserPerMonth: typeof rawWorkload.sessionsPerUserPerMonth === "number" ? rawWorkload.sessionsPerUserPerMonth : 4,
      apiRequestsPerSession: typeof rawWorkload.apiRequestsPerSession === "number" ? rawWorkload.apiRequestsPerSession : 4,
      readsPerSession: typeof rawWorkload.readsPerSession === "number" ? rawWorkload.readsPerSession : 4,
      writesPerSession: typeof rawWorkload.writesPerSession === "number" ? rawWorkload.writesPerSession : 1,
      avgDbRowKb: typeof rawWorkload.avgDbRowKb === "number" ? rawWorkload.avgDbRowKb : 2,
      avgMediaUploadMbPerUser: typeof rawWorkload.avgMediaUploadMbPerUser === "number" ? rawWorkload.avgMediaUploadMbPerUser : 0,
      avgMediaViewsPerUpload: typeof rawWorkload.avgMediaViewsPerUpload === "number" ? rawWorkload.avgMediaViewsPerUpload : 0,
      avgComputeMsPerRequest: typeof rawWorkload.avgComputeMsPerRequest === "number" ? rawWorkload.avgComputeMsPerRequest : 4,
      aiCallsPerUserPerMonth: typeof rawWorkload.aiCallsPerUserPerMonth === "number" ? rawWorkload.aiCallsPerUserPerMonth : 0,
      bgJobStepsPerTrigger: typeof rawWorkload.bgJobStepsPerTrigger === "number" ? rawWorkload.bgJobStepsPerTrigger : 0,
      isDemoOrPortfolio: Boolean(rawWorkload.isDemoOrPortfolio)
    },
    killShotCritique: {
      hardestBottleneckTitle: "Local audit baseline",
      hardestBottleneckExplanation: "Evaluated deterministically from local workload constraints.",
      hiddenTrapWarning: "Verify provider rate and ToS ceilings before launch."
    }
  };
}
function normalizeMode(raw) {
  return raw === "viral_spike" || raw === "storage_creep" || raw === "egress" ? raw : "steady";
}
function parseSelection(raw) {
  if (!raw || typeof raw !== "object") return {};
  const result = {};
  for (const [layer, providerId] of Object.entries(raw)) {
    if (typeof providerId !== "string") continue;
    const provider2 = PROVIDERS[providerId];
    if (provider2 && supportsLayer(provider2, layer)) {
      result[layer] = provider2.id;
    }
  }
  return result;
}
function callMcpTool(name, args = {}) {
  const mode = normalizeMode(args.mode);
  const assumptions = args.assumptions ?? {};
  if (name === "audit_stack_change") {
    const spec = buildWorkloadSpec(args);
    const parsedSelection = parseSelection(args.selection);
    const selection = Object.keys(parsedSelection).length > 0 ? parsedSelection : solve(spec, mode, assumptions).selection;
    const simulation = simulate(selection, spec, spec.workload.initialMau, mode, assumptions);
    const shape = diagnoseBottleneckShape(spec);
    const wiringRules = deriveWiringRules(selection, spec, assumptions);
    const growthLadder = buildGrowthLadder(selection, spec, mode, assumptions);
    return {
      ok: true,
      data: {
        selection,
        mauTested: spec.workload.initialMau,
        mode,
        bottleneckShape: shape,
        breakingMau: simulation.firstNodeToBreak?.breakingMau ?? null,
        firstNodeToBreak: simulation.firstNodeToBreak,
        paidUpgradeMonthlyUsd: simulation.paidUpgradeMonthlyUsd,
        nodeStatuses: simulation.nodes.map((node) => ({
          layers: node.layers,
          providerId: node.providerId,
          providerName: PROVIDERS[node.providerId].name,
          status: node.status,
          breakingMau: node.breakingMau,
          highestUtilization: node.ratio,
          limitingMeter: node.limitingMeter,
          tosViolated: node.policyViolations.length > 0
        })),
        wiringRules,
        growthLadder
      }
    };
  }
  if (name === "scan_local_repo") {
    const rawFiles = Array.isArray(args.files) ? args.files : [];
    const files = rawFiles.filter((item) => Boolean(item && typeof item === "object" && typeof item.path === "string" && typeof item.content === "string")).map((item) => ({ path: item.path, content: item.content }));
    const fallbackName = typeof args.projectName === "string" ? args.projectName : void 0;
    const scan = scanRepositoryFiles(files, fallbackName);
    const baseSpec = buildWorkloadSpec({
      ...args,
      projectName: scan.projectName,
      capabilities: {
        ...scan.capabilities,
        ...typeof args.capabilities === "object" && args.capabilities ? args.capabilities : {}
      },
      workload: {
        ...scan.workloadOverrides,
        ...typeof args.workload === "object" && args.workload ? args.workload : {}
      }
    });
    const solved = solve(baseSpec, mode, assumptions);
    const selection = Object.keys(scan.detectedSelection).length > 0 ? { ...solved.selection, ...scan.detectedSelection } : solved.selection;
    const simulation = simulate(selection, baseSpec, baseSpec.workload.initialMau, mode, assumptions);
    return {
      ok: true,
      data: {
        projectName: scan.projectName,
        filesScanned: scan.filesScanned,
        detectedProviders: scan.detectedProviders,
        detectedSelection: selection,
        findings: scan.findings,
        breakingMau: simulation.firstNodeToBreak?.breakingMau ?? null,
        firstNodeToBreak: simulation.firstNodeToBreak,
        workspaceUrlHash: buildMriWorkspaceHash(scan)
      }
    };
  }
  if (name === "speedrun_optimize") {
    const spec = buildWorkloadSpec(args);
    const speedrun = solveSpeedrun(spec, mode, assumptions);
    return {
      ok: true,
      data: {
        mode,
        baselineSelection: speedrun.baselineSelection,
        baselineBreakingMau: speedrun.baselineBreakingMau,
        maxRunway: {
          selection: speedrun.maxRunway.selection,
          breakingMau: speedrun.maxRunway.breakingMau,
          breakingMauGain: speedrun.maxRunway.breakingMauGain,
          usedCacheShield: speedrun.maxRunway.usedCacheShield,
          averageEscapeScore: speedrun.maxRunway.averageEscapeScore
        },
        noCard: {
          selection: speedrun.noCard.selection,
          breakingMau: speedrun.noCard.breakingMau,
          breakingMauGain: speedrun.noCard.breakingMauGain,
          usedCacheShield: speedrun.noCard.usedCacheShield,
          averageEscapeScore: speedrun.noCard.averageEscapeScore
        },
        lowLockIn: {
          selection: speedrun.lowLockIn.selection,
          breakingMau: speedrun.lowLockIn.breakingMau,
          breakingMauGain: speedrun.lowLockIn.breakingMauGain,
          usedCacheShield: speedrun.lowLockIn.usedCacheShield,
          averageEscapeScore: speedrun.lowLockIn.averageEscapeScore
        }
      }
    };
  }
  return { ok: false, error: `Unknown tool: ${name}` };
}

// src/lib/mcp/cli.ts
var IGNORED_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  ".next",
  ".open-next",
  ".wrangler",
  "dist",
  "build",
  "coverage",
  "cli",
  "tests",
  "__tests__"
]);
var SCANNABLE_FILENAMES = /* @__PURE__ */ new Set([
  "package.json",
  ".env.example",
  ".env.local.example",
  "wrangler.jsonc",
  "wrangler.toml"
]);
var SCANNABLE_EXTENSIONS = /* @__PURE__ */ new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
function collectRepoFiles(rootDir, maxFiles = 200) {
  const collected = [];
  function walk(dir) {
    if (collected.length >= maxFiles) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (collected.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name);
      if (!SCANNABLE_FILENAMES.has(entry.name) && !SCANNABLE_EXTENSIONS.has(ext)) continue;
      const fullPath = path.join(dir, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > 15e4) continue;
        const content = fs.readFileSync(fullPath, "utf8");
        const relativePath = path.relative(rootDir, fullPath).split(path.sep).join("/");
        collected.push({ path: relativePath, content });
      } catch {
      }
    }
  }
  walk(rootDir);
  return collected;
}
function runScanCommand(targetArg, asJson) {
  const targetDir = path.resolve(process.cwd(), targetArg ?? ".");
  if (!fs.existsSync(targetDir)) {
    console.error(`Directory not found: ${targetDir}`);
    process.exit(1);
  }
  const files = collectRepoFiles(targetDir);
  const result = callMcpTool("scan_local_repo", {
    files,
    projectName: path.basename(targetDir)
  });
  if (!result.ok) {
    console.error(result.error);
    process.exit(1);
  }
  if (asJson) {
    console.log(JSON.stringify(result.data, null, 2));
    return;
  }
  const data = result.data;
  console.log(`0break Repo MRI \u2014 ${data.projectName} (${data.filesScanned} files scanned)`);
  console.log(
    `Detected providers: ${data.detectedProviders.length > 0 ? data.detectedProviders.join(", ") : "None (using baseline defaults)"}`
  );
  if (data.firstNodeToBreak && data.firstNodeToBreak.breakingMau !== null) {
    const providerName = PROVIDERS[data.firstNodeToBreak.providerId]?.name ?? data.firstNodeToBreak.providerId;
    const meterLabel = data.firstNodeToBreak.breakingMeter ?? "ToS / capacity";
    console.log(
      `First breaking point: ${providerName} (${meterLabel}) at ${data.firstNodeToBreak.breakingMau.toLocaleString("en-US")} MAU`
    );
  } else {
    console.log("First breaking point: Survives > 1,000,000 MAU");
  }
  console.log(`Footguns found: ${data.findings.length}`);
  for (const finding of data.findings.slice(0, 12)) {
    console.log(`  [${finding.severity}] ${finding.file}:${finding.line} \u2014 ${finding.message}`);
    console.log(`    Impact: ${finding.impact}`);
  }
  console.log(`Open in canvas: https://0break.dev/manual#${data.workspaceUrlHash}`);
}
function writeJsonRpc(payload) {
  process.stdout.write(`${JSON.stringify(payload)}
`);
}
function runMcpServer() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity
  });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      writeJsonRpc({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" }
      });
      return;
    }
    const id = msg.id ?? null;
    const method = msg.method ?? "";
    if (method === "notifications/initialized") {
      return;
    }
    if (method === "initialize") {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "0break-mcp", version: "0.1.0" }
        }
      });
      return;
    }
    if (method === "ping") {
      writeJsonRpc({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS }
      });
      return;
    }
    if (method === "tools/call") {
      const params = msg.params ?? {};
      const toolName = typeof params.name === "string" ? params.name : "";
      const toolArgs = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
      const result = callMcpTool(toolName, toolArgs);
      if (!result.ok) {
        writeJsonRpc({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: result.error }]
          }
        });
        return;
      }
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }]
        }
      });
      return;
    }
    if (id !== null) {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      });
    }
  });
}
function main() {
  const args = process.argv.slice(2);
  const command = args[0] ?? "help";
  const asJson = args.includes("--json");
  if (command === "scan") {
    const target = args.find((arg, index) => index > 0 && !arg.startsWith("-"));
    runScanCommand(target, asJson);
    return;
  }
  if (command === "mcp") {
    runMcpServer();
    return;
  }
  console.log("Usage:");
  console.log("  0break scan [dir] [--json]   Scan a local repo and calculate breaking MAU");
  console.log("  0break mcp                   Start stdio MCP JSON-RPC 2.0 server");
}
main();
