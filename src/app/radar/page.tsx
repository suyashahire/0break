import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PROVIDER_LIST, PROVIDERS } from "@/lib/registry/providers";
import { RADAR_CHANGELOG, type RadarDirection } from "@/lib/registry/radar";

export const metadata: Metadata = {
  title: "Free-Tier Rug-Pull Radar",
  description: "Verified free-tier limit changes, inactivity traps, and source links across cloud providers.",
};

const DIRECTION_LABELS: Record<RadarDirection, { label: string; tone: "broken" | "ok" | "warning" }> = {
  nerf: { label: "Limit nerf", tone: "broken" },
  buff: { label: "Limit buff", tone: "ok" },
  clarification: { label: "Verified baseline", tone: "warning" },
};

export default function RadarPage() {
  return (
    <main className="workspace content-width">
      <header className="workspace-heading">
        <div>
          <span className="eyebrow">Free-tier rug-pull radar</span>
          <h1>Provider limit changelog</h1>
        </div>
        <div className="workspace-actions">
          <Link href="/arena" className="button button-outline">Speedrun arena <ArrowUpRight size={14} aria-hidden="true" /></Link>
          <Link href="/manual" className="button button-primary">Open simulator <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </div>
      </header>

      <section className="radar-timeline" aria-label="Provider changelog">
        {RADAR_CHANGELOG.map((entry) => {
          const provider = PROVIDERS[entry.providerId];
          const badge = DIRECTION_LABELS[entry.direction];
          return (
            <article key={entry.id} className="side-panel radar-card">
              <div className="radar-card-head">
                <div>
                  <span className="eyebrow">{entry.date} · {provider.name}</span>
                  <h2>{entry.title}</h2>
                </div>
                <span className={`status status-${badge.tone}`}><i />{badge.label}</span>
              </div>
              <p>{entry.summary}</p>
              <p className="radar-impact"><strong>Impact:</strong> {entry.impact}</p>
              <a className="text-link" href={entry.sourceUrl} target="_blank" rel="noreferrer">
                Official pricing source <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </article>
          );
        })}
      </section>

      <section className="side-panel radar-matrix-panel" aria-labelledby="verified-catalog-heading">
        <div className="section-heading">
          <h2 id="verified-catalog-heading">Verified 15-provider catalog</h2>
          <span className="overage-label">Checked against official docs · Zero LLM guesses</span>
        </div>
        <div className="radar-matrix">
          {PROVIDER_LIST.map((provider) => (
            <div key={provider.id} className="radar-matrix-row">
              <div>
                <strong>{provider.name}</strong>
                <span>{provider.caveat}</span>
              </div>
              <div className="radar-matrix-meta">
                <span className="overage-label">{provider.requiresCard ? "Card required" : "No card"}</span>
                <span className="overage-label">{provider.allowsCommercial ? "Commercial OK" : "Non-commercial"}</span>
                <span className="overage-label">Verified {provider.verifiedDate}</span>
                <a className="text-link" href={provider.sourceUrl} target="_blank" rel="noreferrer">
                  Source <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
