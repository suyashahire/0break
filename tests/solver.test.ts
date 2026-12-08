import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import { eligibleProvidersForLayer, resolveLayers } from "../src/lib/solver/layers";
import { solve } from "../src/lib/solver/solve";
import { recommendSwaps } from "../src/lib/solver/swaps";

const spec = PRESETS["image-marketplace"].spec;

describe("constraint solver", () => {
  it("applies the commercial and no-card filters independently", () => {
    expect(eligibleProvidersForLayer("frontend_compute", spec).map(({ id }) => id))
      .toEqual(["cloudflare-workers"]);
    expect(eligibleProvidersForLayer("frontend_compute", { ...spec, useMode: "personal" }).map(({ id }) => id))
      .toContain("vercel-hobby");
    expect(eligibleProvidersForLayer("file_storage", { ...spec, noCreditCard: true }).map(({ id }) => id))
      .toEqual(["supabase-free", "upstash-blob"]);
    expect(eligibleProvidersForLayer("file_storage", spec).map(({ id }) => id))
      .toContain("cloudflare-r2");
  });

  it("selects the required layers for the enabled capabilities", () => {
    const full = {
      ...spec,
      capabilities: { ...spec.capabilities, aiLlm: true, backgroundJobs: true, realtime: true },
    };
    expect(resolveLayers(full))
      .toEqual(["frontend_compute", "database", "auth", "file_storage", "background_jobs", "ai_llm"]);
    expect(solve(full).selection).toMatchObject({ database: "supabase-free" });
  });

  it("records payments as information and leaves the stack viable", () => {
    const result = solve(spec);
    expect(result.notices).toEqual([
      expect.objectContaining({ severity: "info", code: "payments_transaction_fees" }),
    ]);
    expect(result.budgetStatus).toBe("within_budget");
    expect(result.selection).toEqual(solve({
      ...spec, capabilities: { ...spec.capabilities, payments: false },
    }).selection);
  });

  it("uses Render for FastAPI and MongoDB for MERN", () => {
    const fastApi = solve({ ...spec, stackPreference: "python_fastapi" });
    expect(fastApi.selection.backend_server).toBe("render-free");
    const mern = solve({ ...spec, stackPreference: "mern" });
    expect(mern.selection).toMatchObject({ backend_server: "render-free", database: "mongodb-atlas-m0" });
  });

  it("reports a missing layer when MERN and realtime requirements conflict", () => {
    const result = solve({
      ...spec, stackPreference: "mern", capabilities: { ...spec.capabilities, realtime: true },
    });
    expect(result.notices).toContainEqual(
      expect.objectContaining({ severity: "error", layer: "database", code: "layer_unavailable" }),
    );
    expect(result.selection.database).toBeUndefined();
    expect(result.selection.auth).not.toBe("better-auth");
    expect(result.budgetStatus).toBe("undetermined");
  });

  it("reports failure and an unknown minimum paid budget when no paid limits are modeled", () => {
    const result = solve({ ...spec, workload: { ...spec.workload, avgComputeMsPerRequest: 12 } });
    expect(result).toMatchObject({
      budgetStatus: "exceeds_budget", impossibleAtZero: true, minimumViableBudgetUsd: null,
    });
    expect(result.simulation.firstNodeToBreak).toMatchObject({ providerId: "cloudflare-workers", breakingMau: 1 });
  });

  it("estimates a metered upgrade without selecting it in zero-budget mode", () => {
    const jobs = {
      ...spec,
      capabilities: { ...spec.capabilities, backgroundJobs: true },
      workload: { ...spec.workload, bgJobStepsPerTrigger: 1 },
    };
    const assumptions = { jobTriggersPerSession: 150 };
    const zero = solve(jobs, "steady", assumptions);
    expect(zero).toMatchObject({
      budgetStatus: "exceeds_budget", impossibleAtZero: true, minimumViableBudgetUsd: 0.6,
    });
    expect(zero.selection.background_jobs).toBe("inngest-free");
    expect(zero.cheapestSwap).toMatchObject({
      layer: "background_jobs", from: "inngest-free", to: "upstash-qstash",
      simulation: { monthlyCostEstimateUsd: 0.6 },
    });

    const paid = solve({ ...jobs, budgetMode: "under_25" }, "steady", assumptions);
    expect(paid.selection.background_jobs).toBe("upstash-qstash");
    expect(paid.budgetStatus).toBe("within_budget");
    expect(paid.simulation.monthlyCostEstimateUsd).toBe(0.6);
  });

  it("offers the cheapest eligible improvement and preserves the other roles", () => {
    const preset = PRESETS["image-marketplace"];
    const cardAvailable = recommendSwaps(preset.selection, spec, 500, "egress");
    expect(cardAvailable[0]).toMatchObject({ layer: "file_storage", from: "supabase-free", to: "cloudflare-r2" });
    expect(cardAvailable[0].selection).toMatchObject({ database: "supabase-free", auth: "supabase-free" });
    const noCard = recommendSwaps(preset.selection, { ...spec, noCreditCard: true }, 500, "egress");
    expect(noCard[0]).toMatchObject({ layer: "file_storage", to: "upstash-blob", breakingMauDelta: 501 });
    expect(noCard.some(({ to }) => to === "cloudflare-r2")).toBe(false);
  });

  it("does not recommend replacing a realtime database with one that lacks realtime", () => {
    const preset = PRESETS["image-marketplace"];
    const realtime = { ...spec, capabilities: { ...spec.capabilities, realtime: true } };
    const swaps = recommendSwaps(preset.selection, realtime, 500, "egress");
    expect(swaps.some(({ layer }) => layer === "database")).toBe(false);
  });
});
