# 0break v1 — Technical Architecture

## 1. Runtime & Zero-Cost Deployment Topology
- **Frontend & API Routes:** Next.js App Router deployed to **Cloudflare Workers** via `@opennextjs/cloudflare` (Node.js runtime). Commercial-safe at $0 (100k req/day, 10 ms CPU/req; network I/O wait does not count against CPU time).
- **Persistence:** **MongoDB Atlas M0** (512 MB free forever). The official `mongodb` Node driver reuses connections on a Node server and connects per request on Cloudflare Workers. The Worker needs Node.js compatibility for the driver and runtime environment variables.
- **Rate Limiting:** **Upstash Redis** REST API (HTTP-based, zero persistent TCP sockets). An atomic reservation limits hosted LLM generation to three attempts per IP in a rolling 24-hour window.
- **Optional LLM Translator:** Native `fetch` against OpenAI-compatible / REST endpoints for **Gemini API Free** (primary) -> **Groq Free** (automatic fallback on HTTP `429`/`5xx`). Zero heavy SDK bloat.

## 2. Target Repository Structure
```text
0break/
├── AGENTS.md
├── .codex/
│   └── config.toml
├── .agents/
│   └── skills/
│       └── 0break-engine/
│           └── SKILL.md
├── docs/
│   ├── SPEC.md
│   ├── ARCHITECTURE.md
│   └── MILESTONES.md
├── src/
│   ├── app/
│   │   ├── page.tsx                  # Minimalist intake + 4 preset pills + curated gallery
│   │   ├── b/[slug]/page.tsx         # Interactive blueprint & simulator page
│   │   ├── manual/page.tsx           # Zero-AI Manual Mode entry
│   │   └── api/
│   │       ├── generate/route.ts     # Rate-limited LLM translator -> WorkloadSpec -> MongoDB
│   │       ├── blueprints/route.ts   # Save manual blueprints / fetch curated gallery
│   │       └── blueprints/[slug]/submit/route.ts # Set galleryStatus = "pending"
│   ├── components/
│   │   ├── intake/                   # Pitch box, constraint chips, preset pills, BYOK modal
│   │   ├── canvas/                   # React Flow graph, custom status nodes, traffic slider
│   │   ├── drawer/                   # Click-to-swap node drawer & escape-hatch scores
│   │   └── export/                   # Starter Pack preview & 1-click ZIP download button
│   └── lib/
│       ├── registry/                 # Verified 14-entry provider catalog + types
│       ├── solver/                   # Constraint Solver + cheapest-swap recommender
│       ├── simulator/                # 4-mode break-point math engine
│       ├── presets/                  # 4 flagship pre-cached blueprints
│       ├── compiler/                 # Client-side JSZip starter-pack generator
│       ├── db/                       # MongoDB connection helper + Blueprint collection types
│       └── llm/                      # Zod WorkloadSpec schema + Gemini/Groq waterfall client
└── tests/
    ├── solver.test.ts
    ├── simulator.test.ts
    ├── presets.test.ts
    └── compiler.test.ts
```

## 3. MongoDB Atlas M0 Schema (`blueprints` collection)
```ts
export interface BlueprintDocument {
  slug: string;                       // unique index, e.g. "home-tutor-k9x2"
  title: string;
  pitch: string;
  spec: WorkloadSpec;                 // Zod-validated normalized workload
  selectedNodeIds: string[];          // Initial or user-swapped provider IDs
  selection: StackSelection;        // Provider assigned to each architecture layer
  isPreset: boolean;
  galleryStatus: "unlisted" | "pending" | "approved";
  createdAt: Date;
  expiresAt: Date | null;             // MongoDB TTL index (expireAfterSeconds: 0)
                                      // Set to +30 days for unlisted docs; null for approved/presets
}
```
- **Indexes required:**
  1. `{ slug: 1 }` (unique)
  2. `{ galleryStatus: 1, createdAt: -1 }` (fast homepage gallery reads)
  3. `{ expiresAt: 1 }` with `{ expireAfterSeconds: 0 }` (automatic 30-day cleanup of unlisted tests)

## 4. Client-Side Starter Pack Compiler (`src/lib/compiler/`)
Runs 100% in the browser using `jszip` against the user's **current swapped stack** (zero LLM calls). Generates a downloadable `<slug>-0break-starter.zip` containing:
1. `ARCHITECTURE.md` — Selected providers, exact break-point summary from the simulator, Kill-Shot Critique, and migration path.
2. `AGENTS.md` — Cross-tool AI coding guardrails reflecting the exact chosen stack and free-tier constraints.
3. `CLAUDE.md` — Concise pointer/mirror referencing `AGENTS.md` so Claude Code stays in sync.
4. `.cursor/rules/0break-stack.mdc` — Modern Cursor rule file locking in the chosen DB, auth, storage, and hosting layers.
5. `schema.sql` or `models/schema.ts` — Starter database schema tailored to Postgres (Supabase/Neon) or MongoDB (Atlas).
6. `.env.example` — Exact required environment variables for every selected node in the canvas.
7. `README.md` — Setup steps, free-tier warnings, and folder structure tree.
