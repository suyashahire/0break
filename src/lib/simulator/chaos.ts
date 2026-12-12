import { getPolicyViolations, KB, MB, PROVIDERS, supportsLayer } from "../registry/providers";
import type { Layer, Meter, Provider, ProviderId, Quota } from "../registry/types";
import { DEFAULT_SIMULATION_ASSUMPTIONS, type SimulationAssumptions, type StackSelection, type WorkloadSpec } from "../workload";

export const CHAOS_SCENARIOS = ["hn_front_page", "product_hunt", "tiktok_mention", "scraper_bot"] as const;
export type ChaosScenarioId = (typeof CHAOS_SCENARIOS)[number];

export interface ChaosScenarioMeta {
  readonly id: ChaosScenarioId;
  readonly label: string;
  readonly summary: string;
  readonly durationSeconds: number;
}

export const CHAOS_SCENARIO_META: Readonly<Record<ChaosScenarioId, ChaosScenarioMeta>> = {
  hn_front_page: {
    id: "hn_front_page",
    label: "Hacker News Front Page",
    summary: "Sharp traffic surge peaking mid-window with bursty DB reads and LLM concurrency.",
    durationSeconds: 30,
  },
  product_hunt: {
    id: "product_hunt",
    label: "Product Hunt #1",
    summary: "Sustained wave of signups, API requests, and background workflow triggers.",
    durationSeconds: 30,
  },
  tiktok_mention: {
    id: "tiktok_mention",
    label: "TikTok Mention",
    summary: "Media-heavy viral spike amplifying storage reads and outbound egress.",
    durationSeconds: 30,
  },
  scraper_bot: {
    id: "scraper_bot",
    label: "3 AM Scraper Bot",
    summary: "Relentless unthrottled read and asset scraping from second two onward.",
    durationSeconds: 30,
  },
};

export type ChaosNodeState = "ok" | "cold_start" | "warning" | "choked" | "starved" | "overage_billing";

export interface ChaosNodeTick {
  readonly providerId: ProviderId;
  readonly layers: readonly Layer[];
  readonly state: ChaosNodeState;
  readonly ratio: number;
  readonly limitingMeter: Meter | null;
  readonly queuedRequests: number;
  readonly droppedRequests: number;
}

export interface ChaosTick {
  readonly second: number;
  readonly incomingRps: number;
  readonly servedRps: number;
  readonly blockedRps: number;
  readonly cacheShieldActive: boolean;
  readonly failoverActive: boolean;
  readonly offloadActive: boolean;
  readonly nodes: readonly ChaosNodeTick[];
}

export interface ChaosEvent {
  readonly second: number;
  readonly providerId: ProviderId;
  readonly state: ChaosNodeState;
  readonly meter: Meter | null;
  readonly message: string;
}

export interface ChaosSimulationResult {
  readonly scenario: ChaosScenarioMeta;
  readonly ticks: readonly ChaosTick[];
  readonly events: readonly ChaosEvent[];
  readonly peakIncomingRps: number;
  readonly firstFailureSecond: number | null;
  readonly firstFailedProviderId: ProviderId | null;
  readonly survivedFullReplay: boolean;
}

interface ScenarioConfig {
  visitorsAt: (second: number) => number;
  requestsPerVisitor: (spec: WorkloadSpec) => number;
  readsPerVisitor: (spec: WorkloadSpec) => number;
  writesPerVisitor: (spec: WorkloadSpec) => number;
  mediaViewsMultiplier: number;
  aiTriggerShare: number;
  jobTriggerShare: number;
}

const SCENARIO_CONFIGS: Record<ChaosScenarioId, ScenarioConfig> = {
  hn_front_page: {
    visitorsAt: (t) => {
      if (t < 3) return 8 + t * 12;
      if (t <= 15) return Math.round(40 + ((t - 3) / 12) * 180);
      return Math.max(30, Math.round(220 - ((t - 15) / 15) * 160));
    },
    requestsPerVisitor: (spec) => Math.max(3, spec.workload.apiRequestsPerSession),
    readsPerVisitor: (spec) => Math.max(4, spec.workload.readsPerSession),
    writesPerVisitor: (spec) => spec.workload.writesPerSession,
    mediaViewsMultiplier: 1,
    aiTriggerShare: 0.4,
    jobTriggerShare: 0.5,
  },
  product_hunt: {
    visitorsAt: (t) => (t < 4 ? 12 + t * 20 : t <= 24 ? 130 : Math.max(40, 130 - (t - 24) * 14)),
    requestsPerVisitor: (spec) => Math.max(4, spec.workload.apiRequestsPerSession),
    readsPerVisitor: (spec) => Math.max(3, spec.workload.readsPerSession),
    writesPerVisitor: (spec) => Math.max(2, spec.workload.writesPerSession * 1.5),
    mediaViewsMultiplier: 1.5,
    aiTriggerShare: 0.5,
    jobTriggerShare: 1,
  },
  tiktok_mention: {
    visitorsAt: (t) => (t < 5 ? 10 + t * 18 : t <= 20 ? 190 : Math.max(35, 190 - (t - 20) * 15)),
    requestsPerVisitor: (spec) => Math.max(2, spec.workload.apiRequestsPerSession),
    readsPerVisitor: (spec) => Math.max(2, spec.workload.readsPerSession),
    writesPerVisitor: (spec) => Math.max(0.5, spec.workload.writesPerSession),
    mediaViewsMultiplier: 4,
    aiTriggerShare: 0.2,
    jobTriggerShare: 0.3,
  },
  scraper_bot: {
    visitorsAt: (t) => (t === 0 ? 5 : 260),
    requestsPerVisitor: () => 2,
    readsPerVisitor: (spec) => Math.max(6, spec.workload.readsPerSession * 2),
    writesPerVisitor: () => 0,
    mediaViewsMultiplier: 5,
    aiTriggerShare: 0,
    jobTriggerShare: 0,
  },
};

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

export function simulateChaos(
  selection: StackSelection,
  spec: WorkloadSpec,
  scenarioId: ChaosScenarioId,
  overrides: Partial<SimulationAssumptions> = {},
  intensityMultiplier = 1,
): ChaosSimulationResult {
  const assumptions = { ...DEFAULT_SIMULATION_ASSUMPTIONS, ...overrides };
  const scenario = CHAOS_SCENARIO_META[scenarioId];
  const config = SCENARIO_CONFIGS[scenarioId];
  const providers = selectedProviders(selection);
  const scale = Number.isFinite(intensityMultiplier) && intensityMultiplier > 0 ? intensityMultiplier : 1;

  const cumulative: Record<string, number> = {
    requests: 0,
    computeTransfer: 0,
    originTransfer: 0,
    cacheCommands: 0,
    supabaseEgress: 0,
    dbRollingEgress: 0,
    neonComputeHours: 0,
    mediaReads: 0,
    mediaWrites: 0,
    mediaEgress: 0,
    jobExecutions: 0,
    jobEvents: 0,
    dailyMessages: 0,
    aiCalls: 0,
    aiTokens: 0,
  };

  const recentAiCalls: number[] = [];
  const lastState = new Map<ProviderId, ChaosNodeState>();
  const ticks: ChaosTick[] = [];
  const events: ChaosEvent[] = [];
  let peakIncomingRps = 0;
  let firstFailureSecond: number | null = null;
  let firstFailedProviderId: ProviderId | null = null;
  let cacheShieldActive = selection.cache !== undefined;
  let cacheBypassLogged = false;
  let failoverLogged = false;
  let persistentGatewayChoked = false;
  const offloadActive = assumptions.asyncQueueOffload && selection.background_jobs !== undefined;
  const fallbackAiProvider = assumptions.llmFailoverEnabled && selection.ai_llm !== undefined
    ? PROVIDERS[selection.ai_llm === "gemini-free" ? "groq-free" : "gemini-free"]
    : null;

  for (let second = 0; second <= scenario.durationSeconds; second += 1) {
    const visitors = Math.round(config.visitorsAt(second) * scale);
    const reqsPerVisitor = config.requestsPerVisitor(spec);
    const incomingRps = Math.round(visitors * reqsPerVisitor);
    peakIncomingRps = Math.max(peakIncomingRps, incomingRps);

    const authWork = selection.auth === "better-auth";
    const coldStartBlocking = new Set<ProviderId>();
    for (const { provider } of providers) {
      const coldSeconds = spec.workload.isDemoOrPortfolio
        ? Math.ceil(provider.coldStartMs / 1_000)
        : provider.coldStartMs <= 2_000
          ? Math.ceil(provider.coldStartMs / 1_000)
          : 0;
      if (coldSeconds > 0 && second < coldSeconds) {
        coldStartBlocking.add(provider.id);
      }
    }

    // Gateway failure halts downstream delivery for hard-stop / paused gateways.
    let gatewayBlocked = persistentGatewayChoked;
    let gatewayCold = false;
    for (const { provider, layers } of providers) {
      const isGateway = layers.includes("frontend_compute") || layers.includes("backend_server");
      if (!isGateway) continue;
      if (getPolicyViolations(provider, spec).length > 0) gatewayBlocked = true;
      if (coldStartBlocking.has(provider.id)) gatewayCold = true;
    }

    const effectiveVisitors = gatewayBlocked ? 0 : visitors;
    const effectiveRps = gatewayBlocked ? 0 : incomingRps;
    const effectiveCacheHit = cacheShieldActive ? assumptions.cacheHitRatio : 0;

    cumulative.requests += effectiveRps;
    const responseBytes = effectiveRps * assumptions.computeResponseKb * KB;
    cumulative.computeTransfer += responseBytes;
    cumulative.originTransfer += responseBytes * assumptions.vercelOriginTransferShare;

    const rawDbReads = effectiveVisitors * (config.readsPerVisitor(spec) + Number(authWork));
    const dbReads = rawDbReads * (1 - effectiveCacheHit);
    const dbWrites = effectiveVisitors * config.writesPerVisitor(spec) + (authWork ? effectiveVisitors * 0.2 : 0);
    const dbOpsThisSec = dbReads + dbWrites;
    const dbEgressThisSec = dbReads * spec.workload.avgDbRowKb * KB;

    if (selection.cache !== undefined) {
      cumulative.cacheCommands += effectiveRps * assumptions.cacheCommandsPerRequest;
    }
    cumulative.dbRollingEgress += dbEgressThisSec;
    cumulative.neonComputeHours += dbOpsThisSec * assumptions.neonComputeMsPerOperation
      * assumptions.neonComputeUnits / 3_600_000;

    const mediaEnabled = spec.capabilities.fileUploads || spec.workload.avgMediaUploadMbPerUser > 0;
    const mediaUploadsThisSec = mediaEnabled ? effectiveVisitors * 0.1 : 0;
    const mediaViewsPerUpload = Math.max(1, spec.workload.avgMediaViewsPerUpload || 1) * config.mediaViewsMultiplier;
    const mediaReadsThisSec = mediaEnabled ? effectiveVisitors * mediaViewsPerUpload : 0;
    const uploadMb = Math.max(0.25, spec.workload.avgMediaUploadMbPerUser || 0.25);
    const mediaEgressThisSec = mediaReadsThisSec * uploadMb * MB;

    cumulative.mediaWrites += mediaUploadsThisSec;
    cumulative.mediaReads += mediaReadsThisSec;
    cumulative.mediaEgress += mediaEgressThisSec;
    cumulative.supabaseEgress += dbEgressThisSec + (selection.file_storage === "supabase-free" ? mediaEgressThisSec : 0);

    const baseJobShare = spec.capabilities.backgroundJobs ? config.jobTriggerShare : 0;
    const offloadJobShare = offloadActive ? Math.max(baseJobShare, 0.4) : baseJobShare;
    const jobEventsThisSec = (spec.capabilities.backgroundJobs || offloadActive) ? effectiveVisitors * offloadJobShare : 0;
    const jobStepsPerTrigger = offloadActive
      ? Math.max(2, spec.workload.bgJobStepsPerTrigger)
      : Math.max(1, spec.workload.bgJobStepsPerTrigger);
    cumulative.jobEvents += jobEventsThisSec;
    cumulative.jobExecutions += jobEventsThisSec * jobStepsPerTrigger;
    cumulative.dailyMessages += jobEventsThisSec;

    const aiCallsThisSec = spec.capabilities.aiLlm ? effectiveVisitors * config.aiTriggerShare : 0;
    recentAiCalls.push(aiCallsThisSec);
    if (recentAiCalls.length > 60) recentAiCalls.shift();
    const rollingAiRpm = recentAiCalls.reduce((sum, count) => sum + count, 0);
    cumulative.aiCalls += aiCallsThisSec;
    cumulative.aiTokens += aiCallsThisSec * assumptions.aiTokensPerCall;

    const rawComputeMs = effectiveRps > 0
      ? (assumptions.viralComputeMsPerRequest ?? spec.workload.avgComputeMsPerRequest)
      : 0;
    const computeMs = offloadActive
      ? Math.min(rawComputeMs, assumptions.offloadedComputeMs)
      : rawComputeMs;

    // Evaluate cache first so an exhausted cache spills load on subsequent ticks.
    const nodeTicks: ChaosNodeTick[] = [];
    let anyChoked = gatewayBlocked;
    let failoverActiveThisTick = false;

    for (const { provider, layers } of providers) {
      const violations = getPolicyViolations(provider, spec);
      const isGateway = layers.includes("frontend_compute") || layers.includes("backend_server");
      const isFailoverPrimary = fallbackAiProvider !== null && provider.layer === "ai_llm";
      const meterUsage: Partial<Record<Meter, number>> = {
        dailyRequests: cumulative.requests,
        monthlyRequests: cumulative.requests,
        requestCpu: computeMs,
        computeTransfer: cumulative.computeTransfer,
        originTransfer: cumulative.originTransfer,
        connections: effectiveVisitors * assumptions.dbConnectionsPerViralVisitor,
        dbOpsPerSecond: dbOpsThisSec,
        dbRollingEgress: cumulative.dbRollingEgress,
        supabaseEgress: cumulative.supabaseEgress,
        neonComputeHours: cumulative.neonComputeHours,
        mediaReads: cumulative.mediaReads,
        mediaWrites: cumulative.mediaWrites,
        mediaEgress: cumulative.mediaEgress,
        cacheCommands: cumulative.cacheCommands,
        jobExecutions: cumulative.jobExecutions,
        jobEvents: cumulative.jobEvents,
        concurrentSteps: jobEventsThisSec * jobStepsPerTrigger * (assumptions.jobStepDurationMs / 1_000),
        dailyMessages: cumulative.dailyMessages,
        aiRequestsPerMinute: rollingAiRpm,
        aiRequestsPerDay: cumulative.aiCalls,
        aiTokensPerDay: cumulative.aiTokens,
      };

      let maxRatio = 0;
      let limitingMeter: Meter | null = null;
      for (const quota of provider.limits) {
        const limit = quotaLimitValue(quota, assumptions);
        const used = meterUsage[quota.meter];
        if (limit === null || used === undefined) continue;
        const ratio = used / limit;
        if (ratio >= maxRatio) {
          maxRatio = ratio;
          limitingMeter = quota.meter;
        }
      }

      let combinedRatio = maxRatio;
      let overflowRatio = 0;
      if (isFailoverPrimary && fallbackAiProvider && maxRatio >= 1) {
        const fallbackRpmQuota = fallbackAiProvider.limits.find((q) => q.meter === "aiRequestsPerMinute");
        const primaryRpmQuota = provider.limits.find((q) => q.meter === "aiRequestsPerMinute");
        const primaryRpmLimit = primaryRpmQuota ? quotaLimitValue(primaryRpmQuota, assumptions) ?? 0 : 0;
        const fallbackRpmLimit = fallbackRpmQuota ? quotaLimitValue(fallbackRpmQuota, assumptions) ?? 0 : 0;
        const combinedRpmLimit = primaryRpmLimit + fallbackRpmLimit;
        if (combinedRpmLimit > 0 && limitingMeter === "aiRequestsPerMinute") {
          failoverActiveThisTick = true;
          combinedRatio = rollingAiRpm / combinedRpmLimit;
          overflowRatio = fallbackRpmLimit > 0 ? Math.max(0, rollingAiRpm - primaryRpmLimit) / fallbackRpmLimit : 1;
        }
      }

      let state: ChaosNodeState = "ok";
      if (violations.length > 0) {
        state = "choked";
      } else if (gatewayBlocked && !isGateway) {
        state = "starved";
      } else if (coldStartBlocking.has(provider.id)) {
        state = "cold_start";
      } else if (combinedRatio >= 1) {
        state = provider.overageBehavior === "surprise_bill" ? "overage_billing" : "choked";
      } else if (failoverActiveThisTick || maxRatio >= 0.7) {
        state = "warning";
      }

      if (failoverActiveThisTick && fallbackAiProvider && !failoverLogged) {
        failoverLogged = true;
        events.push({
          second,
          providerId: provider.id,
          state: "warning",
          meter: limitingMeter,
          message: `${provider.name} hit its RPM ceiling; overflow traffic rerouting to ${fallbackAiProvider.name}.`,
        });
      }

      if (provider.id === selection.cache && state === "choked") {
        cacheShieldActive = false;
        if (!cacheBypassLogged) {
          cacheBypassLogged = true;
          events.push({
            second,
            providerId: provider.id,
            state: "choked",
            meter: limitingMeter,
            message: `${provider.name} exhausted its free command quota; cache misses now cascade to the database.`,
          });
        }
      }

      if (state === "choked" && isGateway) {
        anyChoked = true;
        persistentGatewayChoked = true;
      }
      if ((state === "choked" || state === "overage_billing") && firstFailureSecond === null) {
        firstFailureSecond = second;
        firstFailedProviderId = provider.id;
      }

      const previousState = lastState.get(provider.id);
      if (state !== "ok" && state !== previousState) {
        lastState.set(provider.id, state);
        if (
          !(provider.id === selection.cache && state === "choked" && cacheBypassLogged)
          && !(failoverActiveThisTick && state === "warning" && failoverLogged)
        ) {
          events.push({
            second,
            providerId: provider.id,
            state,
            meter: limitingMeter,
            message: describeChaosEvent(provider, state, limitingMeter, violations.length > 0),
          });
        }
      }

      const queuedRequests = state === "cold_start" ? incomingRps : 0;
      const droppedRequests = state === "choked" || state === "starved" ? incomingRps : 0;
      nodeTicks.push({
        providerId: provider.id,
        layers,
        state,
        ratio: maxRatio,
        limitingMeter,
        queuedRequests,
        droppedRequests,
      });

      if (isFailoverPrimary && fallbackAiProvider) {
        const fbState: ChaosNodeState = gatewayBlocked
          ? "starved"
          : combinedRatio >= 1
            ? "choked"
            : failoverActiveThisTick
              ? (overflowRatio >= 0.7 ? "warning" : "ok")
              : "ok";
        nodeTicks.push({
          providerId: fallbackAiProvider.id,
          layers: ["ai_llm"],
          state: fbState,
          ratio: overflowRatio,
          limitingMeter: "aiRequestsPerMinute",
          queuedRequests: 0,
          droppedRequests: fbState === "choked" || fbState === "starved" ? incomingRps : 0,
        });
      }
    }

    const blockedRps = anyChoked ? incomingRps : gatewayCold ? Math.round(incomingRps * 0.5) : 0;
    const servedRps = Math.max(0, incomingRps - blockedRps);
    ticks.push({
      second,
      incomingRps,
      servedRps,
      blockedRps,
      cacheShieldActive,
      failoverActive: failoverActiveThisTick,
      offloadActive,
      nodes: nodeTicks,
    });
  }

  return {
    scenario,
    ticks,
    events,
    peakIncomingRps,
    firstFailureSecond,
    firstFailedProviderId,
    survivedFullReplay: firstFailureSecond === null,
  };
}

function describeChaosEvent(
  provider: Provider,
  state: ChaosNodeState,
  meter: Meter | null,
  hasViolation: boolean,
): string {
  if (hasViolation) return `${provider.name} violates project constraints before traffic begins.`;
  switch (state) {
    case "cold_start":
      return `${provider.name} is waking from idle; incoming requests queue.`;
    case "warning":
      return `${provider.name} crossed 70% of ${meter ?? "free quota"}.`;
    case "choked":
      return provider.id === "cloudflare-workers" && meter === "dailyRequests"
        ? "Cloudflare Workers hit 100k daily requests (Error 1027)."
        : `${provider.name} hit its ${meter ?? "free"} hard ceiling and stopped serving.`;
    case "overage_billing":
      return `${provider.name} crossed free allowance and entered pay-as-you-go billing.`;
    case "starved":
      return `${provider.name} is starved because an upstream gateway choked.`;
    case "ok":
      return `${provider.name} recovered.`;
  }
}
