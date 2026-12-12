import { z } from "zod";
import { blueprintStorageConfigured, listCuratedBlueprints, saveManualBlueprint } from "@/lib/db/blueprints";
import { PROVIDERS, supportsLayer } from "@/lib/registry/providers";
import type { Layer, ProviderId } from "@/lib/registry/types";
import type { StackSelection, WorkloadSpec } from "@/lib/workload";
import { MAX_MAU, MIN_MAU } from "@/lib/workspace/intake";

const MAX_BODY_BYTES = 16_384;
const LAYER_KEYS = [
  "frontend_compute", "backend_server", "database", "file_storage", "auth", "cache", "background_jobs", "ai_llm",
] as const;

const finiteNonNeg = z.number().finite().min(0).max(1_000_000);
const positiveMetric = z.number().finite().positive().max(1_000_000);

const manualSpecSchema: z.ZodType<WorkloadSpec> = z.strictObject({
  projectName: z.string().trim().min(1).max(70),
  slugSuggestion: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  budgetMode: z.enum(["zero", "under_25", "scale"]),
  useMode: z.enum(["personal", "commercial"]),
  noCreditCard: z.boolean(),
  stackPreference: z.enum(["auto", "nextjs", "python_fastapi", "mern"]),
  capabilities: z.strictObject({
    auth: z.boolean(),
    payments: z.boolean(),
    realtime: z.boolean(),
    fileUploads: z.boolean(),
    backgroundJobs: z.boolean(),
    aiLlm: z.boolean(),
  }),
  workload: z.strictObject({
    initialMau: z.number().int().min(MIN_MAU).max(MAX_MAU),
    sessionsPerUserPerMonth: positiveMetric,
    apiRequestsPerSession: positiveMetric,
    readsPerSession: finiteNonNeg,
    writesPerSession: finiteNonNeg,
    avgDbRowKb: finiteNonNeg,
    avgMediaUploadMbPerUser: finiteNonNeg,
    avgMediaViewsPerUpload: finiteNonNeg,
    avgComputeMsPerRequest: finiteNonNeg,
    aiCallsPerUserPerMonth: finiteNonNeg,
    bgJobStepsPerTrigger: finiteNonNeg,
    isDemoOrPortfolio: z.boolean(),
  }),
  killShotCritique: z.strictObject({
    hardestBottleneckTitle: z.string().max(120),
    hardestBottleneckExplanation: z.string().max(400),
    hiddenTrapWarning: z.string().max(320),
  }),
});

const saveBlueprintPayload = z.strictObject({
  spec: manualSpecSchema,
  selection: z.record(z.enum(LAYER_KEYS), z.string()),
});

function validateSelection(raw: Record<string, string>): StackSelection | null {
  const selection: Partial<Record<Layer, ProviderId>> = {};
  for (const [layer, providerId] of Object.entries(raw)) {
    const provider = PROVIDERS[providerId as ProviderId];
    if (!provider || !supportsLayer(provider, layer as Layer)) return null;
    selection[layer as Layer] = provider.id;
  }
  return Object.keys(selection).length > 0 ? selection : null;
}

export async function GET() {
  try {
    const blueprints = await listCuratedBlueprints(24);
    return Response.json(
      { blueprints },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch {
    return Response.json({ blueprints: [] }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!blueprintStorageConfigured()) {
    return Response.json({ message: "Blueprint storage is unavailable in offline mode." }, { status: 503 });
  }
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return Response.json({ message: "Blueprint payload is too large." }, { status: 400 });
    }
    body = JSON.parse(text);
  } catch {
    return Response.json({ message: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = saveBlueprintPayload.safeParse(body);
  if (!parsed.success) {
    return Response.json({ message: "Invalid blueprint specification." }, { status: 400 });
  }
  const selection = validateSelection(parsed.data.selection);
  if (!selection) {
    return Response.json({ message: "Invalid provider selection." }, { status: 400 });
  }

  try {
    const slug = await saveManualBlueprint(parsed.data.spec, selection);
    return Response.json({ slug }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ message: "Could not save blueprint." }, { status: 503 });
  }
}
