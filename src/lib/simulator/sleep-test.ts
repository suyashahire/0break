import { getPolicyViolations, KB, MB, PROVIDERS, supportsLayer } from "../registry/providers";
import type { Layer, Meter, Provider, ProviderId, Quota } from "../registry/types";
import { DEFAULT_SIMULATION_ASSUMPTIONS, type SimulationAssumptions, type StackSelection, type WorkloadSpec } from "../workload";
import { estimateProviderPaidCost, type PaidCostEstimate } from "./cost";
import { DAYS_PER_MONTH, type Usage } from "./usage";

export const SLEEP_TEST_SCENARIOS = ["useeffect_loop", "media_scraper"] as const;
export type SleepTestScenarioId = (typeof SLEEP_TEST_SCENARIOS)[number];

export const SLEEP_TEST_HOURS = 8;
const SLEEP_TEST_SECONDS = SLEEP_TEST_HOURS * 3_600;

export interface SleepTestScenarioMeta {
  readonly id: SleepTestScenarioId;
  readonly label: string;
  readonly summary: string;
}

export const SLEEP_TEST_SCENARIO_META: Readonly<Record<SleepTestScenarioId, SleepTestScenarioMeta>> = {
  useeffect_loop: {
    id: "useeffect_loop",
    label: "Buggy useEffect Polling Loop",
    summary: "Active client sessions accidentally poll API, cache, and database routes every 2 seconds for 8 hours.",
  },
  media_scraper: {
    id: "media_scraper",
    label: "Unthrottled 8-Hour Media Scraper",
    summary: "Automated bots scrape read and media asset endpoints continuously overnight.",
  },
};

export interface SleepTestNodeOutcome {
  readonly providerId: ProviderId;
  readonly layers: readonly Layer[];
  readonly wentDownAtMinutes: number | null;
  readonly limitingMeter: Meter | null;
  readonly freeTierBillUsd: number;
  readonly uncappedPaidEstimate: PaidCostEstimate | null;
  readonly stopped: boolean;
}

export interface SleepTestResult {
  readonly scenario: SleepTestScenarioMeta;
  readonly durationHours: number;
  readonly simulatedRequests: number;
  readonly simulatedEgressGb: number;
  readonly nodes: readonly SleepTestNodeOutcome[];
  readonly hardStopOutcome: {
    readonly wentDownAtMinutes: number | null;
    readonly firstFailedProviderId: ProviderId | null;
    readonly limitingMeter: Meter | null;
    readonly totalBillUsd: number;
  };
  readonly uncappedOutcome: {
    readonly stayedOnline: boolean;
    readonly knownTotalBillUsd: number;
    readonly allCostsKnown: boolean;
  };
  readonly actualStackBillUsd: number;
}

function quotaLimitValue(quota: Quota, assumptions: Readonly<SimulationAssumptions>): number | null {
  switch (quota.limit.kind) {
    case "fixed":
      return quota.limit.value;
    case "unmetered":
      return null;
    case "model_range":
      return assumptions.geminiRequestsPerMinute;
    case "model_quota":
      return assumptions.geminiRequestsPerDay;
  }
}

function selectedProviders(selection: StackSelection): Array<{ provider: Provider; layers: Layer[] }> {
  const groups = new Map<ProviderId, { provider: Provider; layers: Layer[] }>();
  for (const layer of Object.keys(selection).sort() as Layer[]) {
    const id = selection[layer];
    if (id === undefined) continue;
    const provider = PROVIDERS[id];
    if (!provider || !supportsLayer(provider, layer)) {
      throw new RangeError(`Provider "${id}" does not support "${layer}".`);
    }
    const existing = groups.get(id);
    if (existing) existing.layers.push(layer);
    else groups.set(id, { provider, layers: [layer] });
  }
  return [...groups.values()];
}

export function simulateSleepTest(
  selection: StackSelection,
  spec: WorkloadSpec,
  scenarioId: SleepTestScenarioId,
  overrides: Partial<SimulationAssumptions> = {},
): SleepTestResult {
  const assumptions = { ...DEFAULT_SIMULATION_ASSUMPTIONS, ...overrides };
  const scenario = SLEEP_TEST_SCENARIO_META[scenarioId];
  const providers = selectedProviders(selection);
  const authWork = selection.auth === "better-auth";

  const activeClients = Math.max(50, Math.round(spec.workload.initialMau * 0.1));
  const simulatedRequests = scenarioId === "useeffect_loop"
    ? activeClients * 0.5 * SLEEP_TEST_SECONDS
    : 400 * SLEEP_TEST_SECONDS; // 11,520,000 automated scraper hits in 8 hours

  const mediaEnabled = spec.capabilities.fileUploads
    || spec.workload.avgMediaUploadMbPerUser > 0
    || selection.file_storage !== undefined;
  const avgAssetMb = mediaEnabled ? Math.max(0.2, spec.workload.avgMediaUploadMbPerUser || 0.2) : 0;
  const mediaReads = mediaEnabled
    ? (scenarioId === "media_scraper" ? simulatedRequests : simulatedRequests * 0.1)
    : 0;
  const mediaEgressBytes = mediaReads * avgAssetMb * MB;
  const scraperResponseKb = !mediaEnabled && scenarioId === "media_scraper"
    ? Math.max(25, assumptions.computeResponseKb)
    : assumptions.computeResponseKb;
  const responseBytes = simulatedRequests * scraperResponseKb * KB;

  const cacheHit = selection.cache !== undefined ? assumptions.cacheHitRatio : 0;
  const rawDbReads = simulatedRequests * Math.max(1, spec.workload.readsPerSession * 0.5 + Number(authWork));
  const dbReads = rawDbReads * (1 - cacheHit);
  const dbWrites = scenarioId === "useeffect_loop" ? simulatedRequests * 0.05 : 0;
  const dbEgressBytes = dbReads * Math.max(1, spec.workload.avgDbRowKb) * KB;

  const aiCalls = spec.capabilities.aiLlm
    ? scenarioId === "useeffect_loop" ? simulatedRequests * 0.05 : 0
    : 0;
  const jobTriggers = spec.capabilities.backgroundJobs && scenarioId === "useeffect_loop"
    ? simulatedRequests * 0.1
    : 0;
  const jobSteps = Math.max(1, spec.workload.bgJobStepsPerTrigger);

  // 8-hour demand checked directly against free-tier daily/monthly/concurrent ceilings.
  const overnightUsage: Usage = {
    computeTransfer: responseBytes,
    originTransfer: responseBytes * assumptions.vercelOriginTransferShare,
    monthlyRequests: simulatedRequests,
    dailyRequests: simulatedRequests,
    cpuHours: (simulatedRequests * Math.max(1, spec.workload.avgComputeMsPerRequest)) / 3_600_000,
    requestCpu: spec.workload.avgComputeMsPerRequest,
    databaseStorage: Math.max(1, spec.workload.initialMau) * spec.workload.avgDbRowKb * KB,
    dbRollingEgress: dbEgressBytes,
    supabaseEgress: dbEgressBytes + (selection.file_storage === "supabase-free" ? mediaEgressBytes : 0),
    neonComputeHours: (dbReads + dbWrites) * assumptions.neonComputeMsPerOperation
      * assumptions.neonComputeUnits / 3_600_000,
    mediaStorage: Math.max(1, spec.workload.initialMau) * avgAssetMb * MB,
    mediaReads,
    mediaWrites: scenarioId === "useeffect_loop" ? simulatedRequests * 0.02 : 0,
    mediaEgress: mediaEgressBytes,
    cacheCommands: selection.cache !== undefined ? simulatedRequests * assumptions.cacheCommandsPerRequest : 0,
    cacheStorage: Math.max(1, spec.workload.initialMau) * assumptions.cacheKbPerUser * KB,
    jobExecutions: jobTriggers * jobSteps,
    jobEvents: jobTriggers,
    dailyMessages: jobTriggers,
    aiRequestsPerDay: aiCalls,
    aiTokensPerDay: aiCalls * assumptions.aiTokensPerCall,
  };
  // Normalize daily-rate meters so estimateProviderPaidCost's 30-day multiplier bills exact 8h volume.
  const overnightBillingUsage: Usage = {
    ...overnightUsage,
    dailyMessages: jobTriggers / DAYS_PER_MONTH,
    aiTokensPerDay: (aiCalls * assumptions.aiTokensPerCall) / DAYS_PER_MONTH,
  };

  let earliestOutageMinutes: number | null = null;
  let firstFailedProviderId: ProviderId | null = null;
  let firstLimitingMeter: Meter | null = null;

  const nodes: SleepTestNodeOutcome[] = providers.map(({ provider, layers }) => {
    const violations = getPolicyViolations(provider, spec);
    let maxRatio = 0;
    let limitingMeter: Meter | null = null;
    for (const quota of provider.limits) {
      const limit = quotaLimitValue(quota, assumptions);
      const used = overnightUsage[quota.meter];
      if (limit === null || used == null) continue;
      const ratio = used / limit;
      if (ratio > maxRatio) {
        maxRatio = ratio;
        limitingMeter = quota.meter;
      }
    }

    const hitsCeiling = violations.length > 0 || maxRatio >= 1;
    const stopsTraffic = hitsCeiling && provider.overageBehavior !== "surprise_bill";
    const wentDownAtMinutes = stopsTraffic
      ? violations.length > 0
        ? 0
        : Math.max(1, Math.min(SLEEP_TEST_HOURS * 60, Math.floor((1 / maxRatio) * (SLEEP_TEST_HOURS * 60))))
      : null;

    if (wentDownAtMinutes !== null && (earliestOutageMinutes === null || wentDownAtMinutes < earliestOutageMinutes)) {
      earliestOutageMinutes = wentDownAtMinutes;
      firstFailedProviderId = provider.id;
      firstLimitingMeter = limitingMeter;
    }

    const uncappedPaidEstimate = estimateProviderPaidCost(provider, overnightBillingUsage, assumptions);
    // On the free stack, only surprise_bill providers accrue charges without stopping.
    const freeTierBillUsd = !stopsTraffic && hitsCeiling && provider.overageBehavior === "surprise_bill"
      ? (uncappedPaidEstimate?.netOverageUsd ?? 0)
      : 0;

    return {
      providerId: provider.id,
      layers,
      wentDownAtMinutes,
      limitingMeter,
      freeTierBillUsd,
      uncappedPaidEstimate,
      stopped: stopsTraffic,
    };
  });

  const knownTotalBillUsd = nodes.reduce((sum, node) => sum + (node.uncappedPaidEstimate?.totalMonthlyUsd ?? 0), 0);
  const allCostsKnown = nodes.every((node) => node.uncappedPaidEstimate !== null);
  const actualStackBillUsd = nodes.reduce((sum, node) => sum + node.freeTierBillUsd, 0);

  return {
    scenario,
    durationHours: SLEEP_TEST_HOURS,
    simulatedRequests,
    simulatedEgressGb: (mediaEgressBytes + dbEgressBytes + responseBytes) / 1_000_000_000,
    nodes,
    hardStopOutcome: {
      wentDownAtMinutes: earliestOutageMinutes,
      firstFailedProviderId,
      limitingMeter: firstLimitingMeter,
      totalBillUsd: 0,
    },
    uncappedOutcome: {
      stayedOnline: true,
      knownTotalBillUsd,
      allCostsKnown,
    },
    actualStackBillUsd,
  };
}
