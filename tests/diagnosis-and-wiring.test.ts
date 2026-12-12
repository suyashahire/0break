import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import {
  buildGrowthLadder, compareAgainstPopularDefault, diagnoseBottleneckShape,
} from "../src/lib/solver/diagnosis";
import { solve } from "../src/lib/solver/solve";
import { deriveWiringRules } from "../src/lib/solver/wiring";

describe("bottleneck diagnosis, popular-default comparison, wiring rules, and growth ladder", () => {
  it("classifies dominant workload shapes accurately", () => {
    expect(diagnoseBottleneckShape(PRESETS["image-marketplace"].spec).id).toBe("media_egress");
    expect(diagnoseBottleneckShape(PRESETS["ai-chat-wrapper"].spec).id).toBe("burst_ai");
    expect(diagnoseBottleneckShape(PRESETS["b2b-micro-saas"].spec).id).toBe("commercial_no_card");

    const jobsSpec = {
      ...PRESETS["hackathon-demo"].spec,
      capabilities: { ...PRESETS["hackathon-demo"].spec.capabilities, backgroundJobs: true },
      workload: { ...PRESETS["hackathon-demo"].spec.workload, bgJobStepsPerTrigger: 3 },
    };
    expect(diagnoseBottleneckShape(jobsSpec).id).toBe("background_jobs");

    const readFeedSpec = {
      ...PRESETS["hackathon-demo"].spec,
      workload: { ...PRESETS["hackathon-demo"].spec.workload, readsPerSession: 20, writesPerSession: 1 },
    };
    expect(diagnoseBottleneckShape(readFeedSpec).id).toBe("read_heavy_feed");
  });

  it("contrasts the solver winner against the popular Vercel + Supabase default", () => {
    const commercialSpec = PRESETS["image-marketplace"].spec;
    const solved = solve(commercialSpec, "egress");
    const comparison = compareAgainstPopularDefault(solved.selection, commercialSpec, "egress");

    expect(comparison.popularSelection).toMatchObject({
      frontend_compute: "vercel-hobby",
      database: "supabase-free",
      file_storage: "supabase-free",
    });
    expect(comparison.popularBreakingMau).toBe(0);
    expect(comparison.currentBeatsPopular).toBe(true);
    expect(comparison.currentBreakingMau ?? 0).toBeGreaterThan(500);
  });

  it("generates deterministic pairwise wiring rules for connected providers", () => {
    const rules = deriveWiringRules(
      {
        frontend_compute: "cloudflare-workers",
        database: "neon-free",
        file_storage: "cloudflare-r2",
        auth: "better-auth",
        cache: "upstash-redis",
        ai_llm: "groq-free",
      },
      PRESETS["image-marketplace"].spec,
    );

    expect(rules.map((rule) => rule.id)).toEqual(expect.arrayContaining([
      "workers-r2-presigned",
      "redis-db-cache-ttl",
      "better-auth-colocated-db",
      "workers-llm-streaming",
      "r2-upload-throttling",
      "payments-webhook-idempotency",
    ]));
  });

  it("builds a verified 3-stage growth ladder with upgrade triggers and escape swaps", () => {
    const preset = PRESETS["image-marketplace"];
    const ladder = buildGrowthLadder(preset.selection, preset.spec, "egress");

    expect(ladder).toHaveLength(3);
    expect(ladder[0]).toMatchObject({ stage: 1, estimatedMonthlyUsd: 0 });
    expect(ladder[1]).toMatchObject({
      stage: 2,
      triggerMau: 499,
      providerId: "supabase-free",
    });
    expect(ladder[1].estimatedMonthlyUsd).toBe(25);
    expect(ladder[1].escapeSwap?.to).toBe("cloudflare-r2");

    const balanced = buildGrowthLadder(
      { frontend_compute: "cloudflare-workers", database: "neon-free" },
      PRESETS["hackathon-demo"].spec,
      "steady",
    );
    expect(balanced[2].headline).toContain("database storage");
    expect(balanced[2].headline).not.toContain("databaseStorage");
  });
});
