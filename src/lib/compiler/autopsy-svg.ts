import { breakpointText, failureReason } from "../../components/canvas/presentation";
import { PROVIDERS } from "../registry/providers";
import type { SimulationResult } from "../simulator/simulate";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderAutopsySvg(title: string, simulation: SimulationResult | null): string {
  const safeTitle = escapeXml(title.slice(0, 48) || "0break Blueprint");
  const first = simulation?.firstNodeToBreak ?? null;
  const breakLabel = first ? escapeXml(breakpointText(first.breakingMau)) : "Beyond range";
  const providerLabel = first ? escapeXml(PROVIDERS[first.providerId].name) : "No modeled bottleneck";
  const reasonLabel = first ? escapeXml(failureReason(first).slice(0, 72)) : "Run a stress test on 0break";
  const stackBadges = simulation
    ? simulation.nodes.slice(0, 5).map((node) => escapeXml(PROVIDERS[node.providerId].name)).join("  ·  ")
    : "Deterministic free-tier simulator";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#131613"/>
  <rect x="36" y="36" width="1128" height="558" rx="20" fill="#191d18" stroke="#343d31" stroke-width="2"/>
  <text x="84" y="108" fill="#c7f680" font-family="ui-monospace, SFMono-Regular, monospace" font-size="24" font-weight="700" letter-spacing="3">0BREAK · ARCHITECTURE AUTOPSY</text>
  <text x="84" y="196" fill="#edf1e9" font-family="system-ui, -apple-system, sans-serif" font-size="54" font-weight="800">${safeTitle}</text>
  <text x="84" y="252" fill="#a8b3a3" font-family="ui-monospace, SFMono-Regular, monospace" font-size="22">${stackBadges}</text>
  <rect x="84" y="308" width="1032" height="196" rx="14" fill="#222820" stroke="#784740" stroke-width="2"/>
  <text x="120" y="356" fill="#a8b3a3" font-family="ui-monospace, SFMono-Regular, monospace" font-size="20" letter-spacing="2">FIRST TO BREAK</text>
  <text x="120" y="422" fill="#f69f96" font-family="ui-monospace, SFMono-Regular, monospace" font-size="52" font-weight="800">${breakLabel}</text>
  <text x="120" y="472" fill="#edf1e9" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="600">${providerLabel} — ${reasonLabel}</text>
  <text x="84" y="556" fill="#a8b3a3" font-family="ui-monospace, SFMono-Regular, monospace" font-size="20">Zero AI in math · Verified free-tier limits</text>
</svg>
`;
}
