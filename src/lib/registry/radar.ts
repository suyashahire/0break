import type { ProviderId } from "./types";
import type { StackSelection } from "../workload";

export type RadarDirection = "nerf" | "buff" | "clarification";

export interface RadarEntry {
  readonly id: string;
  readonly date: string;
  readonly providerId: ProviderId;
  readonly direction: RadarDirection;
  readonly title: string;
  readonly summary: string;
  readonly impact: string;
  readonly sourceUrl: string;
}

export const RADAR_CHANGELOG: readonly RadarEntry[] = [
  {
    id: "r2-storage-rate-2026-12",
    date: "2026-12-09",
    providerId: "cloudflare-r2",
    direction: "nerf",
    title: "Cloudflare R2 standard storage rate transition",
    summary: "Standard storage pricing reflects the transition from $0.015 to $0.0185 per GB-month beyond the 10 GB free allowance.",
    impact: "Raises long-term media storage overage bills by ~23% while preserving $0 egress.",
    sourceUrl: "https://developers.cloudflare.com/r2/pricing/",
  },
  {
    id: "supabase-7day-pause-baseline",
    date: "2026-12-07",
    providerId: "supabase-free",
    direction: "clarification",
    title: "Supabase Free 7-day inactivity pause & 5 GB shared egress",
    summary: "Free projects pause after 7 idle days and combine database and storage transfers against one 5 GB monthly egress quota.",
    impact: "Demo projects risk pausing before presentation day; uncached media hits the 5 GB cliff quickly.",
    sourceUrl: "https://supabase.com/pricing",
  },
  {
    id: "render-postgres-expiry-baseline",
    date: "2026-12-07",
    providerId: "render-free",
    direction: "clarification",
    title: "Render Free 15-minute spin-down & 30-day Postgres limit",
    summary: "Free web services spin down after 15 idle minutes (~60s cold start), and separate free Postgres databases expire after 30 days.",
    impact: "Unsuitable for long-lived portfolio databases without migrating to Neon or Atlas M0.",
    sourceUrl: "https://render.com/docs/free",
  },
  {
    id: "vercel-hobby-commercial-baseline",
    date: "2026-12-07",
    providerId: "vercel-hobby",
    direction: "clarification",
    title: "Vercel Hobby non-commercial restriction & 10 GB origin transfer",
    summary: "Commercial projects are prohibited on Hobby, and origin transfer (10 GB) or active CPU (4 hrs) exhausts before 100 GB CDN transfer.",
    impact: "Any commercial deployment flags an immediate zero-user policy break.",
    sourceUrl: "https://vercel.com/docs/plans/hobby",
  },
];

export function findBlueprintDrift(
  selection: StackSelection,
  createdAtIso: string,
): readonly RadarEntry[] {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) return [];
  const selectedIds = new Set(Object.values(selection));
  return RADAR_CHANGELOG.filter((entry) => {
    if (entry.direction !== "nerf" || !selectedIds.has(entry.providerId)) return false;
    const entryMs = Date.parse(entry.date);
    return Number.isFinite(entryMs) && entryMs > createdMs;
  });
}
