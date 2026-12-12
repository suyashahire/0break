import type { Meter } from "./types";

export const METER_LABELS: Record<Meter, string> = {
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
  aiTokensPerDay: "AI tokens / day",
};

export function formatMeterName(meter: Meter | null): string {
  return meter ? METER_LABELS[meter] : "Quota utilization";
}
