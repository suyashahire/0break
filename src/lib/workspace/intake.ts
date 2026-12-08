import type { WorkloadSpec } from "../workload";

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
      apiRequestsPerSession: 4,
      readsPerSession: access === "read_heavy" ? 12 : access === "write_heavy" ? 2 : 4,
      writesPerSession: access === "write_heavy" ? 8 : 1,
      avgDbRowKb: 2,
      avgMediaUploadMbPerUser: payload === "heavy_media" ? 30 : payload === "images" ? 1 : 0,
      avgMediaViewsPerUpload: payload === "text_only" ? 0 : 8,
      avgComputeMsPerRequest: 4,
      aiCallsPerUserPerMonth: capabilities.aiLlm ? 1 : 0,
      bgJobStepsPerTrigger: capabilities.backgroundJobs ? 2 : 0,
      isDemoOrPortfolio: params.has("demo"),
    },
    killShotCritique: { hardestBottleneckTitle: "", hardestBottleneckExplanation: "", hiddenTrapWarning: "" },
  };
}
