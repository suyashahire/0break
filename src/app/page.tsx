import Link from "next/link";
import { ArrowUpRight, Bot, Building2, Image, Radio, Timer, type LucideIcon } from "lucide-react";
import { IntakeForm } from "@/components/intake/intake-form";
import { breakpointText, failureReason } from "@/components/canvas/presentation";
import { PRESET_IDS, PRESETS, type PresetId } from "@/lib/presets";
import { PROVIDERS } from "@/lib/registry/providers";
import { compareAgainstPopularDefault, diagnoseBottleneckShape } from "@/lib/solver/diagnosis";

const presetCards: Record<PresetId, { label: string; detail: string; icon: LucideIcon }> = {
  "image-marketplace": { label: "Image marketplace", detail: "File storage and bandwidth", icon: Image },
  "b2b-micro-saas": { label: "B2B micro-SaaS", detail: "Commercial-use restrictions", icon: Building2 },
  "ai-chat-wrapper": { label: "AI study copilot", detail: "CPU and rate limits", icon: Bot },
  "hackathon-demo": { label: "Hackathon demo", detail: "Idle pauses and cold starts", icon: Timer },
};

export default function Home() {
  const sample = PRESETS["image-marketplace"];
  const shape = diagnoseBottleneckShape(sample.spec);
  const contrast = compareAgainstPopularDefault(
    { ...sample.selection, file_storage: "cloudflare-r2" },
    sample.spec,
    "egress",
  );
  const winnerFirst = contrast.currentSimulation.firstNodeToBreak;
  const popularFirst = contrast.popularSimulation.firstNodeToBreak;

  return (
    <main className="home content-width">
      <section className="hero">
        <div className="hero-copy">
          <h1>Find where your<br className="hero-break" /> stack <em>breaks.</em></h1>
          <p>Stress-test your architecture against free-tier limits before you write a line of code.</p>
          <IntakeForm />
        </div>
        <div className="hero-preview" aria-label="Image marketplace simulation preview">
          <div className="preview-top">
            <span><span className="signal-dot signal-dot-live" /> SIMULATION PREVIEW</span>
            <span>{shape.label.toUpperCase()}</span>
          </div>
          <div className="preview-body">
            <div className="preview-request">
              <div className="preview-symbol" aria-hidden><Radio size={18} /></div>
              <div><span>Application · Commercial</span><strong>Image marketplace</strong></div>
            </div>
            <div className="preview-connector" aria-hidden />
            <div className="preview-versus">
              <div className="preview-result preview-result-ok">
                <div className="preview-card-title">
                  <div>
                    <span>Recommended ($0 stack)</span>
                    <strong>Workers + Supabase + R2</strong>
                  </div>
                  <span className="status status-ok"><i /> Healthy</span>
                </div>
                <progress value={0.05} max={1} aria-label="Recommended stack utilization" />
                <div className="preview-metric">
                  <span>Breaks at</span>
                  <strong>{breakpointText(winnerFirst?.breakingMau ?? null)}</strong>
                </div>
              </div>
              {popularFirst && (
                <div className="preview-result">
                  <div className="preview-card-title">
                    <div>
                      <span>Popular default avoided</span>
                      <strong>{PROVIDERS[popularFirst.providerId].name}</strong>
                    </div>
                    <span className="status status-broken"><i /> Broken</span>
                  </div>
                  <progress value={1} max={1} aria-label="Popular default utilization" />
                  <div className="preview-metric">
                    <span>{failureReason(popularFirst)}</span>
                    <strong>{breakpointText(popularFirst.breakingMau)}</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="preview-footer">
            <span>ZERO AI IN MATH</span>
            <strong>{breakpointText(contrast.currentBreakingMau)} vs. {breakpointText(contrast.popularBreakingMau)}</strong>
          </div>
        </div>
      </section>
      <section className="preset-section" id="presets" aria-labelledby="preset-heading">
        <div className="section-heading">
          <h2 id="preset-heading">Explore a preset</h2>
        </div>
        <div className="preset-list">
          {PRESET_IDS.map((id) => {
            const { label, detail, icon: Icon } = presetCards[id];
            return (
              <Link key={id} href={`/b/${id}`} className="preset-card">
                <span className="preset-icon" aria-hidden><Icon size={17} /></span>
                <span className="preset-copy"><strong>{label}</strong><span>{detail}</span></span>
                <ArrowUpRight className="preset-arrow" size={15} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
