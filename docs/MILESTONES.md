# 0break v1 — Phased Build Milestones

Always start a new Codex thread before each milestone and run `/plan` (or ask for a plan first) before accepting edits.

---

## Milestone 1: Deterministic Truth & Break-Point Math (Zero UI, Zero AI)
**Goal:** Build and fully unit-test the core engineering engine in pure TypeScript.

**Scope:**
- `src/lib/registry/` — Typed schema + all 14 provider entries from `docs/SPEC.md`.
- `src/lib/solver/` — Constraint Solver (Commercial filter, No-Card filter, capability-to-layer resolver, cheapest swap recommender).
- `src/lib/simulator/` — 4-mode simulation engine (Steady, Viral Spike, 12-Month Storage Creep, Egress Amplification) returning per-node ratios, `ok | warning | broken` status, exact `breakingMau`, and monthly cost estimate.
- `src/lib/presets/` — All 4 flagship presets defined as typed `WorkloadSpec` + default node configurations.
- `tests/` — Vitest suites proving all 4 presets trigger their intended failure modes and improve after swapping.

**Acceptance Criteria:**
- `npx tsc --noEmit && npx vitest run` exits 0.
- Zero LLM imports, zero React imports, zero network calls.

**Codex Prompt:**
> Read `AGENTS.md`, `docs/SPEC.md`, and `docs/ARCHITECTURE.md`. First propose a file-by-file plan for Milestone 1 only (pure TypeScript registry, Constraint Solver, 4-mode Simulator, 4 flagship presets, and Vitest unit tests). Do not build UI, API routes, or database code yet.

---

## Milestone 2: Interactive Canvas, Traffic Slider & Manual Mode (Zero AI)
**Goal:** Make `0break` visually usable end-to-end using presets and Manual Mode before touching any LLM key.

**Scope:**
- Install `@xyflow/react` and `lucide-react` (ask approval first).
- Build minimalist landing page (`src/app/page.tsx`) with intake controls, 4 clickable preset pills, and "Skip AI — Build Manually" link.
- Build `/b/[slug]` and `/manual` interactive workspace:
  - React Flow canvas with custom status nodes (green/amber/red badges, utilization bar, breaking MAU label, Hard-Stop vs. Surprise-Bill badge).
  - Top mode switcher (`Steady` | `Viral Spike` | `12-Mo Creep` | `Egress`) + smooth MAU slider (`100` to `100,000`).
  - "Impossible at $0" warning banner when any node breaks at `<= 100` MAU.
  - Right-hand Click-to-Swap drawer showing verified alternatives in that layer with live break-point delta.
  - Kill-Shot Critique & Inactivity Trap panel.

**Acceptance Criteria:**
- Clicking any of the 4 preset pills opens the live canvas in 0ms.
- Dragging the slider updates node colors and breaking MAU smoothly with zero network requests.
- Swapping Supabase Storage -> Cloudflare R2 on Preset 1 visibly increases breaking MAU.
- `npm run lint && npx tsc --noEmit && npx vitest run` passes.

**Codex Prompt:**
> Read `AGENTS.md` and `docs/MILESTONES.md`. Plan and implement Milestone 2: minimalist homepage with 4 preset pills, Manual Mode, React Flow canvas, 4-mode traffic slider, click-to-swap drawer, and Kill-Shot Critique panel wired directly to Milestone 1's TypeScript engine. Keep zero AI or DB calls in this milestone.

---

## Milestone 3: Thin LLM Translator, Rate Limiting & MongoDB Persistence
**Goal:** Add the optional plain-English pitch translator, Upstash rate limiter, BYOK fallback, and shareable MongoDB URLs.

**Scope:**
- `src/lib/llm/` — Zod schema for `WorkloadSpec`, narrow system prompt (explicitly banning pricing/limit output), and Gemini Free -> Groq Free waterfall via `fetch` + optional `X-User-LLM-Key` BYOK header.
- `src/lib/db/` — Cached MongoDB Atlas M0 client + `blueprints` collection helpers (30-day TTL on unlisted docs).
- `src/app/api/generate/route.ts` — Upstash Redis rate limit (`3/day` per IP), LLM translation, deterministic solver run, save to MongoDB, return `{ slug }`.
- `src/app/api/blueprints/[slug]/submit/route.ts` — Marks blueprint `galleryStatus: "pending"`.
- Frontend wiring: submit intake form -> redirect to `/b/[slug]`; show 2-option Manual Mode / BYOK modal on HTTP `429`.

**Acceptance Criteria:**
- Unplugging `GEMINI_API_KEY` and `GROQ_API_KEY` cleanly triggers the Manual Mode + BYOK modal without crashing presets or Manual Mode.
- Invalid LLM JSON is rejected by Zod and retried/fallback-handled safely.
- `npm run lint && npx tsc --noEmit && npx vitest run` passes.

**Codex Prompt:**
> Read `AGENTS.md`, `docs/SPEC.md`, and `docs/ARCHITECTURE.md`. Plan and implement Milestone 3: Zod-validated Gemini + Groq fallback translator, BYOK header support, Upstash Redis 3/day rate limit, MongoDB Atlas M0 blueprint persistence with 30-day TTL, and the rate-limit Manual/BYOK modal.

---

## Milestone 4: Client-Side Starter Pack ZIP Compiler & Cloudflare Ready Check
**Goal:** Compile the user's exact swapped canvas into a downloadable repo starter pack and verify Cloudflare Workers build compatibility.

**Scope:**
- `src/lib/compiler/` — Deterministic templates + `JSZip` generator producing `ARCHITECTURE.md`, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/0break-stack.mdc`, DB starter schema, `.env.example`, and `README.md`.
- `tests/compiler.test.ts` — Unit tests verifying generated files dynamically reflect swapped providers (e.g., Neon vs. MongoDB Atlas schemas).
- Add "Export Starter Pack (.zip)" button and file preview modal on `/b/[slug]`.
- Add `@opennextjs/cloudflare` build configuration (`open-next.config.ts` and `wrangler.jsonc`).

**Acceptance Criteria:**
- Exporting a swapped stack downloads a valid `.zip` entirely client-side (zero network requests).
- All unit tests, type checks, lint, and production build pass.

**Codex Prompt:**
> Read `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/MILESTONES.md`. Plan and implement Milestone 4: deterministic client-side JSZip Starter Pack compiler (reflecting live node swaps), file preview modal, Vitest compiler tests, and Cloudflare Workers (`@opennextjs/cloudflare`) deployment config.
