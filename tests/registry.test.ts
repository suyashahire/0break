import { describe, expect, it } from "vitest";
import { GB, MB, getPolicyViolations, PROVIDER_LIST, PROVIDERS, supportsLayer } from "../src/lib/registry/providers";
import type { OverageBehavior, ProviderId } from "../src/lib/registry/types";

const policies: [ProviderId, boolean, boolean, OverageBehavior][] = [
  ["vercel-hobby", false, false, "hard_stop"],
  ["cloudflare-workers", false, true, "hard_stop"],
  ["render-free", false, true, "pauses"],
  ["mongodb-atlas-m0", false, true, "hard_stop"],
  ["supabase-free", false, true, "pauses"],
  ["neon-free", false, true, "hard_stop"],
  ["cloudflare-r2", true, true, "surprise_bill"],
  ["upstash-blob", false, true, "hard_stop"],
  ["clerk-hobby", false, true, "hard_stop"],
  ["better-auth", false, true, "hard_stop"],
  ["upstash-redis", false, true, "hard_stop"],
  ["inngest-free", false, true, "pauses"],
  ["upstash-qstash", false, true, "hard_stop"],
  ["gemini-free", false, true, "hard_stop"],
  ["groq-free", false, true, "hard_stop"],
];

describe("provider registry", () => {
  it("contains the fifteen unique named providers in the specification", () => {
    expect(PROVIDER_LIST).toHaveLength(15);
    expect(new Set(PROVIDER_LIST.map((provider) => provider.id))).toEqual(new Set(policies.map(([id]) => id)));
  });

  it.each(policies)("records %s policy, quota, and source metadata", (id, card, commercial, overage) => {
    const provider = PROVIDERS[id];
    expect(provider).toMatchObject({
      id, requiresCard: card, allowsCommercial: commercial, overageBehavior: overage,
      verifiedDate: "2026-12-07",
    });
    expect(new URL(provider.sourceUrl).protocol).toBe("https:");
    expect(provider.limits.length).toBeGreaterThan(0);
    expect(new Set(provider.limits.map((quota) => quota.meter)).size).toBe(provider.limits.length);
    expect(getPolicyViolations(provider, { useMode: "commercial", noCreditCard: true })).toEqual([
      ...(!commercial ? ["commercial_use"] : []),
      ...(card ? ["card_required"] : []),
    ]);
  });

  it("keeps documented capacity, period, and measurement units separate", () => {
    expect(PROVIDERS["cloudflare-workers"].limits).toContainEqual({
      meter: "dailyRequests", unit: "requests", window: "day", limit: { kind: "fixed", value: 100_000 },
    });
    expect(PROVIDERS["mongodb-atlas-m0"].limits).toContainEqual({
      meter: "dbRollingEgress", unit: "bytes", window: "rolling_7_days", limit: { kind: "fixed", value: 10 * GB },
    });
    expect(PROVIDERS["mongodb-atlas-m0"].limits).toContainEqual({
      meter: "databaseStorage", unit: "bytes", window: "capacity", limit: { kind: "fixed", value: 512 * MB },
    });
    expect(PROVIDERS["clerk-hobby"].limits).toContainEqual({
      meter: "retainedUsers", unit: "retained_users", window: "month", limit: { kind: "fixed", value: 50_000 },
    });
  });

  it("preserves free egress, approximate quotas, and model-dependent limits", () => {
    expect(PROVIDERS["cloudflare-r2"].limits.find(({ meter }) => meter === "mediaEgress")?.limit)
      .toEqual({ kind: "unmetered" });
    expect(PROVIDERS["upstash-qstash"].limits[0].limit)
      .toEqual({ kind: "fixed", value: 500, approximate: true });
    expect(PROVIDERS["gemini-free"].limits.map(({ limit }) => limit)).toEqual([
      { kind: "model_range", min: 5, max: 15 }, { kind: "model_quota" },
    ]);
  });

  it("assigns bundled roles to a single Supabase provider", () => {
    expect(supportsLayer(PROVIDERS["supabase-free"], "auth")).toBe(true);
    expect(supportsLayer(PROVIDERS["supabase-free"], "file_storage")).toBe(true);
    expect(supportsLayer(PROVIDERS["supabase-free"], "cache")).toBe(false);
  });
});
