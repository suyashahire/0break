---
name: 0break-engine
description: Use when adding or updating cloud providers in src/lib/registry/, modifying Constraint Solver rules in src/lib/solver/, or editing break-point simulation math in src/lib/simulator/. Do NOT use for CSS styling or unrelated frontend layout edits.
---

# 0break Deterministic Engine Playbook

Follow this exact workflow whenever modifying the provider registry, solver, or simulator:

1. **Source of Truth Check:** Read `docs/SPEC.md` first to verify exact quota units (GB vs GiB, per-day vs per-month vs rolling 7-day, MRU vs MAU).
2. **Strict Policy Fields:** Every provider entry MUST explicitly define:
   - `requiresCard: boolean`
   - `allowsCommercial: boolean`
   - `overageBehavior: "hard_stop" | "pauses" | "surprise_bill"`
   - `inactivityTrap: string | null`
   - `verifiedDate: string` (ISO `YYYY-MM-DD`) and `sourceUrl: string`
3. **Pure Functions Only:** Keep `src/lib/registry/`, `src/lib/solver/`, and `src/lib/simulator/` 100% pure TypeScript with zero `fetch`, `process.env`, React, or LLM imports.
4. **Honest Zero-User Violations:** If a node violates `allowsCommercial` or `requiresCard`, return `status: "broken"` and `breakingMau: 0`—never hide the violation.
5. **Required Tests:** Add or update Vitest cases in `tests/` covering:
   - The happy path (`ok` status at low MAU)
   - The exact crossing point (`warning` at 70%–99%, `broken` at >= 100%)
   - Commercial and No-Card constraint edge cases
6. **Verification:** Run `npx tsc --noEmit && npx vitest run` and confirm zero errors before finishing.
