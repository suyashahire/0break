import { PROVIDERS, supportsLayer } from "../registry/providers";
import type { Layer, ProviderId } from "../registry/types";
import { simulate, type SimulationMode } from "../simulator/simulate";
import { buildGrowthLadder, diagnoseBottleneckShape } from "../solver/diagnosis";
import { solve } from "../solver/solve";
import { solveSpeedrun } from "../solver/speedrun";
import { deriveWiringRules } from "../solver/wiring";
import { buildMriWorkspaceHash, scanRepositoryFiles, type RepoFileInput } from "../mri/scan";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";

export interface McpToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: {
    readonly type: "object";
    readonly properties: Record<string, unknown>;
    readonly required?: readonly string[];
  };
}

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "audit_stack_change",
    description:
      "Deterministically simulate a free-tier stack selection and return breaking MAU, bottleneck node, ToS violations, wiring rules, and growth ladder.",
    inputSchema: {
      type: "object",
      properties: {
        selection: {
          type: "object",
          description: "Map of layer -> ProviderId (e.g. frontend_compute: 'cloudflare-workers', database: 'neon-free').",
        },
        mau: { type: "number", description: "Target monthly active users to test (default 1000)." },
        mode: { type: "string", enum: ["steady", "viral_spike", "storage_creep", "egress"] },
        useMode: { type: "string", enum: ["personal", "commercial"] },
        noCreditCard: { type: "boolean" },
        capabilities: { type: "object" },
        workload: { type: "object" },
        assumptions: { type: "object" },
      },
      required: ["selection"],
    },
  },
  {
    name: "scan_local_repo",
    description:
      "Scan repository files (package.json, .env.example, source files) for free-tier footguns and compute the detected stack breaking point.",
    inputSchema: {
      type: "object",
      properties: {
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              content: { type: "string" },
            },
            required: ["path", "content"],
          },
        },
        projectName: { type: "string" },
        mau: { type: "number" },
        useMode: { type: "string", enum: ["personal", "commercial"] },
        mode: { type: "string", enum: ["steady", "viral_spike", "storage_creep", "egress"] },
        assumptions: { type: "object" },
      },
      required: ["files"],
    },
  },
  {
    name: "speedrun_optimize",
    description:
      "Run the deterministic Constraint Solver across all eligible free-tier providers to find the maximum-$0 MAU, no-card, and low-lock-in stacks.",
    inputSchema: {
      type: "object",
      properties: {
        useMode: { type: "string", enum: ["personal", "commercial"] },
        noCreditCard: { type: "boolean" },
        mode: { type: "string", enum: ["steady", "viral_spike", "storage_creep", "egress"] },
        capabilities: { type: "object" },
        workload: { type: "object" },
        assumptions: { type: "object" },
      },
    },
  },
];

function buildWorkloadSpec(args: Record<string, unknown>): WorkloadSpec {
  const rawCaps = (args.capabilities ?? {}) as Partial<WorkloadSpec["capabilities"]>;
  const rawWorkload = (args.workload ?? {}) as Partial<WorkloadSpec["workload"]>;
  const rawMau = typeof args.mau === "number" && Number.isFinite(args.mau)
    ? Math.max(100, Math.round(args.mau))
    : typeof rawWorkload.initialMau === "number" && Number.isFinite(rawWorkload.initialMau)
      ? Math.max(100, Math.round(rawWorkload.initialMau))
      : 1_000;
  const projectName = typeof args.projectName === "string" && args.projectName.trim()
    ? args.projectName.trim().slice(0, 70)
    : "Local Workspace";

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
      aiLlm: Boolean(rawCaps.aiLlm),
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
      isDemoOrPortfolio: Boolean(rawWorkload.isDemoOrPortfolio),
    },
    killShotCritique: {
      hardestBottleneckTitle: "Local audit baseline",
      hardestBottleneckExplanation: "Evaluated deterministically from local workload constraints.",
      hiddenTrapWarning: "Verify provider rate and ToS ceilings before launch.",
    },
  };
}

function normalizeMode(raw: unknown): SimulationMode {
  return raw === "viral_spike" || raw === "storage_creep" || raw === "egress"
    ? raw
    : "steady";
}

function parseSelection(raw: unknown): StackSelection {
  if (!raw || typeof raw !== "object") return {};
  const result: Partial<Record<Layer, ProviderId>> = {};
  for (const [layer, providerId] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof providerId !== "string") continue;
    const provider = PROVIDERS[providerId as ProviderId];
    if (provider && supportsLayer(provider, layer as Layer)) {
      result[layer as Layer] = provider.id;
    }
  }
  return result;
}

export type McpToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

export function callMcpTool(name: string, args: Record<string, unknown> = {}): McpToolResult {
  const mode = normalizeMode(args.mode);
  const assumptions = (args.assumptions ?? {}) as Partial<SimulationAssumptions>;

  if (name === "audit_stack_change") {
    const spec = buildWorkloadSpec(args);
    const parsedSelection = parseSelection(args.selection);
    const selection = Object.keys(parsedSelection).length > 0
      ? parsedSelection
      : solve(spec, mode, assumptions).selection;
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
          tosViolated: node.policyViolations.length > 0,
        })),
        wiringRules,
        growthLadder,
      },
    };
  }

  if (name === "scan_local_repo") {
    const rawFiles = Array.isArray(args.files) ? args.files : [];
    const files: RepoFileInput[] = rawFiles
      .filter((item): item is { path: string; content: string } =>
        Boolean(item && typeof item === "object" && typeof (item as RepoFileInput).path === "string" && typeof (item as RepoFileInput).content === "string"))
      .map((item) => ({ path: item.path, content: item.content }));

    const fallbackName = typeof args.projectName === "string" ? args.projectName : undefined;
    const scan = scanRepositoryFiles(files, fallbackName);
    const baseSpec = buildWorkloadSpec({
      ...args,
      projectName: scan.projectName,
      capabilities: {
        ...scan.capabilities,
        ...(typeof args.capabilities === "object" && args.capabilities ? args.capabilities : {}),
      },
      workload: {
        ...scan.workloadOverrides,
        ...(typeof args.workload === "object" && args.workload ? args.workload : {}),
      },
    });
    const solved = solve(baseSpec, mode, assumptions);
    const selection = Object.keys(scan.detectedSelection).length > 0
      ? { ...solved.selection, ...scan.detectedSelection }
      : solved.selection;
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
        workspaceUrlHash: buildMriWorkspaceHash(scan),
      },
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
          averageEscapeScore: speedrun.maxRunway.averageEscapeScore,
        },
        noCard: {
          selection: speedrun.noCard.selection,
          breakingMau: speedrun.noCard.breakingMau,
          breakingMauGain: speedrun.noCard.breakingMauGain,
          usedCacheShield: speedrun.noCard.usedCacheShield,
          averageEscapeScore: speedrun.noCard.averageEscapeScore,
        },
        lowLockIn: {
          selection: speedrun.lowLockIn.selection,
          breakingMau: speedrun.lowLockIn.breakingMau,
          breakingMauGain: speedrun.lowLockIn.breakingMauGain,
          usedCacheShield: speedrun.lowLockIn.usedCacheShield,
          averageEscapeScore: speedrun.lowLockIn.averageEscapeScore,
        },
      },
    };
  }

  return { ok: false, error: `Unknown tool: ${name}` };
}
