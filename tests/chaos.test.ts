import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import { simulateChaos } from "../src/lib/simulator/chaos";

describe("launch day chaos replay", () => {
  it("produces 31 deterministic ticks and flags Error 1027 or rate-limit bottlenecks", () => {
    const { selection, spec, assumptions } = PRESETS["ai-chat-wrapper"];
    const first = simulateChaos(selection, spec, "hn_front_page", assumptions);
    const second = simulateChaos(selection, spec, "hn_front_page", assumptions);

    expect(first).toEqual(second);
    expect(first.ticks).toHaveLength(31);
    expect(first.survivedFullReplay).toBe(false);
    expect(first.firstFailureSecond).not.toBeNull();
    expect(first.events.length).toBeGreaterThan(0);
    expect(first.events.some((event) => event.providerId === "gemini-free" || event.providerId === "cloudflare-workers")).toBe(true);
  });

  it("models cold-start queueing on Render Free for demo/portfolio projects", () => {
    const { selection, spec } = PRESETS["hackathon-demo"];
    const chaos = simulateChaos(selection, spec, "product_hunt");
    expect(chaos.ticks[0].nodes.find(({ providerId }) => providerId === "render-free")?.state).toBe("cold_start");
    expect(chaos.events).toContainEqual(expect.objectContaining({
      providerId: "render-free",
      state: "cold_start",
      second: 0,
    }));
  });

  it("starves downstream services when Vercel Hobby violates commercial use at second zero", () => {
    const { selection, spec } = PRESETS["b2b-micro-saas"];
    const chaos = simulateChaos(selection, spec, "hn_front_page");
    expect(chaos.firstFailureSecond).toBe(0);
    expect(chaos.firstFailedProviderId).toBe("vercel-hobby");
    expect(chaos.ticks[0].blockedRps).toBe(chaos.ticks[0].incomingRps);
    expect(chaos.ticks[0].nodes.find(({ providerId }) => providerId === "neon-free")?.state).toBe("starved");
  });

  it("enters overage_billing instead of choking on Cloudflare R2 during scraper surges", () => {
    const { selection, spec } = PRESETS["image-marketplace"];
    const r2Stack = { ...selection, file_storage: "cloudflare-r2" } as const;
    const chaos = simulateChaos(r2Stack, spec, "scraper_bot");
    const r2Events = chaos.events.filter((event) => event.providerId === "cloudflare-r2");
    expect(r2Events.some((event) => event.state === "choked")).toBe(false);
  });

  it("cascades cache-miss spillover when Upstash Redis exhausts its command cap", () => {
    const { selection, spec } = PRESETS["image-marketplace"];
    const cachedStack = { ...selection, cache: "upstash-redis" } as const;
    const chaos = simulateChaos(cachedStack, spec, "hn_front_page", { cacheCommandsPerRequest: 250 });

    const collapseTick = chaos.ticks.find((tick) => !tick.cacheShieldActive);
    expect(collapseTick).toBeDefined();
    expect(chaos.events).toContainEqual(expect.objectContaining({
      providerId: "upstash-redis",
      state: "choked",
    }));
  });

  it("supports burst intensity scaling", () => {
    const baseSpec = PRESETS["hackathon-demo"].spec;
    const base = simulateChaos({ frontend_compute: "cloudflare-workers", database: "neon-free" }, baseSpec, "hn_front_page");
    const scaled = simulateChaos(
      { frontend_compute: "cloudflare-workers", database: "neon-free" },
      baseSpec,
      "hn_front_page",
      {},
      5,
    );
    expect(scaled.peakIncomingRps).toBe(base.peakIncomingRps * 5);
  });
});
