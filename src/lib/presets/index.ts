import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";

export const PRESET_IDS = ["image-marketplace", "b2b-micro-saas", "ai-chat-wrapper", "hackathon-demo"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export interface Preset {
  spec: WorkloadSpec;
  selection: StackSelection;
  assumptions?: Partial<SimulationAssumptions>;
}

const capabilities: WorkloadSpec["capabilities"] = {
  auth: false,
  payments: false,
  realtime: false,
  fileUploads: false,
  backgroundJobs: false,
  aiLlm: false,
};

const workload: WorkloadSpec["workload"] = {
  initialMau: 100,
  sessionsPerUserPerMonth: 4,
  apiRequestsPerSession: 3,
  readsPerSession: 3,
  writesPerSession: 1,
  avgDbRowKb: 2,
  avgMediaUploadMbPerUser: 0,
  avgMediaViewsPerUpload: 0,
  avgComputeMsPerRequest: 3,
  aiCallsPerUserPerMonth: 0,
  bgJobStepsPerTrigger: 0,
  isDemoOrPortfolio: false,
};

export const PRESETS: Readonly<Record<PresetId, Preset>> = {
  "image-marketplace": {
    spec: {
      projectName: "Hyperlocal Vintage & Craft Marketplace",
      slugSuggestion: "image-marketplace",
      budgetMode: "zero",
      useMode: "commercial",
      noCreditCard: false,
      stackPreference: "nextjs",
      capabilities: { ...capabilities, auth: true, payments: true, fileUploads: true },
      workload: { ...workload, avgMediaUploadMbPerUser: 1, avgMediaViewsPerUpload: 10 },
      killShotCritique: {
        hardestBottleneckTitle: "Image delivery exhausts shared egress",
        hardestBottleneckExplanation: "Each uploaded image can be downloaded many times. Supabase puts file and database egress against the same quota.",
        hiddenTrapWarning: "R2 requires a card and can bill for storage and operations. Compare Blob's operation limits if a card is unavailable.",
      },
    },
    selection: {
      frontend_compute: "cloudflare-workers",
      database: "supabase-free",
      file_storage: "supabase-free",
      auth: "supabase-free",
    },
  },
  "b2b-micro-saas": {
    spec: {
      projectName: "Invoice & Client Portal SaaS",
      slugSuggestion: "b2b-micro-saas",
      budgetMode: "zero",
      useMode: "commercial",
      noCreditCard: true,
      stackPreference: "nextjs",
      capabilities: { ...capabilities, auth: true },
      workload: { ...workload, initialMau: 1_000 },
      killShotCritique: {
        hardestBottleneckTitle: "Commercial use breaks Vercel Hobby at zero users",
        hardestBottleneckExplanation: "The starting deployment violates the commercial-use restriction before traffic arrives.",
        hiddenTrapWarning: "Cloudflare Workers permits commercial use and has a per-request CPU cap.",
      },
    },
    selection: {
      frontend_compute: "vercel-hobby",
      database: "neon-free",
      auth: "better-auth",
    },
  },
  "ai-chat-wrapper": {
    spec: {
      projectName: "PDF Study Copilot",
      slugSuggestion: "ai-chat-wrapper",
      budgetMode: "zero",
      useMode: "personal",
      noCreditCard: true,
      stackPreference: "nextjs",
      capabilities: { ...capabilities, aiLlm: true },
      workload: { ...workload, sessionsPerUserPerMonth: 5, aiCallsPerUserPerMonth: 1 },
      killShotCritique: {
        hardestBottleneckTitle: "PDF parsing and model rate limits collide in a spike",
        hardestBottleneckExplanation: "A burst queues parsing work on Workers and sends simultaneous requests to Gemini.",
        hiddenTrapWarning: "Switching to Groq raises the modeled RPM limit. Offload heavy parsing to clear the separate Workers CPU limit.",
      },
    },
    selection: {
      frontend_compute: "cloudflare-workers",
      database: "neon-free",
      ai_llm: "gemini-free",
    },
    assumptions: { viralComputeMsPerRequest: 12 },
  },
  "hackathon-demo": {
    spec: {
      projectName: "Campus Ride-Share Portfolio App",
      slugSuggestion: "hackathon-demo",
      budgetMode: "zero",
      useMode: "personal",
      noCreditCard: true,
      stackPreference: "auto",
      capabilities: { ...capabilities },
      workload: { ...workload, isDemoOrPortfolio: true },
      killShotCritique: {
        hardestBottleneckTitle: "Your demo can be idle long enough to pause",
        hardestBottleneckExplanation: "Render can cold-start after 15 minutes idle, and Supabase can pause after seven idle days.",
        hiddenTrapWarning: "If you also use Render's separate free Postgres service, the spec documents a 30-day expiry.",
      },
    },
    selection: {
      frontend_compute: "cloudflare-workers",
      backend_server: "render-free",
      database: "supabase-free",
    },
  },
};
