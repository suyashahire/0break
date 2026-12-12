import type { ProviderId } from "../registry/types";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";

export interface WiringRule {
  readonly id: string;
  readonly pairLabel: string;
  readonly rule: string;
  readonly providers: readonly ProviderId[];
}

export function deriveWiringRules(
  selection: StackSelection,
  spec: WorkloadSpec,
  assumptions?: Partial<SimulationAssumptions>,
): readonly WiringRule[] {
  const rules: WiringRule[] = [];
  const compute = selection.frontend_compute;
  const backend = selection.backend_server;
  const db = selection.database;
  const storage = selection.file_storage;
  const auth = selection.auth;
  const cache = selection.cache;
  const jobs = selection.background_jobs;
  const ai = selection.ai_llm;

  if (compute === "cloudflare-workers" && storage === "cloudflare-r2") {
    rules.push({
      id: "workers-r2-presigned",
      pairLabel: "Cloudflare Workers + R2",
      rule: "Never proxy file uploads through Workers (hits 10 ms CPU / 128 MB RAM caps)—issue presigned upload URLs straight from browser to R2.",
      providers: ["cloudflare-workers", "cloudflare-r2"],
    });
  } else if (compute === "cloudflare-workers" && storage) {
    rules.push({
      id: "workers-storage-direct",
      pairLabel: "Cloudflare Workers + Storage",
      rule: "Generate short-lived signed upload URLs in Workers and stream binary payloads directly between browser and object storage.",
      providers: ["cloudflare-workers", storage],
    });
  }

  if (cache === "upstash-redis" && db) {
    rules.push({
      id: "redis-db-cache-ttl",
      pairLabel: "Upstash Redis + Database",
      rule: "Cache public read endpoints with a short TTL (e.g. 60s) so ~75% of read traffic never burns DB compute hours, egress, or M0 ops/sec.",
      providers: ["upstash-redis", db],
    });
  }

  if (auth === "better-auth" && db) {
    rules.push({
      id: "better-auth-colocated-db",
      pairLabel: "Better Auth + Primary DB",
      rule: "Keep auth tables inside your primary database instead of adding a separate paid MAU meter; index session lookups and monitor DB storage growth.",
      providers: ["better-auth", db],
    });
  }

  if (compute === "cloudflare-workers" && ai) {
    rules.push({
      id: "workers-llm-streaming",
      pairLabel: "Cloudflare Workers + AI Model",
      rule: "Stream LLM responses immediately and keep document or PDF parsing outside Workers so active CPU stays under the 10 ms per-request limit.",
      providers: ["cloudflare-workers", ai],
    });
  }

  if (storage === "supabase-free") {
    rules.push({
      id: "supabase-storage-egress-cache",
      pairLabel: "Supabase Storage Egress",
      rule: "Serve public assets behind an edge CDN cache or immutable cache headers so repeat views do not exhaust Supabase's 5 GB shared monthly egress.",
      providers: ["supabase-free"],
    });
  }

  if (storage === "cloudflare-r2") {
    rules.push({
      id: "r2-upload-throttling",
      pairLabel: "Cloudflare R2 Guardrails",
      rule: "Enforce client-side file size caps and authenticated upload rate limits before issuing presigned URLs—R2 requires a card and bills Class A/B ops past free tiers.",
      providers: ["cloudflare-r2"],
    });
  }

  if (backend === "render-free" && (db === "supabase-free" || db === "neon-free")) {
    rules.push({
      id: "render-db-cold-start",
      pairLabel: "Render Free + Postgres",
      rule: "Keep DB connection pools small and handle initial cold-start timeouts gracefully (Render spins down after 15m idle; Neon autosuspends after 5m).",
      providers: ["render-free", db],
    });
  }

  if (jobs === "inngest-free") {
    rules.push({
      id: "inngest-batch-steps",
      pairLabel: "Inngest Step Budget",
      rule: "Batch fine-grained loops into coarse workflow steps—every step counts as 1 execution toward the 50k/mo ceiling before the $99/mo Pro jump.",
      providers: ["inngest-free"],
    });
  }

  if (db === "mongodb-atlas-m0") {
    rules.push({
      id: "atlas-m0-indexed-limits",
      pairLabel: "MongoDB Atlas M0 Queries",
      rule: "Enforce explicit `.limit()` bounds and compound indexes on every `.find()` query so bursts do not hit 100 ops/sec or 10 GB rolling 7-day egress.",
      providers: ["mongodb-atlas-m0"],
    });
  }

  if (spec.capabilities.payments && compute) {
    rules.push({
      id: "payments-webhook-idempotency",
      pairLabel: "Payments + Compute",
      rule: "Verify payment webhooks server-side with idempotency keys and never run long fulfillment loops synchronously inside edge request handlers.",
      providers: [compute],
    });
  }

  if (assumptions?.asyncQueueOffload && jobs) {
    rules.push({
      id: "workers-queue-offload",
      pairLabel: "Compute → Async Queue Offload",
      rule: "Enqueue slow mutations and webhook follow-ups immediately so synchronous request handlers finish under the ~2 ms edge CPU budget.",
      providers: compute ? [compute, jobs] : [jobs],
    });
  }

  if (assumptions?.llmFailoverEnabled && ai) {
    const fallbackAi: ProviderId = ai === "gemini-free" ? "groq-free" : "gemini-free";
    rules.push({
      id: "llm-rpm-failover",
      pairLabel: "AI Primary + RPM Failover",
      rule: "Catch primary HTTP 429 rate-limit responses cleanly and fail over requests to the secondary free LLM provider with identical streaming schema.",
      providers: [ai, fallbackAi],
    });
  }

  if (rules.length === 0) {
    rules.push({
      id: "baseline-pagination-guard",
      pairLabel: "Baseline Query Hygiene",
      rule: "Paginate every list query, set explicit cache headers on public reads, and keep credentials server-side.",
      providers: [],
    });
  }

  return rules;
}
