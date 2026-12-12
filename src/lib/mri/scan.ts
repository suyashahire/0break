import { PROVIDERS, supportsLayer } from "../registry/providers";
import type { Layer, ProviderId } from "../registry/types";
import type { StackSelection, WorkloadSpec } from "../workload";

export interface RepoFileInput {
  readonly path: string;
  readonly content: string;
}

export interface RepoFinding {
  readonly severity: "info" | "warning" | "critical";
  readonly rule: "polling_interval" | "raw_storage_img" | "unbounded_query" | "heavy_sync_compute";
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly impact: string;
}

export interface RepoScanResult {
  readonly projectName: string;
  readonly stackPreference: WorkloadSpec["stackPreference"];
  readonly detectedSelection: StackSelection;
  readonly capabilities: WorkloadSpec["capabilities"];
  readonly workloadOverrides: Partial<WorkloadSpec["workload"]>;
  readonly detectedProviders: readonly ProviderId[];
  readonly findings: readonly RepoFinding[];
  readonly filesScanned: number;
}

const DEPENDENCY_PROVIDERS: ReadonlyArray<readonly [RegExp, ProviderId, Layer?]> = [
  [/^@supabase\/(supabase-js|ssr|auth-helpers)/, "supabase-free", "database"],
  [/^@neondatabase\/serverless/, "neon-free", "database"],
  [/^(mongoose|mongodb)$/, "mongodb-atlas-m0", "database"],
  [/^@clerk\//, "clerk-hobby", "auth"],
  [/^better-auth$/, "better-auth", "auth"],
  [/^@upstash\/redis$/, "upstash-redis", "cache"],
  [/^@upstash\/qstash$/, "upstash-qstash", "background_jobs"],
  [/^@upstash\/blob$/, "upstash-blob", "file_storage"],
  [/^inngest$/, "inngest-free", "background_jobs"],
  [/^@google\/(generative-ai|genai)$/, "gemini-free", "ai_llm"],
  [/^groq-sdk$/, "groq-free", "ai_llm"],
  [/^@opennextjs\/cloudflare$/, "cloudflare-workers", "frontend_compute"],
  [/^@vercel\//, "vercel-hobby", "frontend_compute"],
];

const ENV_PROVIDERS: ReadonlyArray<readonly [RegExp, ProviderId, Layer?]> = [
  [/\bMONGODB_URI\b/, "mongodb-atlas-m0", "database"],
  [/\bSUPABASE_URL\b|\bNEXT_PUBLIC_SUPABASE_URL\b/, "supabase-free", "database"],
  [/\bSUPABASE_STORAGE_BUCKET\b/, "supabase-free", "file_storage"],
  [/\bR2_ACCOUNT_ID\b|\bR2_BUCKET_NAME\b/, "cloudflare-r2", "file_storage"],
  [/\bUPSTASH_BLOB_TOKEN\b/, "upstash-blob", "file_storage"],
  [/\bCLERK_SECRET_KEY\b|\bNEXT_PUBLIC_CLERK_PUBLISHABLE_KEY\b/, "clerk-hobby", "auth"],
  [/\bBETTER_AUTH_SECRET\b/, "better-auth", "auth"],
  [/\bUPSTASH_REDIS_REST_URL\b/, "upstash-redis", "cache"],
  [/\bINNGEST_EVENT_KEY\b/, "inngest-free", "background_jobs"],
  [/\bQSTASH_TOKEN\b/, "upstash-qstash", "background_jobs"],
  [/\bGEMINI_API_KEY\b/, "gemini-free", "ai_llm"],
  [/\bGROQ_API_KEY\b/, "groq-free", "ai_llm"],
];

function basename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

function lineOf(content: string, index: number): number {
  return content.slice(0, index).split("\n").length;
}

function assignProvider(selection: Partial<Record<Layer, ProviderId>>, id: ProviderId, preferredLayer?: Layer) {
  const provider = PROVIDERS[id];
  const layer = preferredLayer && supportsLayer(provider, preferredLayer) ? preferredLayer : provider.layer;
  if (!selection[layer]) selection[layer] = id;
}

export function parseGitHubRepoUrl(rawUrl: string): { owner: string; repo: string } | null {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/.*)?$/);
  if (!match) return null;
  const [, owner, repo] = match;
  if (owner.includes("..") || repo.includes("..")) return null;
  return { owner, repo };
}

export function scanRepositoryFiles(files: readonly RepoFileInput[], fallbackName = "Scanned repository"): RepoScanResult {
  const selection: Partial<Record<Layer, ProviderId>> = {};
  const capabilities: WorkloadSpec["capabilities"] = {
    auth: false,
    payments: false,
    realtime: false,
    fileUploads: false,
    backgroundJobs: false,
    aiLlm: false,
  };
  let projectName = fallbackName;
  let stackPreference: WorkloadSpec["stackPreference"] = "auto";
  const findings: RepoFinding[] = [];
  const allDependencies = new Set<string>();

  for (const file of files) {
    const name = basename(file.path).toLowerCase();
    if (name === "package.json") {
      try {
        const pkg = JSON.parse(file.content) as {
          name?: unknown;
          dependencies?: Record<string, unknown>;
          devDependencies?: Record<string, unknown>;
        };
        if (typeof pkg.name === "string" && pkg.name.trim()) {
          projectName = pkg.name.trim().slice(0, 70);
        }
        for (const group of [pkg.dependencies, pkg.devDependencies]) {
          if (!group || typeof group !== "object") continue;
          for (const dep of Object.keys(group)) allDependencies.add(dep);
        }
      } catch {
        // Ignore malformed package.json rather than crashing the client scanner.
      }
    } else if (name === "wrangler.jsonc" || name === "wrangler.toml") {
      assignProvider(selection, "cloudflare-workers", "frontend_compute");
    } else if (name === "vercel.json") {
      assignProvider(selection, "vercel-hobby", "frontend_compute");
    } else if (name === "render.yaml") {
      assignProvider(selection, "render-free", "backend_server");
    } else if (name === "requirements.txt" || name === "pyproject.toml") {
      if (/fastapi|uvicorn/i.test(file.content)) stackPreference = "python_fastapi";
      if (/pymongo|motor/i.test(file.content)) assignProvider(selection, "mongodb-atlas-m0", "database");
      if (/supabase/i.test(file.content)) assignProvider(selection, "supabase-free", "database");
      if (/google-generativeai|google-genai/i.test(file.content)) assignProvider(selection, "gemini-free", "ai_llm");
      if (/groq/i.test(file.content)) assignProvider(selection, "groq-free", "ai_llm");
    }

    if (name.startsWith(".env") || name === "wrangler.jsonc" || name === "wrangler.toml") {
      for (const [pattern, providerId, layer] of ENV_PROVIDERS) {
        if (pattern.test(file.content)) {
          assignProvider(selection, providerId, layer);
        }
      }
      if (/DATABASE_URL=.*neon\.tech/i.test(file.content)) {
        assignProvider(selection, "neon-free", "database");
      }
    }
  }

  for (const dep of allDependencies) {
    for (const [pattern, providerId, layer] of DEPENDENCY_PROVIDERS) {
      if (pattern.test(dep)) assignProvider(selection, providerId, layer);
    }
    if (dep === "stripe" || dep.startsWith("@lemonsqueezy/") || dep.startsWith("@polar-sh/")) {
      capabilities.payments = true;
    }
    if (dep === "socket.io" || dep === "socket.io-client" || dep === "pusher" || dep === "ably") {
      capabilities.realtime = true;
    }
    if (dep === "uploadthing" || dep === "@aws-sdk/client-s3" || dep === "@upstash/blob") {
      capabilities.fileUploads = true;
    }
    if (dep === "ai") capabilities.aiLlm = true;
  }

  if (allDependencies.has("next")) stackPreference = "nextjs";
  else if (allDependencies.has("express") && (allDependencies.has("mongoose") || allDependencies.has("mongodb"))) {
    stackPreference = "mern";
  }

  let extraApiRequests = 0;
  let extraReads = 0;
  let extraMediaViews = 0;
  let maxComputeMs = 4;

  const sourcePattern = /\.(ts|tsx|js|jsx|mjs|cjs|py)$/i;
  for (const file of files) {
    if (!sourcePattern.test(file.path) || file.path.includes("node_modules")) continue;

    // 1. Polling intervals hitting API routes
    const intervalMatch = file.content.match(/setInterval\s*\((?:\([^)]*\)|[^)])*?,\s*(\d{2,5})\s*\)/);
    if (intervalMatch && /fetch\s*\(|axios\./.test(file.content)) {
      const ms = Number(intervalMatch[1]);
      if (Number.isFinite(ms) && ms > 0 && ms <= 15_000) {
        const pollsPerMin = Math.round(60_000 / ms);
        extraApiRequests = Math.max(extraApiRequests, pollsPerMin * 3);
        findings.push({
          severity: "critical",
          rule: "polling_interval",
          file: file.path,
          line: lineOf(file.content, intervalMatch.index ?? 0),
          message: `Polling interval every ${ms} ms alongside network fetch.`,
          impact: `Adds ~${pollsPerMin} requests/min per active tab; burns Redis commands and daily Worker quotas.`,
        });
      }
    }

    // 2. Direct Supabase / object storage URLs rendered in <img> without CDN/proxy
    const imgMatch = file.content.match(/<(?:img|Image)\b[^>]*?(?:supabase\.co\/storage|r2\.dev|blob\.upstash)[^>]*>/i);
    if (imgMatch) {
      capabilities.fileUploads = true;
      extraMediaViews = Math.max(extraMediaViews, 20);
      findings.push({
        severity: "warning",
        rule: "raw_storage_img",
        file: file.path,
        line: lineOf(file.content, imgMatch.index ?? 0),
        message: "Direct uncached storage URL inside image tag.",
        impact: "Amplifies outbound egress on every page render (critical against Supabase's 5 GB egress cap).",
      });
    }

    // 3. Unbounded database queries (.find({}) without .limit or SELECT * without LIMIT)
    const unboundedMatch = file.content.match(/\.find\s*\(\s*\{\s*\}\s*\)(?![^;]{0,80}\.limit\s*\()/);
    if (unboundedMatch) {
      extraReads = Math.max(extraReads, 18);
      findings.push({
        severity: "warning",
        rule: "unbounded_query",
        file: file.path,
        line: lineOf(file.content, unboundedMatch.index ?? 0),
        message: "Unbounded collection scan `.find({})` without `.limit()`.",
        impact: "Multiplies rows transferred per session and accelerates DB rolling egress exhaustion.",
      });
    }

    // 4. Heavy synchronous CPU libraries inside route/API files
    const isRouteFile = /(?:route|api|worker|server)\.(?:ts|js|py)$/i.test(file.path) || file.path.includes("/api/");
    const heavyMatch = file.content.match(/\b(pdf-parse|sharp|bcrypt|pbkdf2Sync|scryptSync)\b/);
    if (isRouteFile && heavyMatch) {
      maxComputeMs = Math.max(maxComputeMs, 12);
      findings.push({
        severity: "critical",
        rule: "heavy_sync_compute",
        file: file.path,
        line: lineOf(file.content, heavyMatch.index ?? 0),
        message: `Heavy CPU library \`${heavyMatch[1]}\` imported in server/route handler.`,
        impact: "Risks exceeding Cloudflare Workers' 10 ms CPU-per-request limit under load.",
      });
    }
  }

  if (selection.auth) capabilities.auth = true;
  if (selection.file_storage) capabilities.fileUploads = true;
  if (selection.background_jobs) capabilities.backgroundJobs = true;
  if (selection.ai_llm) capabilities.aiLlm = true;
  if (selection.database === "supabase-free" && files.some((file) => /\.channel\s*\(/.test(file.content))) {
    capabilities.realtime = true;
  }

  const workloadOverrides: Partial<WorkloadSpec["workload"]> = {};
  if (extraApiRequests > 0) workloadOverrides.apiRequestsPerSession = extraApiRequests;
  if (extraReads > 0) workloadOverrides.readsPerSession = extraReads;
  if (extraMediaViews > 0) {
    workloadOverrides.avgMediaUploadMbPerUser = 1;
    workloadOverrides.avgMediaViewsPerUpload = extraMediaViews;
  }
  if (maxComputeMs > 4) workloadOverrides.avgComputeMsPerRequest = maxComputeMs;

  return {
    projectName,
    stackPreference,
    detectedSelection: selection,
    capabilities,
    workloadOverrides,
    detectedProviders: [...new Set(Object.values(selection))],
    findings,
    filesScanned: files.length,
  };
}

export function buildMriWorkspaceHash(scan: RepoScanResult): string {
  const params = new URLSearchParams();
  params.set("pitch", scan.projectName);
  if (scan.stackPreference !== "auto") params.set("stack", scan.stackPreference);
  for (const [key, enabled] of Object.entries(scan.capabilities)) {
    if (enabled) params.set(key, "on");
  }
  if (scan.workloadOverrides.apiRequestsPerSession) {
    params.set("apiReqs", String(scan.workloadOverrides.apiRequestsPerSession));
  }
  if (scan.workloadOverrides.readsPerSession) {
    params.set("reads", String(scan.workloadOverrides.readsPerSession));
  }
  if (scan.workloadOverrides.avgMediaViewsPerUpload) {
    params.set("payload", "images");
    params.set("mediaViews", String(scan.workloadOverrides.avgMediaViewsPerUpload));
  }
  if (scan.workloadOverrides.avgComputeMsPerRequest) {
    params.set("computeMs", String(scan.workloadOverrides.avgComputeMsPerRequest));
  }
  const selectionEntries = Object.entries(scan.detectedSelection)
    .map(([layer, id]) => `${layer}:${id}`)
    .join(",");
  if (selectionEntries) params.set("providers", selectionEntries);
  return params.toString();
}
