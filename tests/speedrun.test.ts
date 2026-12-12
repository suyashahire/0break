import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import { GB } from "../src/lib/registry/providers";
import { simulate } from "../src/lib/simulator/simulate";
import { solveSpeedrun } from "../src/lib/solver/speedrun";
import type { WorkloadSpec } from "../src/lib/workload";

const base = PRESETS["image-marketplace"].spec;

const readHeavySpec: WorkloadSpec = {
  ...base,
  capabilities: {
    auth: false, payments: false, realtime: false, fileUploads: false, backgroundJobs: false, aiLlm: false,
  },
  workload: {
    initialMau: 100,
    sessionsPerUserPerMonth: 2,
    apiRequestsPerSession: 1,
    readsPerSession: 1_000,
    writesPerSession: 1,
    avgDbRowKb: 2,
    avgMediaUploadMbPerUser: 0,
    avgMediaViewsPerUpload: 0,
    avgComputeMsPerRequest: 2,
    aiCallsPerUserPerMonth: 0,
    bgJobStepsPerTrigger: 0,
    isDemoOrPortfolio: false,
  },
};

describe("cache shield and $0 speedrun optimizer", () => {
  it("reduces database egress via Upstash Redis until Redis hits its 500k command ceiling", () => {
    const withoutCache = simulate({ database: "supabase-free" }, readHeavySpec, 1_000, "steady");
    const withCache = simulate({ database: "supabase-free", cache: "upstash-redis" }, readHeavySpec, 1_000, "steady");

    const dbWithout = withoutCache.nodes[0].metrics.find(({ quota }) => quota.meter === "supabaseEgress")?.usage ?? 0;
    const dbWith = withCache.nodes.find(({ providerId }) => providerId === "supabase-free")
      ?.metrics.find(({ quota }) => quota.meter === "supabaseEgress")?.usage ?? 0;

    expect(dbWithout).toBe(4 * GB);
    expect(dbWith).toBe(1 * GB);
    expect(withCache.nodes.find(({ providerId }) => providerId === "supabase-free")?.breakingMau)
      .toBeGreaterThan(withoutCache.nodes[0].breakingMau ?? 0);

    // At 250,000 MAU (500k commands at 2 req/user/mo), Redis breaks and DB shield collapses back to raw reads.
    const collapsed = simulate({ database: "supabase-free", cache: "upstash-redis" }, readHeavySpec, 250_000, "steady", {
      cacheKbPerUser: 0.25,
    });
    expect(collapsed.nodes.find(({ providerId }) => providerId === "upstash-redis")).toMatchObject({
      status: "broken",
      breakingMau: 250_000,
      breakingMeter: "cacheCommands",
    });
  });

  it("finds a higher-runway cache-shielded stack and separates no-card vs card-allowed winners", () => {
    const speedrun = solveSpeedrun(readHeavySpec, "steady");
    expect(speedrun.maxRunway.usedCacheShield).toBe(true);
    expect(speedrun.maxRunway.selection.cache).toBe("upstash-redis");
    expect(speedrun.maxRunway.breakingMau ?? 0).toBeGreaterThan(speedrun.baselineBreakingMau ?? 0);

    const mediaSpeedrun = solveSpeedrun(base, "egress");
    expect(mediaSpeedrun.maxRunway.selection.file_storage).toBe("cloudflare-r2");
    expect(mediaSpeedrun.noCard.selection.file_storage).not.toBe("cloudflare-r2");
    expect(mediaSpeedrun.lowLockIn.averageEscapeScore).toBeGreaterThanOrEqual(
      mediaSpeedrun.maxRunway.averageEscapeScore,
    );
  });

  it("skips cache when adding Redis would shrink runway on chatty API workloads", () => {
    const chattyApiSpec: WorkloadSpec = {
      ...readHeavySpec,
      workload: {
        ...readHeavySpec.workload,
        sessionsPerUserPerMonth: 20,
        apiRequestsPerSession: 20,
        readsPerSession: 1,
        avgDbRowKb: 1,
      },
    };
    const speedrun = solveSpeedrun(chattyApiSpec, "steady");
    expect(speedrun.maxRunway.usedCacheShield).toBe(false);
    expect(speedrun.maxRunway.selection.cache).toBeUndefined();
  });

  it("does not let optional cache inflate low-lock-in score at the expense of runway", () => {
    const balancedSpec: WorkloadSpec = {
      ...readHeavySpec,
      useMode: "personal",
      workload: { ...readHeavySpec.workload, readsPerSession: 4, apiRequestsPerSession: 4 },
    };
    const speedrun = solveSpeedrun(balancedSpec, "steady");
    expect(speedrun.lowLockIn.usedCacheShield).toBe(false);
    expect(speedrun.lowLockIn.breakingMau).toBe(speedrun.maxRunway.breakingMau);
  });
});
