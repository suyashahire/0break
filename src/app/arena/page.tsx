import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowUpRight, Trophy } from "lucide-react";
import { breakpointText, costFormat, failureReason } from "@/components/canvas/presentation";
import { listCuratedBlueprints } from "@/lib/db/blueprints";
import { PRESET_IDS, PRESETS } from "@/lib/presets";
import { PROVIDERS } from "@/lib/registry/providers";
import { simulate } from "@/lib/simulator/simulate";
import { solveSpeedrun } from "@/lib/solver/speedrun";
import type { StackSelection, WorkloadSpec } from "@/lib/workload";

export const metadata: Metadata = {
  title: "$0 Speedrun Arena",
  description: "Curated stack autopsies and maximum-$0-runway benchmarks verified by deterministic math.",
};

function ArenaCard({
  href, title, eyebrow, spec, selection, mode = "steady",
}: {
  href: string;
  title: string;
  eyebrow: string;
  spec: WorkloadSpec;
  selection: StackSelection;
  mode?: "steady" | "egress";
}) {
  const sim = simulate(selection, spec, spec.workload.initialMau, mode);
  const first = sim.firstNodeToBreak;
  return (
    <Link href={href} className="side-panel arena-card">
      <div className="arena-card-head">
        <span className="eyebrow">{eyebrow}</span>
        <span className={`status status-${first?.status ?? "ok"}`}>
          <i />{first ? breakpointText(first.breakingMau) : "Beyond range"}
        </span>
      </div>
      <h2>{title}</h2>
      <p>{first ? `${PROVIDERS[first.providerId].name} · ${failureReason(first)}` : "No modeled bottleneck"}</p>
      <div className="arena-card-providers">
        {sim.nodes.map((node) => (
          <span key={node.providerId} className="overage-label">{PROVIDERS[node.providerId].name}</span>
        ))}
      </div>
      <div className="arena-card-foot">
        <span>
          Paid upgrade at {spec.workload.initialMau.toLocaleString("en-US")} MAU:{" "}
          <strong>{sim.paidUpgradeMonthlyUsd !== null ? costFormat.format(sim.paidUpgradeMonthlyUsd) : "Custom"}</strong>
        </span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </div>
    </Link>
  );
}

async function CuratedSubmissions() {
  await connection();
  const entries = await listCuratedBlueprints(24).catch(() => []);
  if (entries.length === 0) {
    return (
      <p className="overage-label">
        No community blueprints approved yet. Generate or build a stack in Manual Mode, save it, and click Submit to Arena.
      </p>
    );
  }
  return (
    <div className="arena-grid">
      {entries.map((entry) => (
        <ArenaCard
          key={entry.slug}
          href={`/b/${entry.slug}`}
          title={entry.title}
          eyebrow={`Community · ${entry.spec.stackPreference}`}
          spec={entry.spec}
          selection={entry.selection}
        />
      ))}
    </div>
  );
}

export default function ArenaPage() {
  const speedrunDemo = solveSpeedrun(PRESETS["image-marketplace"].spec, "egress");

  return (
    <main className="workspace content-width">
      <header className="workspace-heading">
        <div>
          <span className="eyebrow">$0 speedrun arena &amp; autopsies</span>
          <h1>Stack benchmarks</h1>
        </div>
        <div className="workspace-actions">
          <Link href="/radar" className="button button-outline">Rug-pull radar <ArrowUpRight size={14} aria-hidden="true" /></Link>
          <Link href="/manual" className="button button-primary">Build a challenger <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </div>
      </header>

      <section className="side-panel arena-highlight" aria-label="Featured speedrun benchmark">
        <div className="arena-highlight-copy">
          <span className="eyebrow">Featured $0 arbitrage benchmark · Image marketplace (egress)</span>
          <h2>
            Baseline breaks at {breakpointText(speedrunDemo.baselineBreakingMau)} → Max $0 jumps to{" "}
            {breakpointText(speedrunDemo.maxRunway.breakingMau)}
          </h2>
          <p>
            No-card limit: {breakpointText(speedrunDemo.noCard.breakingMau)} · Open any preset below and switch to the{" "}
            <strong>$0 Speedrun &amp; duel</strong> tab to race your own stack.
          </p>
        </div>
        <Trophy size={26} aria-hidden="true" className="speedrun-trophy" />
      </section>

      <section className="arena-section" aria-labelledby="preset-autopsies-heading">
        <div className="section-heading">
          <h2 id="preset-autopsies-heading">Flagship autopsies</h2>
          <span className="overage-label">Always available offline (0ms)</span>
        </div>
        <div className="arena-grid">
          {PRESET_IDS.map((id) => {
            const preset = PRESETS[id];
            return (
              <ArenaCard
                key={id}
                href={`/b/${id}`}
                title={preset.spec.projectName}
                eyebrow={`Preset · ${preset.spec.useMode}`}
                spec={preset.spec}
                selection={preset.selection}
                mode={id === "image-marketplace" ? "egress" : "steady"}
              />
            );
          })}
        </div>
      </section>

      <section className="arena-section" aria-labelledby="community-arena-heading">
        <div className="section-heading">
          <h2 id="community-arena-heading">Approved community submissions</h2>
        </div>
        <Suspense fallback={<p className="overage-label">Loading curated submissions…</p>}>
          <CuratedSubmissions />
        </Suspense>
      </section>
    </main>
  );
}
