import { KB, MB } from "../registry/providers";
import type { Layer, Meter } from "../registry/types";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";

export const SIMULATION_MODES = ["steady", "viral_spike", "storage_creep", "egress"] as const;
export type SimulationMode = (typeof SIMULATION_MODES)[number];

export const DAYS_PER_MONTH = 30;
const MINUTES_PER_SPIKE = 5;
const SECONDS_PER_SPIKE = MINUTES_PER_SPIKE * 60;
const MS_PER_HOUR = 3_600_000;
export type Usage = Readonly<Partial<Record<Meter, number | null>>>;

export function calculateUsage(
  selection: StackSelection,
  workload: WorkloadSpec["workload"],
  assumptions: Readonly<SimulationAssumptions>,
  mau: number,
  mode: SimulationMode,
  storageMonths = mode === "storage_creep" ? 12 : 1,
  cacheShieldActive = true,
): (layers: readonly Layer[]) => Usage {
  const viral = mode === "viral_spike";
  const indexOverhead = mode === "storage_creep" ? 1.35 : 1;
  const viralVisitors = viral && mau > 0 ? Math.max(150, Math.ceil(mau * 0.05)) : 0;

  const sessions = mau * workload.sessionsPerUserPerMonth;
  const apiRequests = sessions * workload.apiRequestsPerSession;
  const authWork = selection.auth === "better-auth";
  const cacheHitRatio = selection.cache !== undefined && cacheShieldActive ? assumptions.cacheHitRatio : 0;
  const rawDbReads = sessions * (workload.readsPerSession + Number(authWork));
  const dbReads = rawDbReads * (1 - cacheHitRatio);
  const dbWrites = sessions * workload.writesPerSession + (authWork ? mau : 0);
  const dbEgress = dbReads * workload.avgDbRowKb * KB;
  const operationsPerViralVisit =
    (workload.readsPerSession + Number(authWork)) * (1 - cacheHitRatio) + workload.writesPerSession + Number(authWork);

  // The workload reports total monthly upload MB per user, regardless of upload count.
  const uploadCount = workload.avgMediaUploadMbPerUser > 0 ? assumptions.mediaUploadsPerUser : 0;
  const mediaBytes = uploadCount > 0 ? mau * workload.avgMediaUploadMbPerUser * MB : 0;
  const deliveriesPerUpload = mode === "egress" ? workload.avgMediaViewsPerUpload : 1;
  const mediaEgress = mediaBytes * deliveriesPerUpload;

  const offloadActive = assumptions.asyncQueueOffload && selection.background_jobs !== undefined;
  const effectiveJobSteps = offloadActive ? Math.max(2, workload.bgJobStepsPerTrigger) : workload.bgJobStepsPerTrigger;
  const monthlyJobs = sessions * assumptions.jobTriggersPerSession;
  const monthlyAiCalls = mau * workload.aiCallsPerUserPerMonth;
  // Spread each user's monthly calls across their sessions, then fit one visit into the spike.
  const callsPerVisit = workload.sessionsPerUserPerMonth > 0
    ? workload.aiCallsPerUserPerMonth / workload.sessionsPerUserPerMonth
    : workload.aiCallsPerUserPerMonth;
  const spikeAiCalls = viralVisitors * callsPerVisit;
  const viralDbConnections = operationsPerViralVisit > 0
    ? viralVisitors * assumptions.dbConnectionsPerViralVisitor
    : 0;
  const dailyAiCalls = Math.max(monthlyAiCalls / DAYS_PER_MONTH, spikeAiCalls);

  return (layers) => {
    const hostsFrontend = layers.includes("frontend_compute");
    const hostsBackend = layers.includes("backend_server");
    const database = layers.includes("database");
    const storage = layers.includes("file_storage");
    const auth = layers.includes("auth");

    // With a separate API host, the frontend serves one page per visit in this model.
    const frontendOnly = hostsFrontend && selection.backend_server !== undefined && !hostsBackend;
    const requestsPerVisit = frontendOnly ? 1 : workload.apiRequestsPerSession;
    const computeRequests = sessions * requestsPerVisit;
    const responseBytes = computeRequests * assumptions.computeResponseKb * KB;
    const rawCpuPerRequest = viral
      ? (assumptions.viralComputeMsPerRequest ?? workload.avgComputeMsPerRequest)
      : workload.avgComputeMsPerRequest;
    const cpuPerRequest = offloadActive
      ? Math.min(rawCpuPerRequest, assumptions.offloadedComputeMs)
      : rawCpuPerRequest;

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
      databaseStorage: database
        ? mau * workload.avgDbRowKb * KB * (storageMonths + Number(authWork)) * indexOverhead
        : 0,
      connections: viral ? viralDbConnections : null,
      dbOpsPerSecond: viral ? viralVisitors * operationsPerViralVisit / SECONDS_PER_SPIKE : null,
      dbRollingEgress: dbEgress * 7 / DAYS_PER_MONTH,
      supabaseEgress: (database ? dbEgress : 0) + (storage ? mediaEgress : 0),
      neonComputeHours: (dbReads + dbWrites) * assumptions.neonComputeMsPerOperation
        * assumptions.neonComputeUnits / MS_PER_HOUR,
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
      concurrentSteps: viral
        ? viralVisitors * assumptions.jobTriggersPerSession * effectiveJobSteps
          * assumptions.jobStepDurationMs / (SECONDS_PER_SPIKE * 1_000)
        : null,
      dailyMessages: Math.max(monthlyJobs / DAYS_PER_MONTH, viralVisitors * assumptions.jobTriggersPerSession),
      aiRequestsPerMinute: viral ? spikeAiCalls / MINUTES_PER_SPIKE : null,
      aiRequestsPerDay: dailyAiCalls,
      aiTokensPerDay: dailyAiCalls * assumptions.aiTokensPerCall,
    };
  };
}
