import { describe, expect, it } from "vitest";
import { PRESET_IDS, PRESETS } from "../src/lib/presets";
import { simulate } from "../src/lib/simulator/simulate";

describe("flagship presets", () => {
  it("bundles exactly four complete, stable blueprints", () => {
    expect(Object.keys(PRESETS)).toEqual([...PRESET_IDS]);
    for (const id of PRESET_IDS) {
      const preset = PRESETS[id];
      expect(preset.spec.slugSuggestion).toBe(id);
      expect(preset.selection).toHaveProperty("frontend_compute");
      expect(preset.selection).toHaveProperty("database");
    }
  });

  it("shows the marketplace egress cliff and improves storage runway with either card policy", () => {
    const { selection, spec } = PRESETS["image-marketplace"];
    const original = simulate(selection, spec, 500, "egress");
    expect(original.firstNodeToBreak).toMatchObject({
      providerId: "supabase-free", breakingMau: 499, breakingMeter: "supabaseEgress", status: "broken",
    });
    const r2 = simulate({ ...selection, file_storage: "cloudflare-r2" }, spec, 500, "egress");
    expect(r2.firstNodeToBreak).toMatchObject({ providerId: "cloudflare-r2", breakingMau: 10_000 });
    expect(r2.nodes.every(({ status }) => status === "ok")).toBe(true);

    const blob = simulate({ ...selection, file_storage: "upstash-blob" }, { ...spec, noCreditCard: true }, 500, "egress");
    expect(blob.firstNodeToBreak).toMatchObject({ providerId: "upstash-blob", breakingMau: 1_000 });
  });

  it("breaks commercial Vercel at zero and clears the violation with Workers", () => {
    const { selection, spec } = PRESETS["b2b-micro-saas"];
    const original = simulate(selection, spec, 0, "steady");
    expect(original.firstNodeToBreak).toMatchObject({ providerId: "vercel-hobby", breakingMau: 0, status: "broken" });
    const workers = simulate(
      { ...selection, frontend_compute: "cloudflare-workers" }, spec, spec.workload.initialMau, "steady",
    );
    expect(workers.nodes.every(({ status }) => status === "ok")).toBe(true);
  });

  it("separates the AI spike's model and CPU failures and verifies both adjustments", () => {
    const { selection, spec, assumptions } = PRESETS["ai-chat-wrapper"];
    expect(simulate(selection, spec, 100, "steady", assumptions).nodes.every(({ status }) => status === "ok"))
      .toBe(true);

    const viral = simulate(selection, spec, 100, "viral_spike", assumptions);
    expect(viral.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: "cloudflare-workers", status: "broken", breakingMeter: "requestCpu" }),
      expect.objectContaining({ providerId: "gemini-free", status: "broken", breakingMeter: "aiRequestsPerMinute" }),
    ]));

    const updated = { ...selection, ai_llm: "groq-free" } as const;
    const groqOnly = simulate(updated, spec, 100, "viral_spike", assumptions);
    expect(groqOnly.nodes.filter(({ status }) => status === "broken").map(({ providerId }) => providerId))
      .toEqual(["cloudflare-workers"]);
    const offloaded = simulate(updated, spec, 100, "viral_spike", { ...assumptions, viralComputeMsPerRequest: 3 });
    expect(offloaded.nodes.every(({ status }) => status === "ok")).toBe(true);
  });

  it("exposes demo inactivity and clears the Render cold start and Supabase project pause", () => {
    const { selection, spec } = PRESETS["hackathon-demo"];
    const demo = simulate(selection, spec, 100, "steady");
    expect(demo.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: "render-free", status: "warning", inactivityWarning: expect.stringContaining("15 minutes") }),
      expect.objectContaining({ providerId: "supabase-free", status: "warning", inactivityWarning: expect.stringContaining("seven days") }),
    ]));
    const swapped = simulate({
      ...selection, backend_server: "cloudflare-workers", database: "neon-free",
    }, spec, 100, "steady");
    expect(swapped.nodes).toEqual([
      expect.objectContaining({ providerId: "cloudflare-workers", status: "ok", inactivityWarning: null }),
      expect.objectContaining({ providerId: "neon-free", status: "warning", inactivityWarning: expect.stringContaining("five minutes") }),
    ]);
    expect(swapped.nodes).toHaveLength(2);
  });
});
