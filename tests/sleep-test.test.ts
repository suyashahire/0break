import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import { GB, PROVIDERS } from "../src/lib/registry/providers";
import { estimateProviderPaidCost } from "../src/lib/simulator/cost";
import { simulateSleepTest } from "../src/lib/simulator/sleep-test";
import { DEFAULT_SIMULATION_ASSUMPTIONS } from "../src/lib/workload";

describe("overnight sleep test and verified paid overage pricing", () => {
  it("compares $0.00 hard-stop downtime against verified uncapped paid overage invoices", () => {
    const { selection, spec } = PRESETS["image-marketplace"];
    const result = simulateSleepTest(selection, spec, "media_scraper");

    expect(result.durationHours).toBe(8);
    expect(result.simulatedRequests).toBe(11_520_000);
    expect(result.hardStopOutcome.totalBillUsd).toBe(0);
    expect(result.hardStopOutcome.wentDownAtMinutes).not.toBeNull();
    expect(result.actualStackBillUsd).toBe(0);
    expect(result.uncappedOutcome.allCostsKnown).toBe(true);
    expect(result.uncappedOutcome.knownTotalBillUsd).toBeGreaterThan(200);
  });

  it("charges R2 only for overage operations and storage while keeping egress at $0", () => {
    const { selection, spec } = PRESETS["image-marketplace"];
    const r2Stack = { ...selection, file_storage: "cloudflare-r2" } as const;
    const result = simulateSleepTest(r2Stack, spec, "media_scraper");

    const r2Outcome = result.nodes.find(({ providerId }) => providerId === "cloudflare-r2");
    expect(r2Outcome).toBeDefined();
    expect(r2Outcome?.stopped).toBe(false);
    expect(r2Outcome?.wentDownAtMinutes).toBeNull();
    // 11.52M reads minus 10M free = 1.52M reads * $0.36/1M = $0.5472, with $0 egress fee.
    expect(r2Outcome?.freeTierBillUsd).toBeCloseTo(0.5472, 4);
    expect(r2Outcome?.uncappedPaidEstimate?.items.some((item) => item.meter === "mediaEgress")).toBe(false);
  });

  it("applies Vercel Pro's $20 included usage credit before billing overage", () => {
    const smallOver = estimateProviderPaidCost(
      PROVIDERS["vercel-hobby"],
      { computeTransfer: 1_010 * GB, originTransfer: 10 * GB, cpuHours: 0 },
      DEFAULT_SIMULATION_ASSUMPTIONS,
    );
    // 10 GB transfer overage * $0.15 = $1.50, covered by the $20 included credit.
    expect(smallOver?.totalMonthlyUsd).toBe(20);
    expect(smallOver?.creditAppliedUsd).toBeCloseTo(1.5, 4);

    const largeOver = estimateProviderPaidCost(
      PROVIDERS["vercel-hobby"],
      { computeTransfer: 1_200 * GB, originTransfer: 10 * GB, cpuHours: 0 },
      DEFAULT_SIMULATION_ASSUMPTIONS,
    );
    // 200 GB * $0.15 = $30 gross overage - $20 credit = $10 net overage + $20 base = $30.
    expect(largeOver?.totalMonthlyUsd).toBeCloseTo(30, 4);
  });

  it("bills QStash and Groq accurately in overnight useeffect loops", () => {
    const { selection, spec } = PRESETS["ai-chat-wrapper"];
    const withJobs = {
      ...spec,
      capabilities: { ...spec.capabilities, backgroundJobs: true },
      workload: { ...spec.workload, initialMau: 1_000, bgJobStepsPerTrigger: 2 },
    };
    const result = simulateSleepTest(
      { ...selection, background_jobs: "upstash-qstash" },
      withJobs,
      "useeffect_loop",
    );
    expect(result.hardStopOutcome.wentDownAtMinutes).not.toBeNull();
    expect(result.hardStopOutcome.totalBillUsd).toBe(0);
    expect(result.uncappedOutcome.knownTotalBillUsd).toBeGreaterThan(0);
  });

  it("scrapes API response payloads instead of fake media assets on text-only stacks", () => {
    const { selection, spec } = PRESETS["ai-chat-wrapper"];
    const result = simulateSleepTest(selection, spec, "media_scraper");
    expect(result.simulatedEgressGb).toBeLessThan(400);
  });
});
