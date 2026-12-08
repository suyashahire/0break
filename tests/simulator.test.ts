import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import { GB, MB } from "../src/lib/registry/providers";
import { MAX_BREAKING_MAU, simulate } from "../src/lib/simulator/simulate";
import type { WorkloadSpec } from "../src/lib/workload";

const reference = PRESETS["image-marketplace"].spec;
const spec: WorkloadSpec = {
  ...reference,
  capabilities: {
    aiLlm: false, auth: false, backgroundJobs: false, fileUploads: false, payments: false, realtime: false,
  },
  workload: {
    initialMau: 100,
    sessionsPerUserPerMonth: 10,
    apiRequestsPerSession: 3,
    readsPerSession: 1,
    writesPerSession: 1,
    avgDbRowKb: 1,
    avgMediaUploadMbPerUser: 0,
    avgMediaViewsPerUpload: 0,
    avgComputeMsPerRequest: 1,
    aiCallsPerUserPerMonth: 0,
    bgJobStepsPerTrigger: 0,
    isDemoOrPortfolio: false,
  },
};

describe("4-mode simulator", () => {
  it.each([
    [100, "ok"], [69_999, "ok"], [70_000, "warning"], [99_999, "warning"], [100_000, "broken"],
  ])("classifies steady monthly requests at %i MAU as %s", (mau, status) => {
    const node = simulate({ frontend_compute: "cloudflare-workers" }, spec, mau, "steady").nodes[0];
    expect(node).toMatchObject({ status, breakingMau: 100_000, breakingMeter: "dailyRequests" });
  });

  it("treats an exact 10 ms CPU hit as a break at the first request", () => {
    const heavy = { ...spec, workload: { ...spec.workload, avgComputeMsPerRequest: 10 } };
    expect(simulate({ frontend_compute: "cloudflare-workers" }, heavy, 1, "steady").nodes[0])
      .toMatchObject({ status: "broken", ratio: 1, breakingMau: 1, breakingMeter: "requestCpu" });
  });

  it("uses a 150-visitor floor and calculates viral connection and ops limits independently", () => {
    const stack = { database: "mongodb-atlas-m0" } as const;
    const baseline = simulate(stack, spec, 100, "viral_spike");
    expect(baseline.nodes[0].metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ usage: 150, quota: expect.objectContaining({ meter: "connections" }) }),
      expect.objectContaining({ usage: 1, quota: expect.objectContaining({ meter: "dbOpsPerSecond" }) }),
    ]));
    expect(baseline.nodes[0].breakingMau).toBe(9_981);
    expect(simulate(stack, spec, 9_980, "viral_spike").nodes[0].status).toBe("warning");
    expect(simulate(stack, spec, 9_981, "viral_spike").nodes[0].status).toBe("broken");

    const writes = { ...spec, workload: { ...spec.workload, writesPerSession: 199 } };
    expect(simulate(stack, writes, 100, "viral_spike").nodes[0])
      .toMatchObject({ status: "broken", breakingMau: 1, breakingMeter: "dbOpsPerSecond" });
  });

  it("projects both storage layers to month twelve and applies index overhead to DB bytes", () => {
    const uploads = { ...spec, workload: { ...spec.workload, avgMediaUploadMbPerUser: 0.01 } };
    const stack = { database: "supabase-free", file_storage: "supabase-free" } as const;
    const result = simulate(stack, uploads, 100, "storage_creep");
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ usage: 1_620_000, quota: expect.objectContaining({ meter: "databaseStorage" }) }),
      expect.objectContaining({ usage: 12 * MB, quota: expect.objectContaining({ meter: "mediaStorage" }) }),
    ]));
    expect(result.nodes[0]).toMatchObject({ breakingMau: 8_334, breakingMeter: "mediaStorage" });
    expect(simulate(stack, uploads, 8_333, "storage_creep").nodes[0].status).toBe("warning");
    expect(simulate(stack, uploads, 8_334, "storage_creep").nodes[0])
      .toMatchObject({ status: "broken", storageBreakMonth: 12 });
    expect(simulate(stack, uploads, 35_000, "storage_creep").nodes[0].storageBreakMonth).toBe(3);
    expect(simulate(stack, uploads, 8_334, "steady").nodes[0].status).toBe("ok");
  });

  it("amplifies the sum of user upload bytes and never charges R2 egress", () => {
    const uploads = {
      ...spec,
      workload: { ...spec.workload, avgMediaUploadMbPerUser: 1, avgMediaViewsPerUpload: 50 },
    };
    const result = simulate({ file_storage: "cloudflare-r2" }, uploads, 100, "egress", { mediaUploadsPerUser: 2 });
    expect(result.nodes[0].metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ usage: 5 * GB, limit: null, quota: expect.objectContaining({ meter: "mediaEgress" }) }),
      expect.objectContaining({ usage: 10_000, quota: expect.objectContaining({ meter: "mediaReads" }) }),
    ]));
    expect(result.nodes[0]).toMatchObject({ status: "ok", breakingMau: 10_000, breakingMeter: "mediaStorage" });
    expect(result.monthlyCostEstimateUsd).toBe(0);
    expect(simulate({ file_storage: "cloudflare-r2" }, uploads, 10_000, "egress").nodes[0])
      .toMatchObject({ status: "broken", overageBehavior: "surprise_bill", monthlyCost: { kind: "unknown", usd: null } });
  });

  it("breaks policy violations at zero even when modeled traffic is zero", () => {
    const result = simulate(
      { frontend_compute: "vercel-hobby", file_storage: "cloudflare-r2" },
      { ...spec, noCreditCard: true }, 0, "steady",
    );
    expect(result.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: "vercel-hobby", status: "broken", breakingMau: 0, policyViolations: ["commercial_use"] }),
      expect.objectContaining({ providerId: "cloudflare-r2", status: "broken", breakingMau: 0, policyViolations: ["card_required"] }),
    ]));
    expect(result.firstNodeToBreak?.providerId).toBe("cloudflare-r2");
    expect(result.monthlyCostEstimateUsd).toBeNull();
  });

  it("measures Vercel origin traffic and CPU hours independently of total transfer", () => {
    const selection = { frontend_compute: "vercel-hobby" } as const;
    const personal = { ...spec, useMode: "personal" as const };
    expect(simulate(selection, personal, 100, "steady").nodes[0])
      .toMatchObject({ status: "ok", breakingMau: 33_334, breakingMeter: "monthlyRequests" });

    const media = simulate(selection, personal, 10_000, "steady", { computeResponseKb: 100 });
    expect(media.nodes[0]).toMatchObject({ status: "broken", breakingMau: 6_667, breakingMeter: "originTransfer" });
    const cpu = { ...personal, workload: { ...personal.workload, avgComputeMsPerRequest: 100 } };
    expect(simulate(selection, cpu, 4_800, "steady").nodes[0])
      .toMatchObject({ status: "broken", breakingMau: 4_800, breakingMeter: "cpuHours" });
  });

  it("calculates Atlas egress over seven days from the modeled monthly read volume", () => {
    const reads = {
      ...spec,
      workload: { ...spec.workload, readsPerSession: 10_000 },
    };
    const selection = { database: "mongodb-atlas-m0" } as const;
    const result = simulate(selection, reads, 429, "steady");
    const egress = result.nodes[0].metrics.find(({ quota }) => quota.meter === "dbRollingEgress");
    expect(egress?.usage).toBe(10.01 * GB);
    expect(result.nodes[0]).toMatchObject({ status: "broken", breakingMau: 429, breakingMeter: "dbRollingEgress" });
    expect(simulate(selection, reads, 428, "steady").nodes[0].status).toBe("warning");
  });

  it("checks Render instance hours and bandwidth as separate quotas", () => {
    const selection = { backend_server: "render-free" } as const;
    expect(simulate(selection, spec, 100, "steady", { renderInstanceHoursPerMonth: 750 }).nodes[0])
      .toMatchObject({ status: "broken", breakingMau: 1, breakingMeter: "instanceHours" });
    expect(simulate(selection, spec, 16_667, "steady").nodes[0])
      .toMatchObject({ status: "broken", breakingMau: 16_667, breakingMeter: "computeTransfer" });
  });

  it("tracks retained users independently and assigns self-hosted auth work to the database", () => {
    const clerk = simulate({ auth: "clerk-hobby" }, spec, 50_000, "steady", { retainedUserShare: 0.5 });
    expect(clerk.nodes[0]).toMatchObject({ status: "ok", ratio: 0.5, breakingMau: 100_000 });

    const auth = simulate({ auth: "better-auth", database: "neon-free" }, spec, 100, "steady");
    const database = auth.nodes.find((node) => node.providerId === "neon-free");
    expect(database?.metrics[0].usage).toBe(200_000);
    const withoutAuth = simulate({ database: "neon-free" }, spec, 100, "steady");
    expect(database?.metrics[1].usage).toBeGreaterThan(withoutAuth.nodes[0].metrics[1].usage ?? 0);
  });

  it("models cache commands, per-step job executions, and paid message rates", () => {
    const cache = simulate({ cache: "upstash-redis" }, spec, 100, "steady");
    expect(cache.nodes[0]).toMatchObject({ breakingMau: 16_667, breakingMeter: "cacheCommands" });

    const jobs = { ...spec, workload: { ...spec.workload, bgJobStepsPerTrigger: 4 } };
    const inngest = simulate({ background_jobs: "inngest-free" }, jobs, 1_250, "steady");
    expect(inngest.nodes[0]).toMatchObject({
      breakingMau: 1_250, breakingMeter: "jobExecutions",
      monthlyCost: { kind: "starting_price", usd: 99 },
    });
    expect(inngest).toMatchObject({ monthlyCostEstimateUsd: null, knownMonthlyCostLowerBoundUsd: 99 });

    const qstash = simulate({ background_jobs: "upstash-qstash" }, jobs, 3_000, "steady");
    expect(qstash.nodes[0]).toMatchObject({
      breakingMau: 1_500, breakingMeter: "dailyMessages",
      monthlyCost: { kind: "usage_estimate", usd: 0.3 },
    });
  });

  it("uses Gemini's model-specific input and Groq's token limit", () => {
    const ai = { ...spec, workload: { ...spec.workload, aiCallsPerUserPerMonth: 30 } };
    const gemini = simulate({ ai_llm: "gemini-free" }, ai, 100, "steady", { geminiRequestsPerDay: 100 });
    expect(gemini.nodes[0]).toMatchObject({ status: "broken", breakingMau: 100, breakingMeter: "aiRequestsPerDay" });
    const groq = simulate({ ai_llm: "groq-free" }, ai, 200, "steady");
    expect(groq.nodes[0]).toMatchObject({ status: "broken", breakingMau: 200, breakingMeter: "aiTokensPerDay" });
    expect(() => simulate({ ai_llm: "gemini-free" }, ai, 100, "steady", { geminiRequestsPerMinute: 16 }))
      .toThrow("documented model range");
  });

  it("separates configured project-level limits from unavailable workload dimensions", () => {
    const selection = { frontend_compute: "cloudflare-workers" } as const;
    const result = simulate(selection, spec, 100, "steady", { buildsPerMonth: 500 });
    expect(result.nodes[0]).toMatchObject({ breakingMau: 1, breakingMeter: "builds" });
    expect(result.nodes[0].metrics.find(({ quota }) => quota.meter === "workerMemory")).toMatchObject({
      usage: null, limit: 128 * MB, status: null,
    });
  });

  it("returns a null breakpoint if none is found inside the search range", () => {
    const result = simulate({ auth: "better-auth" }, spec, MAX_BREAKING_MAU, "steady");
    expect(result.nodes[0]).toMatchObject({ status: "ok", breakingMau: null });
    expect(result.firstNodeToBreak).toBeNull();
  });

  it("validates the simulated MAU and provider assignments", () => {
    expect(() => simulate({}, spec, -1, "steady")).toThrow(RangeError);
    expect(() => simulate({}, spec, 0.5, "steady")).toThrow(RangeError);
    expect(() => simulate({ database: "vercel-hobby" }, spec, 100, "steady")).toThrow("does not support");
  });
});
