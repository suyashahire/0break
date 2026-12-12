"use client";

import { Copy, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { PROVIDERS } from "@/lib/registry/providers";
import {
  SLEEP_TEST_SCENARIO_META, SLEEP_TEST_SCENARIOS, simulateSleepTest, type SleepTestResult, type SleepTestScenarioId,
} from "@/lib/simulator/sleep-test";
import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "@/lib/workload";
import { costFormat, meterLabel, numberFormat } from "./presentation";

interface SleepTestPanelProps {
  selection: StackSelection;
  spec: WorkloadSpec;
  assumptions?: Partial<SimulationAssumptions>;
}

function formatNightTime(offsetMinutes: number): string {
  const clamped = Math.max(0, Math.min(480, offsetMinutes));
  const totalMinutes = clamped;
  const hour24 = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 === 0 ? 12 : hour24 > 12 ? hour24 - 12 : hour24;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

async function renderReceiptPngBlob(result: SleepTestResult, projectName: string): Promise<Blob> {
  const width = 920;
  const lineCount = Math.max(4, result.nodes.length);
  const height = 430 + lineCount * 36;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");

  ctx.scale(scale, scale);
  ctx.fillStyle = "#131613";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#343d31";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, width - 36, height - 36);

  ctx.fillStyle = "#c7f680";
  ctx.font = "700 13px monospace";
  ctx.fillText("0BREAK · OVERNIGHT HORROR RECEIPT", 42, 56);

  ctx.fillStyle = "#edf1e9";
  ctx.font = "700 28px sans-serif";
  ctx.fillText(projectName.slice(0, 44), 42, 92);

  ctx.fillStyle = "#a8b3a3";
  ctx.font = "400 14px monospace";
  ctx.fillText(
    `${result.scenario.label} · ${result.durationHours}h · ${numberFormat.format(result.simulatedRequests)} hits · ${numberFormat.format(result.simulatedEgressGb)} GB egress`,
    42,
    120,
  );

  // Left card: Hard-Stop Stack
  ctx.fillStyle = "#191d18";
  ctx.fillRect(42, 148, 405, 165);
  ctx.strokeStyle = "#4f6145";
  ctx.strokeRect(42, 148, 405, 165);

  ctx.fillStyle = "#c7f680";
  ctx.font = "700 12px monospace";
  ctx.fillText("HARD-STOP FREE STACK", 62, 178);
  ctx.fillStyle = "#edf1e9";
  ctx.font = "700 34px monospace";
  ctx.fillText(costFormat.format(result.hardStopOutcome.totalBillUsd), 62, 224);
  ctx.fillStyle = "#a8b3a3";
  ctx.font = "400 14px sans-serif";
  const stopText = result.hardStopOutcome.wentDownAtMinutes !== null
    ? `Went offline at ${formatNightTime(result.hardStopOutcome.wentDownAtMinutes)} (${PROVIDERS[result.hardStopOutcome.firstFailedProviderId!].name})`
    : "Stayed online within free ceilings";
  ctx.fillText(stopText.slice(0, 46), 62, 260);
  ctx.fillText(result.actualStackBillUsd > 0 ? `Your surprise_bill layers added ${costFormat.format(result.actualStackBillUsd)}` : "Zero credit-card risk", 62, 286);

  // Right card: Uncapped Paid Counterfactual
  ctx.fillStyle = "#2b201e";
  ctx.fillRect(473, 148, 405, 165);
  ctx.strokeStyle = "#784740";
  ctx.strokeRect(473, 148, 405, 165);

  ctx.fillStyle = "#f69f96";
  ctx.font = "700 12px monospace";
  ctx.fillText("UNCAPPED PAY-AS-YOU-GO COUNTERFACTUAL", 493, 178);
  ctx.fillStyle = "#f69f96";
  ctx.font = "700 34px monospace";
  ctx.fillText(costFormat.format(result.uncappedOutcome.knownTotalBillUsd), 493, 224);
  ctx.fillStyle = "#edf1e9";
  ctx.font = "400 14px sans-serif";
  ctx.fillText("App stayed online all 8 hours", 493, 260);
  ctx.fillStyle = "#a8b3a3";
  ctx.fillText(result.uncappedOutcome.allCostsKnown ? "Verified provider overage rates" : "Includes unpriced enterprise tiers", 493, 286);

  // Itemized lines
  ctx.fillStyle = "#a8b3a3";
  ctx.font = "700 12px monospace";
  ctx.fillText("ITEMIZED OVERNIGHT BREAKDOWN", 42, 352);

  let y = 384;
  for (const node of result.nodes) {
    const provider = PROVIDERS[node.providerId];
    ctx.fillStyle = "#edf1e9";
    ctx.font = "600 14px sans-serif";
    ctx.fillText(provider.name, 42, y);

    ctx.fillStyle = "#a8b3a3";
    ctx.font = "400 13px monospace";
    const outcome = node.wentDownAtMinutes !== null
      ? `Stopped at ${formatNightTime(node.wentDownAtMinutes)} (${meterLabel(node.limitingMeter)})`
      : node.freeTierBillUsd > 0
        ? `Free-tier surprise bill: ${costFormat.format(node.freeTierBillUsd)}`
        : "Within free limits";
    ctx.fillText(outcome, 270, y);

    ctx.fillStyle = "#f4ce80";
    ctx.fillText(
      node.uncappedPaidEstimate ? `Uncapped: ${costFormat.format(node.uncappedPaidEstimate.totalMonthlyUsd)}` : "Custom tier",
      690,
      y,
    );
    y += 34;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode PNG."));
    }, "image/png");
  });
}

export function SleepTestPanel({ selection, spec, assumptions }: SleepTestPanelProps) {
  const [scenarioId, setScenarioId] = useState<SleepTestScenarioId>("media_scraper");
  const [statusMessage, setStatusMessage] = useState("");
  const result = useMemo(
    () => simulateSleepTest(selection, spec, scenarioId, assumptions),
    [selection, spec, scenarioId, assumptions],
  );

  async function copyImage() {
    setStatusMessage("");
    try {
      const blob = await renderReceiptPngBlob(result, spec.projectName);
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Clipboard image copy unsupported");
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setStatusMessage("Receipt image copied to clipboard.");
    } catch {
      setStatusMessage("Clipboard image copy isn’t supported in this browser. Use Download PNG instead.");
    }
  }

  async function downloadPng() {
    setStatusMessage("");
    try {
      const blob = await renderReceiptPngBlob(result, spec.projectName);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${spec.slugSuggestion}-overnight-receipt.png`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setStatusMessage("Receipt PNG downloaded.");
    } catch {
      setStatusMessage("Could not export receipt PNG.");
    }
  }

  return (
    <section className="sleep-test-panel" aria-label="Overnight sleep test">
      <div className="traffic-controls">
        <fieldset className="mode-selector">
          <legend>8-hour unattended nightmare</legend>
          <div>
            {SLEEP_TEST_SCENARIOS.map((id) => (
              <label key={id}>
                <input type="radio" name="sleep-scenario" checked={scenarioId === id} onChange={() => setScenarioId(id)} />
                <span>{SLEEP_TEST_SCENARIO_META[id].label}</span>
              </label>
            ))}
          </div>
          <p className="chaos-summary">{result.scenario.summary}</p>
        </fieldset>
        <div className="sleep-actions">
          <div className="sleep-telemetry">
            <span><strong>{numberFormat.format(result.simulatedRequests)}</strong> hits in 8h</span>
            <span><strong>{numberFormat.format(result.simulatedEgressGb)} GB</strong> egress</span>
          </div>
          <div className="intake-buttons">
            <button type="button" className="button button-outline" onClick={() => { void copyImage(); }}>
              <Copy size={15} aria-hidden="true" /> Copy receipt image
            </button>
            <button type="button" className="button button-primary" onClick={() => { void downloadPng(); }}>
              <Download size={15} aria-hidden="true" /> Download PNG
            </button>
          </div>
          {statusMessage && <p className="sleep-feedback" role="status">{statusMessage}</p>}
        </div>
      </div>

      <div className="receipt-grid">
        <article className="receipt-card receipt-safe">
          <div className="receipt-card-top">
            <span className="eyebrow">Hard-stop free stack</span>
            <span className="status status-ok">
              <i />
              {result.hardStopOutcome.wentDownAtMinutes !== null
                ? `OFFLINE · ${formatNightTime(result.hardStopOutcome.wentDownAtMinutes)}`
                : "SURVIVED 8H"}
            </span>
          </div>
          <strong className="receipt-total">{costFormat.format(result.hardStopOutcome.totalBillUsd)}</strong>
          <div className="receipt-divider" aria-hidden="true" />
          <p>
            {result.hardStopOutcome.wentDownAtMinutes !== null
              ? `App went offline at ${formatNightTime(result.hardStopOutcome.wentDownAtMinutes)} (${PROVIDERS[result.hardStopOutcome.firstFailedProviderId!].name} hit ${meterLabel(result.hardStopOutcome.limitingMeter)}).`
              : "Every hard-stop layer stayed within its 8-hour free ceiling."}
          </p>
          {result.actualStackBillUsd > 0 && (
            <p className="receipt-alert">
              Warning: your selected pay-as-you-go layers still accrued <strong>{costFormat.format(result.actualStackBillUsd)}</strong> before stopping.
            </p>
          )}
        </article>

        <article className="receipt-card receipt-shock">
          <div className="receipt-card-top">
            <span className="eyebrow">Uncapped paid counterfactual</span>
            <span className="status status-broken"><i />ONLINE ALL NIGHT</span>
          </div>
          <strong className="receipt-total">{costFormat.format(result.uncappedOutcome.knownTotalBillUsd)}</strong>
          <div className="receipt-divider" aria-hidden="true" />
          <p>
            App stayed online for all 8 hours. {result.uncappedOutcome.allCostsKnown
              ? "Calculated strictly from verified provider overage rates."
              : "Additional enterprise-only tiers have no public per-unit rate."}
          </p>
        </article>
      </div>

      <div className="side-panel receipt-table-panel">
        <h3>Itemized morning-after ledger</h3>
        <div className="receipt-ledger">
          {result.nodes.map((node) => {
            const provider = PROVIDERS[node.providerId];
            return (
              <div key={node.providerId} className="receipt-row">
                <div>
                  <strong>{provider.name}</strong>
                  <span>
                    {node.wentDownAtMinutes !== null
                      ? `Stopped at ${formatNightTime(node.wentDownAtMinutes)} · ${meterLabel(node.limitingMeter)}`
                      : node.freeTierBillUsd > 0
                        ? `Stayed online · ${costFormat.format(node.freeTierBillUsd)} free-tier overage`
                        : "Survived 8h window"}
                  </span>
                </div>
                <div className="receipt-row-costs">
                  <span>Free: <b>{costFormat.format(node.freeTierBillUsd)}</b></span>
                  <span>
                    Uncapped: <b>{node.uncappedPaidEstimate ? costFormat.format(node.uncappedPaidEstimate.totalMonthlyUsd) : "Custom"}</b>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
