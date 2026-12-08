# AGENTS.md — 0break

0break is a pre-flight system architecture and free-tier break-point simulator for solo builders and indie developers. It converts project constraints into an interactive architecture canvas, simulates exact breaking user counts deterministically in TypeScript, allows live node swaps, and exports an agent-ready starter pack ZIP.

## Tech Stack & Commands
- Framework: Next.js App Router (TypeScript strict), Tailwind CSS, React Flow (`@xyflow/react`), Zod, JSZip, Vitest.
- Deployment target: Cloudflare Workers via `@opennextjs/cloudflare` (Node.js runtime).
- Install: `npm install`
- Dev server: `npm run dev`
- Type check: `npx tsc --noEmit`
- Unit tests: `npx vitest run`
- Lint: `npm run lint`

## Folder Layout
- `src/lib/registry/` — Verified free-tier provider limits, card rules, and ToS constraints (pure TypeScript).
- `src/lib/solver/` — Deterministic Constraint Solver that selects valid stacks and flags violations.
- `src/lib/simulator/` — Client-side 4-mode break-point math (steady, viral spike, 12-month creep, egress).
- `src/lib/presets/` — 4 pre-cached flagship blueprints (0ms load, zero LLM calls).
- `src/lib/compiler/` — Client-side JSZip starter-pack compiler (`ARCHITECTURE.md`, schemas, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules`).
- `src/components/canvas/` — React Flow interactive graph, traffic slider, and click-to-swap drawer.
- `src/app/api/` — Thin backend routes only (rate-limited pitch translation + MongoDB blueprint persistence).

## Reference Docs (Read Before Implementing)
- Product spec, provider limits, and presets: `docs/SPEC.md`
- System architecture and DB schema: `docs/ARCHITECTURE.md`
- Step-by-step build phases: `docs/MILESTONES.md`

## Non-Negotiable Rules
1. **Anti-Wrapper Rule:** The app MUST pass the "Unplug Test." If all LLM keys are removed, presets, Manual Mode, the Constraint Solver, the 4-mode Simulator, node swaps, and ZIP exports MUST work 100% locally in the browser.
2. **No AI in Math:** NEVER use an LLM to calculate costs, free-tier quotas, or break points. Pure TypeScript in `src/lib/` owns every number shown in the UI.
3. **Milestone Discipline:** NEVER add LLM SDKs, API routes, or database clients during Milestones 1 and 2.
4. **Cloudflare Compatibility:** NEVER use Vercel-only runtime APIs or filesystem writes at request time. Keep dependencies compatible with `@opennextjs/cloudflare`.
5. **Verification Gate:** ALWAYS run `npx tsc --noEmit`, `npx vitest run`, and `npm run lint` before declaring any task finished.
6. **Testing Rule:** Every new provider rule, constraint filter, and simulation edge case MUST have a deterministic Vitest unit test.
7. **Dependencies & Secrets:** ASK FIRST before installing new npm packages. NEVER hardcode API keys or read/commit `.env.local`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
