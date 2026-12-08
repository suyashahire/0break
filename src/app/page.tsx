import Link from "next/link";
import { ArrowUpRight, Bot, Building2, Image, Radio, Timer, type LucideIcon } from "lucide-react";
import { IntakeForm } from "@/components/intake/intake-form";
import { breakpointText, ratioFormat } from "@/components/canvas/presentation";
import { PRESET_IDS, PRESETS, type PresetId } from "@/lib/presets";
import { PROVIDERS } from "@/lib/registry/providers";
import { simulate } from "@/lib/simulator/simulate";

const presetCards: Record<PresetId, { label: string; detail: string; icon: LucideIcon }> = {
  "image-marketplace": { label: "Image marketplace", detail: "File storage and bandwidth", icon: Image },
  "b2b-micro-saas": { label: "B2B micro-SaaS", detail: "Commercial-use restrictions", icon: Building2 },
  "ai-chat-wrapper": { label: "AI study copilot", detail: "CPU and rate limits", icon: Bot },
  "hackathon-demo": { label: "Hackathon demo", detail: "Idle pauses and cold starts", icon: Timer },
};

export default function Home() {
  const sample = PRESETS["image-marketplace"];
  const preview = simulate(sample.selection, sample.spec, 500, "egress");
  const first = preview.firstNodeToBreak;

  return (
    <main className="home content-width">
      <section className="hero">
        <div className="hero-copy">
          <h1>Find where your<br className="hero-break" /> stack <em>breaks.</em></h1>
          <p>Stress-test your architecture against free-tier limits before you write a line of code.</p>
          <IntakeForm />
        </div>
        <div className="hero-preview" aria-label="Image marketplace simulation preview">
          <div className="preview-top"><span><span className="signal-dot" /> SIMULATION PREVIEW</span><span>EGRESS</span></div>
          <div className="preview-body">
            <div className="preview-request">
              <div className="preview-symbol" aria-hidden><Radio size={18} /></div>
              <div><span>Application</span><strong>Image marketplace</strong></div>
            </div>
            <div className="preview-connector" aria-hidden />
            {first && (
              <div className="preview-result">
                <div className="preview-card-title">
                  <div><span>First to break</span><strong>{PROVIDERS[first.providerId].name}</strong></div>
                  <span className="status status-broken"><i /> Broken</span>
                </div>
                <progress value={Math.min(first.ratio, 1)} max={1} aria-label="Shared egress utilization" />
                <div className="preview-metric"><span>Shared egress</span><span>{ratioFormat.format(first.ratio)}</span></div>
              </div>
            )}
          </div>
          {first && <div className="preview-footer"><span>BREAKING POINT</span><strong>{breakpointText(first.breakingMau)}</strong></div>}
        </div>
      </section>
      <section className="preset-section" id="presets" aria-labelledby="preset-heading">
        <div className="section-heading">
          <h2 id="preset-heading">Explore a preset</h2>
          <Link href="/manual">Skip AI — Build manually <ArrowUpRight size={14} aria-hidden="true" /></Link>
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
