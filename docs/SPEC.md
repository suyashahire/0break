# 0break v1 — Product & Engine Specification

## 1. Core Value Proposition
0break answers one question before a developer writes code: **"At what exact user count—or hidden Terms of Service trap—does my $0 stack break?"**

## 2. Entry Paths & Intake Parameters
Users choose one of three entry paths on the minimalist homepage:
1. **4 Pre-Cached Presets (0ms, zero LLM calls):** Load an interactive blueprint immediately.
2. **Pitch + Constraints (1 narrow LLM call):** Translate plain English into a `WorkloadSpec` + "Kill-Shot" Critique.
3. **Skip AI — Build Manually (0ms, zero LLM calls):** Open the interactive canvas directly and edit nodes/workload sliders by hand.

### Intake Controls
- **Project Pitch:** Plain-English string (max 400 chars).
- **Budget Mode:** `"zero"` ($0 strictly free) | `"under_25"` (under $25/mo) | `"scale"` (scale-ready).
- **Use Mode:** `"personal"` | `"commercial"` (filters out non-commercial tiers like Vercel Hobby).
- **No Credit Card Available:** `boolean` (flags/filters card-gated free tiers like Cloudflare R2).
- **Stack Preference:** `"auto"` | `"nextjs"` | `"python_fastapi"` | `"mern"`.
- **Workload Profile:**
  - Initial MAU (default `1000`, slider range `100` to `100000`).
  - Access pattern: `"read_heavy"` | `"balanced"` | `"write_heavy"`.
  - Payload profile: `"text_only"` | `"images"` | `"heavy_media"`.
- **Capabilities (toggle chips):** `auth`, `payments`, `realtime`, `file_uploads`, `background_jobs`, `ai_llm`.

---

## 3. Strict `WorkloadSpec` Contract (TypeScript / Zod)
When AI translation runs, the LLM ONLY outputs this normalized workload object plus the qualitative critique—never prices, limits, or break points.

```ts
export interface WorkloadSpec {
  projectName: string;
  slugSuggestion: string;
  budgetMode: "zero" | "under_25" | "scale";
  useMode: "personal" | "commercial";
  noCreditCard: boolean;
  stackPreference: "auto" | "nextjs" | "python_fastapi" | "mern";
  capabilities: {
    auth: boolean;
    payments: boolean;
    realtime: boolean;
    fileUploads: boolean;
    backgroundJobs: boolean;
    aiLlm: boolean;
  };
  workload: {
    initialMau: number;             // 100..100000
    sessionsPerUserPerMonth: number;
    apiRequestsPerSession: number;
    readsPerSession: number;
    writesPerSession: number;
    avgDbRowKb: number;             // avg storage added per user per month
    avgMediaUploadMbPerUser: number;// 0 for text-only apps
    avgMediaViewsPerUpload: number; // drives egress amplification
    avgComputeMsPerRequest: number; // exposes 10ms Worker CPU limits
    aiCallsPerUserPerMonth: number; // 0 if aiLlm is false
    bgJobStepsPerTrigger: number;   // exposes per-step billing (e.g. Inngest)
    isDemoOrPortfolio: boolean;     // activates inactivity/cold-start warnings
  };
  killShotCritique: {
    hardestBottleneckTitle: string;
    hardestBottleneckExplanation: string;
    hiddenTrapWarning: string;
  };
}
```

---

## 4. Verified v1 Provider Registry (13 Managed + 1 Self-Hosted)
Every node in `src/lib/registry/` MUST carry: `id`, `name`, `layer`, `requiresCard`, `allowsCommercial`, `overageBehavior` (`"hard_stop" | "pauses" | "surprise_bill"`), `inactivityTrap`, `limits`, `monthlyUpgradeStartUsd`, `escapeHatchScore` (`"high" | "medium" | "low"`), `verifiedDate`, and `sourceUrl`.

| ID | Name | Layer | Free Limits | Card | Commercial | Overage | Hidden Trap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `vercel-hobby` | Vercel Hobby | `frontend_compute` | 100 GB transfer, 10 GB origin transfer, 1M invocations/mo, 4 active CPU-hrs/mo | No | **No** | `hard_stop` | Non-commercial ToS ban; origin transfer & CPU break before 100 GB |
| `cloudflare-workers` | Cloudflare Pages & Workers | `frontend_compute` | 500 builds/mo, 100k Worker req/day (~3M/mo), 10 ms CPU/req, 128 MB RAM | No | Yes | `hard_stop` | 10 ms CPU cap breaks heavy compute; throws Error 1027 after 100k req/day |
| `render-free` | Render Free | `backend_server` | 750 web instance hrs/mo, 5 GB outbound bandwidth/mo | No | Yes | `pauses` | Spins down after 15 min idle (~60s cold start); free Postgres deleted after 30 days |
| `mongodb-atlas-m0` | MongoDB Atlas M0 | `database` | 512 MB storage, 500 connections, 100 ops/sec, 10 GB out per 7 days | No | Yes | `hard_stop` | Pauses after 30 idle days; 100 ops/sec bottlenecks viral write spikes |
| `supabase-free` | Supabase Free | `database` | 500 MB DB, 50k MAU auth, 1 GB storage, 5 GB egress/mo | No | Yes | `pauses` | Pauses after **7 days of inactivity**; 5 GB egress breaks fast with user media |
| `neon-free` | Neon Free | `database` | 1 GB storage/project, 100 CU-hours/mo | No | Yes | `hard_stop` | 5-min autosuspend cold start; stalls instead of billing at cap |
| `cloudflare-r2` | Cloudflare R2 | `file_storage` | 10 GB storage, 1M writes/mo, 10M reads/mo, **$0 egress** | **Yes** | Yes | `surprise_bill` | Requires card on file; bills pay-as-you-go silently past free allowance |
| `upstash-blob` | Upstash Blob | `file_storage` | 1 GB storage, 10k reads/mo, 2k writes/mo, 10 GB egress/mo | No | Yes | `hard_stop` | Tight read/write caps, but zero card and zero surprise bills |
| `clerk-hobby` | Clerk Hobby | `auth` | 50,000 Monthly Retained Users (MRU), 100 orgs | No | Yes | `hard_stop` | Clerk branding stays on Hobby; 1-month grace period at cap |
| `better-auth` | Better Auth (Self-Hosted) | `auth` | Unlimited users (uses app DB) | No | Yes | `hard_stop` | Shifts auth rows & read/write ops onto your primary database |
| `upstash-redis` | Upstash Redis | `cache` | 250 MB data, 500,000 commands/mo | No | Yes | `hard_stop` | Chatty polling or per-request rate checks burn 500k commands fast |
| `inngest-free` | Inngest Free | `background_jobs` | 50k executions/mo, 500k events/mo, 5 concurrent steps | No | Yes | `pauses` | Every workflow step counts as 1 execution; next tier jumps to $99/mo |
| `upstash-qstash` | Upstash QStash | `background_jobs` | Free prototype quota (~500 msgs/day), then $1 per 100k msgs | No | Yes | `hard_stop` | Lower daily prototype ceiling than Inngest, cheaper paid step-up |
| `gemini-free` | Gemini API Free | `ai_llm` | 5–15 RPM, quota-based RPD at $0 | No | Yes* | `hard_stop` | Strict RPM throttles concurrent traffic spikes; free-tier prompts may be used to improve Google products |
| `groq-free` | Groq API Free | `ai_llm` | 30 RPM, 1,000 RPD, 200k TPD | No | Yes | `hard_stop` | Daily token ceiling exhausts fast on long prompts |

---

## 5. Deterministic 4-Mode Failure Simulator (`src/lib/simulator/`)
Given `(selectedNodes, workloadSpec, simulatedMau, activeMode)`:
- Status thresholds per metric ratio (`usage / limit`):
  - **Green (`ok`):** `< 70%` of limit and no policy violation.
  - **Amber (`warning`):** `70%` to `99.9%` of limit, OR inactivity/cold-start warning when `isDemoOrPortfolio === true`.
  - **Red (`broken`):** `>= 100%` of limit, OR `useMode === "commercial"` on a non-commercial node, OR `noCreditCard === true` on a card-required node.
- **Exact Breaking MAU:** Compute `breakingMau` analytically (or via binary search over `1..1_000_000`) for every node and identify the global **First Node to Break**.

### The 4 Simulation Modes
1. **Steady Monthly Usage:** Standard monthly requests, DB storage (Month 1), egress, auth MRU, Redis commands, job executions, and LLM RPD.
2. **Viral Spike (Thundering Herd):** Simulates `5%` of MAU arriving within a single 5-minute window (minimum `150` concurrent visitors). Evaluates peak `ops/sec`, peak DB connections, single-request CPU ms (`10ms` Workers cap), and LLM `RPM`.
3. **12-Month Storage Creep:** Projects cumulative DB storage (`avgDbRowKb * MAU * 12 * 1.35` index overhead) and cumulative media storage (`avgMediaUploadMbPerUser * MAU * 12`) to expose Month 4–12 storage cliffs.
4. **Egress Amplification:** Models `monthlyUploads * avgMediaUploadMb * avgMediaViewsPerUpload` to expose bandwidth/egress cliffs (e.g., Supabase 5 GB egress vs. R2 $0 egress).

---

## 6. The 4 Flagship Pre-Cached Presets (`src/lib/presets/`)
Each preset MUST load in 0ms and trigger a distinct real-world cliff when dragging the traffic slider:
1. **`image-marketplace`** (*Hyperlocal Vintage & Craft Marketplace*): Starts on Supabase Storage; breaks fast on **5 GB egress** → 1-click swap to Cloudflare R2 (or Upstash Blob if No-Card is toggled) jumps runway 10x.
2. **`b2b-micro-saas`** (*Invoice & Client Portal SaaS*, `useMode: "commercial"`): Starts with Vercel Hobby flagged **red at 0 users** for commercial ToS violation → 1-click swap to Cloudflare Pages/Workers turns canvas green.
3. **`ai-chat-wrapper`** (*PDF Study Copilot*, `capabilities.aiLlm: true`): Green at 100 MAU; breaks under Viral Spike on **Workers 10 ms CPU / Gemini RPM** → swap LLM to Groq fallback + offload heavy parsing.
4. **`hackathon-demo`** (*Campus Ride-Share Portfolio App*, `isDemoOrPortfolio: true`): Flags **Demo Day inactivity traps** (Render 15-min cold start + 30-day Postgres expiry, Supabase 7-day pause) → 1-click swap to Neon Free + Cloudflare Workers.

---

## 7. Edge-Case UX Rules
- **Impossible `$0` pitches:** Never silently upgrade the user's budget. Render the `$0` stack with failing nodes **already red at 100 MAU**, show a top banner (*"Not viable at $0 — Minimum viable budget: ~$X/mo"*), and highlight the single cheapest node swap.
- **Rate-Limit / `429` Exhaustion:** When a user hits 3/day or both Gemini and Groq return `429`, show a clean 2-option modal: (1) **Continue in Manual Mode ($0, Zero AI)** or (2) **Use Your Own Key (BYOK)** saved strictly in browser `localStorage` and forwarded only via `X-User-LLM-Key` header (never logged or stored server-side).
