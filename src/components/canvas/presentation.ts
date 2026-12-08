import type { Layer, Meter, OverageBehavior } from "@/lib/registry/types";
import type { NodeResult, SimulationMode, Status } from "@/lib/simulator/simulate";

export const MODE_LABELS: Record<SimulationMode, string> = {
  steady: "Steady", viral_spike: "Viral spike", storage_creep: "12-month creep", egress: "Egress",
};

export const LAYER_LABELS: Record<Layer, string> = {
  frontend_compute: "Frontend", backend_server: "Backend", database: "Database", file_storage: "File storage",
  auth: "Authentication", cache: "Cache", background_jobs: "Background jobs", ai_llm: "AI model",
};

export const STATUS_LABELS: Record<Status, string> = { ok: "Healthy", warning: "Warning", broken: "Broken" };

export const OVERAGE_LABELS: Record<OverageBehavior, string> = {
  hard_stop: "Hard stop", pauses: "Pauses", surprise_bill: "Surprise bill",
};

const METER_LABELS: Record<Meter, string> = {
  computeTransfer: "Outbound transfer", originTransfer: "Origin transfer", monthlyRequests: "Monthly requests",
  cpuHours: "Active CPU hours", builds: "Monthly builds", dailyRequests: "Daily requests",
  requestCpu: "CPU per request", workerMemory: "Worker memory", instanceHours: "Instance hours",
  databaseStorage: "Database storage", connections: "Concurrent connections", dbOpsPerSecond: "Operations per second",
  dbRollingEgress: "Seven-day database egress", supabaseEgress: "Shared egress", neonComputeHours: "Compute unit hours",
  mediaStorage: "Media storage", mediaReads: "Media reads", mediaWrites: "Media writes", mediaEgress: "Media egress",
  authMau: "Active users", retainedUsers: "Retained users", organizations: "Organizations",
  cacheStorage: "Cache storage", cacheCommands: "Cache commands", jobExecutions: "Job executions",
  jobEvents: "Job events", concurrentSteps: "Concurrent steps", dailyMessages: "Daily messages",
  aiRequestsPerMinute: "AI requests / minute", aiRequestsPerDay: "AI requests / day", aiTokensPerDay: "AI tokens / day",
};

export const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const ratioFormat = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
export const costFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

export function breakpointText(mau: number | null): string {
  return mau === null ? "Beyond modeled range" : `${numberFormat.format(mau)} MAU`;
}

export function meterLabel(meter: Meter | null): string {
  return meter ? METER_LABELS[meter] : "Quota utilization";
}

export function failureReason(node: NodeResult): string {
  if (node.policyViolations.includes("commercial_use")) return "Commercial use is restricted on this tier.";
  if (node.policyViolations.includes("card_required")) return "This tier requires a credit card.";
  return node.breakingMeter ? meterLabel(node.breakingMeter) : "No bottleneck in the modeled range.";
}
