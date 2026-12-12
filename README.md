# 0break

**Find where your $0 stack breaks—or fails a commercial ToS check at 0 users—before you write a line of code.**

0break is a deterministic pre-flight cloud architecture simulator built with Next.js App Router, React Flow (`@xyflow/react`), and pure TypeScript, deployable at `$0` on Cloudflare Workers via `@opennextjs/cloudflare`.

## Core Principles

- **Zero AI in Math:** Every quota, breaking MAU, cold-start delay, overage invoice, and policy violation is computed deterministically in `src/lib/` from verified provider limits (`docs/SPEC.md`).
- **Passes the Unplug Test:** If all LLM and database keys are removed, Presets, Manual Mode, Repo MRI, the 4-Mode Simulator, Chaos Replay, Sleep Test, `$0` Speedrun & Stack Duel, and Starter Pack ZIP export run 100% locally in the browser.

## What's Inside

- **4-Mode Deterministic Simulator (`src/lib/simulator/`):** Evaluates **Steady**, **Viral Spike**, **12-Month Storage Creep**, and **Egress Amplification**, plus `$0 → $$$` paid upgrade cost curves (`src/lib/simulator/cost.ts`).
- **Playable Launch Day Chaos Replay (`src/lib/simulator/chaos.ts`):** 30-second animated React Flow simulation across *Hacker News Front Page*, *Product Hunt #1*, *TikTok Mention*, and *3 AM Scraper Bot*, modeling cold starts, cache exhaustion spillover, and Error 1027 starvation.
- **Overnight Horror Receipt (`src/lib/simulator/sleep-test.ts`):** 8-hour unattended `useEffect` loop and media scraper simulation comparing `$0.00` hard-stop outages against verified uncapped pay-as-you-go invoices with 1-click PNG receipt export.
- **`$0` Speedrun Optimizer & Stack Duel (`src/lib/solver/speedrun.ts`):** Greedy arbitrage across the 15-provider catalog (with active `upstash-redis` cache-shield modeling) across *Max $0*, *No-Card*, and *Low Lock-In* categories, paired with the `/arena` benchmark gallery.
- **Zero-AI Repo MRI (`src/lib/mri/scan.ts`):** Drop a local folder or `package.json`/`.env.example`, or scan public GitHub manifests via `raw.githubusercontent.com` to detect stacks and quota footguns (`setInterval` polling, direct storage `<img>` tags, unbounded `.find({})`, sync heavy compute).
- **Self-Preserving Starter Pack Compiler (`src/lib/compiler/`):** Client-side `JSZip` export generating `ARCHITECTURE.md`, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/0break-stack.mdc`, `.env.example`, `schema.sql` / `models/schema.ts`, `docker-compose.yml`, and `0break.limits.ts` (70% soft-shedding circuit breakers).
- **Free-Tier Rug-Pull Radar (`/radar` & `.github/workflows/radar-watch.yml`):** Tracks verified free-tier limit changes and warns saved MongoDB blueprints affected by post-save nerfs.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Verification Commands

```bash
npx tsc --noEmit
npx vitest run
npm run lint
```

## Cloudflare Workers Preview & Deploy

Keep `.env*` files out of the repo root when building the Worker (`scripts/check-worker-env.mjs` enforces this so secrets are not bundled). Use `.dev.vars` locally for `wrangler` preview and `wrangler secret put` in production.

```bash
# Local preview
npm run build:worker
npx opennextjs-cloudflare preview

# Production deploy (pass NEXT_PUBLIC_APP_URL at build time for static OpenGraph tags)
NEXT_PUBLIC_APP_URL=https://your-live-domain.workers.dev npm run deploy
```

## Local CLI & MCP Server (Zero-Dependency)

Run `0break` directly in your terminal or connect its deterministic math engine (`audit_stack_change`, `scan_local_repo`, `speedrun_optimize`) to Claude Code, Cursor, or Antigravity over stdio MCP:

```bash
# Scan the current repository locally
npm run cli -- scan .

# Rebuild the bundled CLI binary
npm run build:cli
```

Add this to your MCP configuration (`mcp_config.json` / `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "0break": {
      "command": "node",
      "args": ["/absolute/path/to/0break/cli/0break.mjs", "mcp"]
    }
  }
}
```

See [docs/SPEC.md](docs/SPEC.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full engine and persistence specifications.
