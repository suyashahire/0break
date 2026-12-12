import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import { simulateChaos } from "../src/lib/simulator/chaos";
import { simulate } from "../src/lib/simulator/simulate";
import { deriveWiringRules } from "../src/lib/solver/wiring";
import type { StackSelection, WorkloadSpec } from "../src/lib/workload";

const base = PRESETS["ai-chat-wrapper"].spec;

describe("topology simulation enhancements", () => {
  it("caps worker CPU utilization and routes load to background jobs when asyncQueueOffload is enabled", () => {
    const heavySpec: WorkloadSpec = {
      ...base,
      capabilities: {
        ...base.capabilities,
        backgroundJobs: true,
        aiLlm: false,
      },
      workload: {
        ...base.workload,
        avgComputeMsPerRequest: 12,
        bgJobStepsPerTrigger: 0,
      },
    };
    const selection: StackSelection = {
      frontend_compute: "cloudflare-workers",
      database: "neon-free",
      background_jobs: "inngest-free",
    };

    const syncSim = simulate(selection, heavySpec, 1_000, "steady", {
      asyncQueueOffload: false,
    });
    const offloadSim = simulate(selection, heavySpec, 1_000, "steady", {
      asyncQueueOffload: true,
      offloadedComputeMs: 2,
    });

    const syncWorker = syncSim.nodes.find((node) => node.providerId === "cloudflare-workers");
    const offloadWorker = offloadSim.nodes.find((node) => node.providerId === "cloudflare-workers");
    const syncJobs = syncSim.nodes.find((node) => node.providerId === "inngest-free");
    const offloadJobs = offloadSim.nodes.find((node) => node.providerId === "inngest-free");

    const syncCpu = syncWorker?.metrics.find((metric) => metric.quota.meter === "requestCpu");
    const offloadCpu = offloadWorker?.metrics.find((metric) => metric.quota.meter === "requestCpu");
    const syncExec = syncJobs?.metrics.find((metric) => metric.quota.meter === "jobExecutions");
    const offloadExec = offloadJobs?.metrics.find((metric) => metric.quota.meter === "jobExecutions");

    expect(syncCpu?.ratio ?? 0).toBeGreaterThan(1);
    expect(offloadCpu?.ratio ?? 1).toBeLessThanOrEqual(0.25);
    expect(offloadExec?.usage ?? 0).toBeGreaterThan(syncExec?.usage ?? 0);
  });

  it("raises AI RPM runway and exposes paired failoverNode when llmFailoverEnabled is enabled", () => {
    const aiSpec: WorkloadSpec = {
      ...base,
      useMode: "personal",
      capabilities: {
        ...base.capabilities,
        aiLlm: true,
      },
      workload: {
        ...base.workload,
        aiCallsPerUserPerMonth: 2,
      },
    };
    const selection: StackSelection = {
      frontend_compute: "cloudflare-workers",
      database: "neon-free",
      ai_llm: "gemini-free",
    };

    const singleSim = simulate(selection, aiSpec, 1_000, "steady", {
      geminiRequestsPerDay: 250,
      llmFailoverEnabled: false,
    });
    const failoverSim = simulate(selection, aiSpec, 1_000, "steady", {
      geminiRequestsPerDay: 250,
      llmFailoverEnabled: true,
    });

    const singleAi = singleSim.nodes.find((node) => node.layers.includes("ai_llm"));
    const failoverAi = failoverSim.nodes.find((node) => node.layers.includes("ai_llm"));

    expect(failoverAi?.failoverNode?.providerId).toBe("groq-free");
    expect(singleAi?.breakingMau).not.toBeNull();
    expect(failoverAi?.breakingMau).not.toBeNull();
    expect(failoverAi!.breakingMau!).toBeGreaterThan(singleAi!.breakingMau!);
  });

  it("reroutes overflow AI traffic to fallback provider in Chaos Replay when failover is enabled", () => {
    const selection: StackSelection = {
      frontend_compute: "cloudflare-workers",
      database: "neon-free",
      ai_llm: "gemini-free",
    };

    const chaos = simulateChaos(
      selection,
      base,
      "hn_front_page",
      { llmFailoverEnabled: true },
      2,
    );

    const failoverTicks = chaos.ticks.filter((tick) => tick.failoverActive);
    expect(failoverTicks.length).toBeGreaterThan(0);
    expect(failoverTicks[0].nodes.some((node) => node.providerId === "groq-free")).toBe(true);
  });

  it("emits offload and failover rules in deriveWiringRules when assumptions are enabled", () => {
    const rules = deriveWiringRules(
      {
        frontend_compute: "cloudflare-workers",
        database: "neon-free",
        background_jobs: "inngest-free",
        ai_llm: "gemini-free",
      },
      base,
      { asyncQueueOffload: true, llmFailoverEnabled: true },
    );

    const ids = rules.map((rule) => rule.id);
    expect(ids).toContain("workers-queue-offload");
    expect(ids).toContain("llm-rpm-failover");
  });
});
