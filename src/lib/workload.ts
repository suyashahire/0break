import type { Layer, ProviderId } from "./registry/types";

export interface WorkloadSpec {
  projectName: string;
  slugSuggestion: string;
  budgetMode: "zero" | "under_25" | "scale";
  useMode: "personal" | "commercial";
  noCreditCard: boolean;
  stackPreference: "auto" | "nextjs" | "python_fastapi" | "mern";
  capabilities: {
    auth: boolean;
    payments: boolean;
    realtime: boolean;
    fileUploads: boolean;
    backgroundJobs: boolean;
    aiLlm: boolean;
  };
  workload: {
    initialMau: number;
    sessionsPerUserPerMonth: number;
    apiRequestsPerSession: number;
    readsPerSession: number;
    writesPerSession: number;
    avgDbRowKb: number;
    avgMediaUploadMbPerUser: number;
    avgMediaViewsPerUpload: number;
    avgComputeMsPerRequest: number;
    aiCallsPerUserPerMonth: number;
    bgJobStepsPerTrigger: number;
    isDemoOrPortfolio: boolean;
  };
  killShotCritique: {
    hardestBottleneckTitle: string;
    hardestBottleneckExplanation: string;
    hiddenTrapWarning: string;
  };
}

export type StackSelection = Readonly<Partial<Record<Layer, ProviderId>>>;

export interface SimulationAssumptions {
  buildsPerMonth: number | null;
  workerMemoryMb: number | null;
  computeResponseKb: number;
  vercelOriginTransferShare: number;
  renderInstanceHoursPerMonth: number;
  dbConnectionsPerViralVisitor: number;
  neonComputeMsPerOperation: number;
  neonComputeUnits: number;
  retainedUserShare: number;
  clerkOrganizations: number | null;
  mediaUploadsPerUser: number;
  cacheKbPerUser: number;
  cacheCommandsPerRequest: number;
  cacheHitRatio: number;
  jobTriggersPerSession: number;
  jobStepDurationMs: number;
  aiTokensPerCall: number;
  aiInputTokenShare: number;
  geminiRequestsPerMinute: number;
  geminiRequestsPerDay: number | null;
  viralComputeMsPerRequest: number | null;
  asyncQueueOffload: boolean;
  offloadedComputeMs: number;
  llmFailoverEnabled: boolean;
}

// A 30-day model with one upload per media user and one Redis command per API request.
export const DEFAULT_SIMULATION_ASSUMPTIONS: Readonly<SimulationAssumptions> = Object.freeze({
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
  jobStepDurationMs: 1_000,
  aiTokensPerCall: 1_000,
  aiInputTokenShare: 0.7,
  geminiRequestsPerMinute: 5,
  geminiRequestsPerDay: null,
  viralComputeMsPerRequest: null,
  asyncQueueOffload: false,
  offloadedComputeMs: 2,
  llmFailoverEnabled: false,
});
