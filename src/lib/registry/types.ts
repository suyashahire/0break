export type Layer =
  | "frontend_compute"
  | "backend_server"
  | "database"
  | "file_storage"
  | "auth"
  | "cache"
  | "background_jobs"
  | "ai_llm";

export type ProviderId =
  | "vercel-hobby"
  | "cloudflare-workers"
  | "render-free"
  | "mongodb-atlas-m0"
  | "supabase-free"
  | "neon-free"
  | "cloudflare-r2"
  | "upstash-blob"
  | "clerk-hobby"
  | "better-auth"
  | "upstash-redis"
  | "inngest-free"
  | "upstash-qstash"
  | "gemini-free"
  | "groq-free";

export type OverageBehavior = "hard_stop" | "pauses" | "surprise_bill";

export type Meter =
  | "computeTransfer" | "originTransfer" | "monthlyRequests" | "cpuHours"
  | "builds" | "dailyRequests" | "requestCpu" | "workerMemory"
  | "instanceHours"
  | "databaseStorage" | "connections" | "dbOpsPerSecond" | "dbRollingEgress"
  | "supabaseEgress" | "neonComputeHours"
  | "mediaStorage" | "mediaReads" | "mediaWrites" | "mediaEgress"
  | "authMau" | "retainedUsers" | "organizations"
  | "cacheStorage" | "cacheCommands"
  | "jobExecutions" | "jobEvents" | "concurrentSteps" | "dailyMessages"
  | "aiRequestsPerMinute" | "aiRequestsPerDay" | "aiTokensPerDay";

export type QuotaUnit =
  | "bytes" | "requests" | "cpu_hours" | "builds" | "milliseconds" | "instance_hours"
  | "connections" | "operations" | "compute_unit_hours" | "active_users" | "retained_users"
  | "organizations" | "commands" | "executions" | "events" | "steps" | "messages" | "tokens";

export type QuotaWindow =
  | "month" | "day" | "rolling_7_days" | "minute" | "second" | "request" | "concurrent" | "capacity";

export type QuotaLimit =
  | { kind: "fixed"; value: number; approximate?: true }
  | { kind: "unmetered" }
  | { kind: "model_range"; min: number; max: number }
  | { kind: "model_quota" };

export interface Quota {
  readonly meter: Meter;
  readonly unit: QuotaUnit;
  readonly window: QuotaWindow;
  readonly limit: QuotaLimit;
}

export interface OverageRate {
  readonly meter: Meter;
  readonly unitSize: number;
  readonly usdPerUnitSize: number;
}

export interface TokenPricing {
  readonly inputUsdPerMillion: number;
  readonly outputUsdPerMillion: number;
}

export interface PaidTierPricing {
  readonly planName: string;
  readonly baseMonthlyUsd: number;
  readonly includedCreditUsd?: number;
  readonly includedQuotas: readonly Quota[];
  readonly overageRates: readonly OverageRate[];
  readonly tokenPricing?: TokenPricing;
  readonly verifiedDate: "2026-12-09";
  readonly sourceUrl: string;
}

export interface Provider {
  readonly id: ProviderId;
  readonly name: string;
  readonly layer: Layer;
  readonly additionalLayers: readonly Layer[];
  readonly supportsRealtime: boolean;
  readonly requiresCard: boolean;
  readonly allowsCommercial: boolean;
  readonly overageBehavior: OverageBehavior;
  readonly inactivityTrap: string | null;
  readonly coldStartMs: number;
  readonly limits: readonly Quota[];
  readonly monthlyUpgradeStartUsd: number | null;
  readonly escapeHatchScore: "high" | "medium" | "low";
  readonly caveat: string;
  readonly verifiedDate: "2026-12-07";
  readonly sourceUrl: string;
  readonly usagePricing?: {
    readonly meter: Meter;
    readonly units: number;
    readonly usd: number;
  };
  readonly paidPricing?: PaidTierPricing;
}
