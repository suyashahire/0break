import { PROVIDERS, supportsLayer } from "../registry/providers";
import type { Layer, ProviderId } from "../registry/types";
import type { StackSelection, WorkloadSpec } from "../workload";

export const BUDGET_OPTIONS = [
  ["zero", "$0 only"], ["under_25", "Under $25 / month"], ["scale", "Scale-ready"],
] as const;

export const USE_OPTIONS = [["personal", "Personal"], ["commercial", "Commercial"]] as const;

export const STACK_OPTIONS = [
  ["auto", "Auto"], ["nextjs", "Next.js"], ["python_fastapi", "Python / FastAPI"], ["mern", "MERN"],
] as const;

export const ACCESS_OPTIONS = [
  ["balanced", "Balanced"], ["read_heavy", "Read-heavy"], ["write_heavy", "Write-heavy"],
] as const;

export const PAYLOAD_OPTIONS = [
  ["text_only", "Text only"], ["images", "Images"], ["heavy_media", "Heavy media"],
] as const;

export const CAPABILITIES = [
  ["auth", "Authentication"], ["payments", "Payments"], ["realtime", "Realtime"],
  ["fileUploads", "File uploads"], ["backgroundJobs", "Background jobs"], ["aiLlm", "AI models"],
] as const satisfies ReadonlyArray<readonly [keyof WorkloadSpec["capabilities"], string]>;

export const MIN_MAU = 100;
export const MAX_MAU = 100_000;

function readOption<T extends string>(params: URLSearchParams, key: string, options: readonly (readonly [T, string])[]): T {
  const value = params.get(key);
  return options.find(([option]) => option === value)?.[0] ?? options[0][0];
}

function readBoundedNumber(params: URLSearchParams, key: string, min: number, max: number, fallback: number): number {
  const raw = params.get(key);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function parseSelectionParam(params: URLSearchParams): StackSelection | undefined {
  const raw = params.get("providers");
  if (!raw) return undefined;
  const parsed: Partial<Record<Layer, ProviderId>> = {};
  for (const pair of raw.split(",")) {
    const [layer, providerId] = pair.split(":");
    if (!layer || !providerId) continue;
    const provider = PROVIDERS[providerId as ProviderId];
    if (provider && supportsLayer(provider, layer as Layer)) {
      parsed[layer as Layer] = provider.id;
    }
  }
  return Object.keys(parsed).length > 0 ? parsed : undefined;
}

export function buildManualSpec(params = new URLSearchParams()): WorkloadSpec {
  const pitch = params.get("pitch")?.trim().slice(0, 400) ?? "";
  const title = pitch.split(/\r?\n/, 1)[0].slice(0, 70).trim() || "Untitled project";
  const mau = Number(params.get("mau") ?? 1_000);
  const access = readOption(params, "access", ACCESS_OPTIONS);
  const payload = readOption(params, "payload", PAYLOAD_OPTIONS);
  const capabilities: WorkloadSpec["capabilities"] = {
    auth: params.has("auth"),
    payments: params.has("payments"),
    realtime: params.has("realtime"),
    fileUploads: params.has("fileUploads") || payload !== "text_only",
    backgroundJobs: params.has("backgroundJobs"),
    aiLlm: params.has("aiLlm"),
  };

  const defaultReads = access === "read_heavy" ? 12 : access === "write_heavy" ? 2 : 4;
  const defaultWrites = access === "write_heavy" ? 8 : 1;
  const defaultMediaViews = payload === "text_only" ? 0 : 8;

  return {
    projectName: title,
    slugSuggestion: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "manual",
    budgetMode: readOption(params, "budget", BUDGET_OPTIONS),
    useMode: readOption(params, "use", USE_OPTIONS),
    noCreditCard: params.has("noCard"),
    stackPreference: readOption(params, "stack", STACK_OPTIONS),
    capabilities,
    workload: {
      initialMau: Number.isSafeInteger(mau) ? Math.min(MAX_MAU, Math.max(MIN_MAU, mau)) : 1_000,
      sessionsPerUserPerMonth: 4,
      apiRequestsPerSession: readBoundedNumber(params, "apiReqs", 1, 10_000, 4),
      readsPerSession: readBoundedNumber(params, "reads", 0, 10_000, defaultReads),
      writesPerSession: readBoundedNumber(params, "writes", 0, 10_000, defaultWrites),
      avgDbRowKb: 2,
      avgMediaUploadMbPerUser: payload === "heavy_media" ? 30 : payload === "images" ? 1 : 0,
      avgMediaViewsPerUpload: readBoundedNumber(params, "mediaViews", 0, 10_000, defaultMediaViews),
      avgComputeMsPerRequest: readBoundedNumber(params, "computeMs", 0, 10_000, 4),
      aiCallsPerUserPerMonth: capabilities.aiLlm ? 1 : 0,
      bgJobStepsPerTrigger: capabilities.backgroundJobs ? 2 : 0,
      isDemoOrPortfolio: params.has("demo"),
    },
    killShotCritique: { hardestBottleneckTitle: "", hardestBottleneckExplanation: "", hiddenTrapWarning: "" },
  };
}
