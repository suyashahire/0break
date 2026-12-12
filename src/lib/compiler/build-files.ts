import {
  LAYER_LABELS, MODE_LABELS, OVERAGE_LABELS, STATUS_LABELS, breakpointText, costFormat, failureReason, numberFormat,
} from "../../components/canvas/presentation";
import { PROVIDERS } from "../registry/providers";
import { SIMULATION_MODES, simulate, type SimulationResult } from "../simulator/simulate";
import { buildGrowthLadder, compareAgainstPopularDefault, diagnoseBottleneckShape } from "../solver/diagnosis";
import { recommendSwaps } from "../solver/swaps";
import { deriveWiringRules } from "../solver/wiring";
import { DEFAULT_SIMULATION_ASSUMPTIONS, type SimulationAssumptions, type StackSelection, type WorkloadSpec } from "../workload";
import { buildCircuitBreakerFile, buildDockerCompose } from "./circuit-breaker";
import { providerEnv } from "./provider-setup";
import { databaseSchema } from "./schema";

export interface StarterPackInput {
  spec: WorkloadSpec;
  selection: StackSelection;
  simulation: SimulationResult;
  assumptions?: Partial<SimulationAssumptions>;
}

export interface StarterPackFile {
  path: string;
  content: string;
}

function markdownText(value: string) {
  return value.replace(/\s+/g, " ").trim()
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/[\\`*_{}[\]()#+!|~-]/g, "\\$&");
}

function sortedValues(value: object) {
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

export function buildStarterPack({ spec, selection, simulation, assumptions }: StarterPackInput) {
  const title = markdownText(spec.projectName) || "Untitled project";
  const slug = spec.slugSuggestion.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 72).replace(/^-|-$/g, "") || "project";
  const { mau, mode, nodes, monthlyCostEstimateUsd, knownMonthlyCostLowerBoundUsd } = simulation;
  const stack = nodes.map(({ providerId, layers }) =>
    `- ${layers.map((layer) => LAYER_LABELS[layer]).join(", ")} — ${PROVIDERS[providerId].name} (\`${providerId}\`)`,
  );
  const warnings = nodes.map((node) => {
    const provider = PROVIDERS[node.providerId];
    const notes = [...new Set([provider.caveat, node.inactivityWarning, ...node.policyViolations.map((violation) =>
      violation === "commercial_use" ? "Commercial use is restricted on this tier." : "This tier requires a credit card.",
    )].filter(Boolean))];
    return `- ${provider.name} — ${OVERAGE_LABELS[node.overageBehavior]}. ${notes.join(" ")} [Provider limits](${provider.sourceUrl})`;
  });
  const activeNodes = nodes.map((node) =>
    `| ${PROVIDERS[node.providerId].name} | ${STATUS_LABELS[node.status]} | ${breakpointText(node.breakingMau)} | ${failureReason(node)} | ${node.storageBreakMonth ?? "—"} |`,
  );
  const modes = SIMULATION_MODES.map((item) => {
    const result = item === mode ? simulation : simulate(selection, spec, mau, item, assumptions);
    const first = result.firstNodeToBreak;
    return `| ${MODE_LABELS[item]} | ${first ? PROVIDERS[first.providerId].name : "No modeled bottleneck"} | ${first ? breakpointText(first.breakingMau) : "Beyond modeled range"} |`;
  });
  const cost = monthlyCostEstimateUsd !== null ? costFormat.format(monthlyCostEstimateUsd)
    : knownMonthlyCostLowerBoundUsd > 0 ? `At least ${costFormat.format(knownMonthlyCostLowerBoundUsd)}` : "Unknown";
  const swap = recommendSwaps(selection, spec, mau, mode, assumptions)[0];
  const migration = swap
    ? `Consider ${PROVIDERS[swap.to].name} for ${LAYER_LABELS[swap.layer].toLowerCase()} in place of ${PROVIDERS[swap.from].name}. The modeled first break moves from ${breakpointText(swap.previousBreakingMau)} to ${breakpointText(swap.breakingMau)}. Check data portability and validate the replacement before switching.`
    : "Re-run the simulation when your workload changes. Plan capacity for the first modeled bottleneck and check current provider limits before migrating.";
  const { hardestBottleneckTitle, hardestBottleneckExplanation, hiddenTrapWarning } = spec.killShotCritique;
  const critique = [hardestBottleneckTitle, hardestBottleneckExplanation, hiddenTrapWarning].map(markdownText).filter(Boolean);
  const env = providerEnv(selection);
  const schema = databaseSchema(selection.database);
  const circuitBreaker = buildCircuitBreakerFile(simulation);
  const dockerCompose = buildDockerCompose(selection);
  const shape = diagnoseBottleneckShape(spec);
  const popularComparison = compareAgainstPopularDefault(selection, spec, mode, assumptions);
  const wiringRules = deriveWiringRules(selection, spec, assumptions);
  const growthLadder = buildGrowthLadder(selection, spec, mode, assumptions);
  const wiringLines = wiringRules.map((item) => `- **${item.pairLabel}:** ${item.rule}`);
  const ladderLines = growthLadder.map((stage) =>
    `- **Stage ${stage.stage} — ${stage.title}:** ${stage.headline}. ${stage.detail}`,
  );
  const architecture = [
    `# ${title} architecture`,
    `**Active scenario** · ${MODE_LABELS[mode]} at ${numberFormat.format(mau)} MAU · Modeled monthly cost ${cost}`,
    `**Dominant bottleneck shape** · ${shape.label} — ${shape.summary}`,
    `**Popular default check** · ${popularComparison.summary}`,
    `**Project constraints** · ${spec.stackPreference} stack preference · ${spec.budgetMode} budget · ${spec.useMode} use · Card ${spec.noCreditCard ? "unavailable" : "allowed"}`,
    "## Selected stack", stack.join("\n") || "No providers selected.",
    "## Deterministic wiring rules", wiringLines.join("\n"),
    "## 3-stage growth ladder", ladderLines.join("\n"),
    "## Break points by mode", ["| Mode | First to break | Breaking MAU |", "| --- | --- | --- |", ...modes].join("\n"),
    "## Active-mode provider results", ["| Provider | Status | Breaking MAU | Limiting factor | Storage break month |", "| --- | --- | --- | --- | --- |", ...activeNodes].join("\n"),
    "## Provider constraints", warnings.join("\n") || "No providers selected.",
    "## Migration path", migration,
  ];
  if (critique.length) architecture.push("## Kill-shot critique", ...critique);
  architecture.push("## Simulation inputs", "```json\n" + JSON.stringify({
    activeMau: mau,
    capabilities: sortedValues(spec.capabilities),
    workload: sortedValues(spec.workload),
    assumptions: sortedValues({ ...DEFAULT_SIMULATION_ASSUMPTIONS, ...assumptions }),
  }, null, 2) + "\n```");

  const rules = [
    "Follow the provider assignments in `ARCHITECTURE.md`.",
    "Keep credentials server-side and use `.env.example` to identify the required settings.",
    "Retest the modeled break points after changing traffic, payloads, providers, or deployment settings.",
    "Ask before upgrading a provider plan or introducing a metered service.",
  ];
  const readmePaths = [
    "ARCHITECTURE.md", "AGENTS.md", "CLAUDE.md", ".cursor/rules/0break-stack.mdc", ".env.example", "0break.limits.ts",
  ];
  if (schema) readmePaths.push(schema.path);
  if (dockerCompose) readmePaths.push("docker-compose.yml");
  const setup = [
    "1. Review `ARCHITECTURE.md` for the selected stack and its first breaking point.",
    env.length ? "2. Copy `.env.example` to your local environment file and fill the values from the selected providers."
      : "2. Review `.env.example` when adding credentials for new services.",
    `3. ${schema?.setup ?? "The current stack has no database layer. Add one if the application needs persistent records."}`,
    "4. Import `shouldShedLoad` from `0break.limits.ts` to shed non-critical traffic at 70% of your free-tier ceilings.",
  ];
  if (selection.file_storage === "cloudflare-r2") setup.push("5. Create an R2 bucket and use the supplied R2 variables to configure its S3-compatible client.");
  if (selection.file_storage === "upstash-blob") setup.push("5. Create an Upstash Blob bucket and configure its client with `UPSTASH_BLOB_TOKEN`.");

  const files: StarterPackFile[] = [
    { path: "ARCHITECTURE.md", content: architecture.join("\n\n") + "\n" },
    {
      path: "AGENTS.md",
      content: [
        "# Agent instructions",
        "## Bottleneck profile",
        `- **${shape.label}:** ${shape.summary}`,
        "## Selected stack",
        ...stack,
        "## Architecture wiring rules",
        ...wiringLines,
        "## Growth & upgrade triggers",
        ...ladderLines,
        "## Guardrails",
        ...rules.map((rule) => `- ${rule}`),
        "## Provider constraints",
        ...warnings,
        "",
      ].join("\n"),
    },
    { path: "CLAUDE.md", content: "# Claude Code instructions\n\n@AGENTS.md\n\nRead `ARCHITECTURE.md` for the live provider selection, wiring rules, and modeled break points.\n" },
    {
      path: ".cursor/rules/0break-stack.mdc",
      content: [
        "---",
        "description: Keep changes aligned with the exported 0break architecture and wiring rules",
        "alwaysApply: true",
        "---",
        "",
        "# 0break stack",
        "",
        ...stack,
        "",
        "## Enforced wiring rules",
        ...wiringLines,
        "",
        "## Guardrails",
        ...rules.map((rule) => `- ${rule}`),
        "",
      ].join("\n"),
    },
    { path: ".env.example", content: ["# Environment settings for the selected providers", ...env.map((name) => `${name}=`), ""].join("\n") },
    { path: "0break.limits.ts", content: circuitBreaker },
    { path: "README.md", content: [`# ${title} starter pack`, "", "## Setup", ...setup, "", "## Selected stack", ...stack, "", "## Free-tier warnings", ...warnings, "", "## Files", ...readmePaths.map((path) => `- \`${path}\``), ""].join("\n") },
  ];
  if (schema) files.push({ path: schema.path, content: schema.content });
  if (dockerCompose) files.push({ path: "docker-compose.yml", content: dockerCompose });
  return { filename: `${slug}-0break-starter.zip`, files };
}
