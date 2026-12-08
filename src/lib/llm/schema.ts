import { z } from "zod";
import type { WorkloadSpec } from "../workload";
import { CAPABILITIES, MAX_MAU, MIN_MAU, buildManualSpec } from "../workspace/intake";

const flag = z.literal("on").optional();

export const generationInput = z.strictObject({
  input: z.strictObject({
    pitch: z.string().trim().min(1).max(400),
    budget: z.enum(["zero", "under_25", "scale"]).optional(),
    use: z.enum(["personal", "commercial"]).optional(),
    stack: z.enum(["auto", "nextjs", "python_fastapi", "mern"]).optional(),
    access: z.enum(["balanced", "read_heavy", "write_heavy"]).optional(),
    payload: z.enum(["text_only", "images", "heavy_media"]).optional(),
    mau: z.string().regex(/^\d{1,6}$/).refine((value) => Number(value) >= MIN_MAU && Number(value) <= MAX_MAU).optional(),
    auth: flag,
    payments: flag,
    realtime: flag,
    fileUploads: flag,
    backgroundJobs: flag,
    aiLlm: flag,
    noCard: flag,
  }),
  provider: z.enum(["gemini", "groq"]).optional(),
});

export type GenerationInput = z.infer<typeof generationInput>["input"];

const estimate = z.number().min(0).max(1_000_000);
const activity = z.number().positive().max(1_000_000);
const capabilities = z.strictObject({
  auth: z.boolean(), payments: z.boolean(), realtime: z.boolean(), fileUploads: z.boolean(),
  backgroundJobs: z.boolean(), aiLlm: z.boolean(),
});
const estimatedWorkload = z.strictObject({
  sessionsPerUserPerMonth: activity,
  apiRequestsPerSession: activity,
  readsPerSession: estimate,
  writesPerSession: estimate,
  avgDbRowKb: estimate,
  avgMediaUploadMbPerUser: estimate,
  avgMediaViewsPerUpload: estimate,
  avgComputeMsPerRequest: estimate,
  aiCallsPerUserPerMonth: estimate,
  bgJobStepsPerTrigger: estimate,
  isDemoOrPortfolio: z.boolean(),
});
const qualitative = z.string().trim().regex(/^[^\d$€£₹%]*$/u);
const critique = z.strictObject({
  hardestBottleneckTitle: qualitative.min(1).max(100),
  hardestBottleneckExplanation: qualitative.min(1).max(350),
  hiddenTrapWarning: qualitative.max(280),
});

export const translationSchema = z.strictObject({
  projectName: z.string().trim().min(1).max(70),
  capabilities,
  workload: estimatedWorkload,
  killShotCritique: critique,
});

const workloadSpecSchema: z.ZodType<WorkloadSpec> = translationSchema.extend({
  slugSuggestion: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  budgetMode: z.enum(["zero", "under_25", "scale"]),
  useMode: z.enum(["personal", "commercial"]),
  noCreditCard: z.boolean(),
  stackPreference: z.enum(["auto", "nextjs", "python_fastapi", "mern"]),
  workload: estimatedWorkload.extend({ initialMau: z.number().int().min(MIN_MAU).max(MAX_MAU) }),
});

export function normalizeTranslation(input: GenerationInput, translation: z.infer<typeof translationSchema>): WorkloadSpec {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) params.set(key, value);
  }
  const manual = buildManualSpec(params);
  const selected = { ...translation.capabilities };
  for (const [key] of CAPABILITIES) selected[key] ||= manual.capabilities[key];
  const workload = { ...translation.workload, initialMau: manual.workload.initialMau };
  if (!selected.fileUploads) {
    workload.avgMediaUploadMbPerUser = 0;
    workload.avgMediaViewsPerUpload = 0;
  } else if (workload.avgMediaUploadMbPerUser === 0 && manual.workload.avgMediaUploadMbPerUser > 0) {
    workload.avgMediaUploadMbPerUser = manual.workload.avgMediaUploadMbPerUser;
    workload.avgMediaViewsPerUpload ||= manual.workload.avgMediaViewsPerUpload;
  }
  workload.aiCallsPerUserPerMonth = selected.aiLlm ? workload.aiCallsPerUserPerMonth || manual.workload.aiCallsPerUserPerMonth || 1 : 0;
  workload.bgJobStepsPerTrigger = selected.backgroundJobs ? workload.bgJobStepsPerTrigger || manual.workload.bgJobStepsPerTrigger || 2 : 0;

  return workloadSpecSchema.parse({
    ...manual,
    ...translation,
    slugSuggestion: translation.projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "blueprint",
    capabilities: selected,
    workload,
  });
}
