import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAutopsySvg } from "../src/lib/compiler/autopsy-svg";
import { listCuratedBlueprints } from "../src/lib/db/blueprints";
import { PRESETS } from "../src/lib/presets";
import { PROVIDERS } from "../src/lib/registry/providers";
import { findBlueprintDrift, RADAR_CHANGELOG } from "../src/lib/registry/radar";
import { simulate } from "../src/lib/simulator/simulate";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("rug-pull radar, autopsy SVG, and offline gallery fallback", () => {
  it("records valid providers and HTTPS source URLs in RADAR_CHANGELOG", () => {
    expect(RADAR_CHANGELOG.length).toBeGreaterThan(0);
    for (const entry of RADAR_CHANGELOG) {
      expect(PROVIDERS[entry.providerId]).toBeDefined();
      expect(new URL(entry.sourceUrl).protocol).toBe("https:");
      expect(Number.isFinite(Date.parse(entry.date))).toBe(true);
    }
  });

  it("detects post-save provider nerfs on saved blueprints", () => {
    const oldSave = "2026-12-01T00:00:00.000Z";
    const newerSave = "2026-12-10T00:00:00.000Z";

    expect(findBlueprintDrift({ file_storage: "cloudflare-r2" }, oldSave).map((entry) => entry.id))
      .toContain("r2-storage-rate-2026-12");
    expect(findBlueprintDrift({ file_storage: "cloudflare-r2" }, newerSave)).toEqual([]);
    expect(findBlueprintDrift({ database: "neon-free" }, oldSave)).toEqual([]);
  });

  it("renders XML-escaped SVG autopsy cards from simulation results", () => {
    const preset = PRESETS["image-marketplace"];
    const sim = simulate(preset.selection, preset.spec, 500, "egress");
    const svg = renderAutopsySvg("Vintage & Craft <Market>", sim);

    expect(svg).toContain("<svg");
    expect(svg).toContain("Vintage &amp; Craft &lt;Market&gt;");
    expect(svg).toContain("499 MAU");
    expect(svg).toContain("Supabase Free");
    expect(svg).not.toContain("<Market>");
  });

  it("returns an empty curated gallery without crashing when MongoDB is unplugged", async () => {
    vi.stubEnv("MONGODB_URI", "");
    await expect(listCuratedBlueprints()).resolves.toEqual([]);
  });
});
