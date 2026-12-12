import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { PROVIDERS } from "../registry/providers";
import type { ProviderId } from "../registry/types";
import { MCP_TOOLS, callMcpTool } from "./tools";
import type { RepoFileInput } from "../mri/scan";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".open-next",
  ".wrangler",
  "dist",
  "build",
  "coverage",
  "cli",
  "tests",
  "__tests__",
]);

const SCANNABLE_FILENAMES = new Set([
  "package.json",
  ".env.example",
  ".env.local.example",
  "wrangler.jsonc",
  "wrangler.toml",
]);

const SCANNABLE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

function collectRepoFiles(rootDir: string, maxFiles = 200): RepoFileInput[] {
  const collected: RepoFileInput[] = [];

  function walk(dir: string) {
    if (collected.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (collected.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = path.extname(entry.name);
      if (!SCANNABLE_FILENAMES.has(entry.name) && !SCANNABLE_EXTENSIONS.has(ext)) continue;

      const fullPath = path.join(dir, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > 150_000) continue;
        const content = fs.readFileSync(fullPath, "utf8");
        const relativePath = path.relative(rootDir, fullPath).split(path.sep).join("/");
        collected.push({ path: relativePath, content });
      } catch {
        // Ignore unreadable files during best-effort CLI scan.
      }
    }
  }

  walk(rootDir);
  return collected;
}

function runScanCommand(targetArg: string | undefined, asJson: boolean) {
  const targetDir = path.resolve(process.cwd(), targetArg ?? ".");
  if (!fs.existsSync(targetDir)) {
    console.error(`Directory not found: ${targetDir}`);
    process.exit(1);
  }

  const files = collectRepoFiles(targetDir);
  const result = callMcpTool("scan_local_repo", {
    files,
    projectName: path.basename(targetDir),
  });

  if (!result.ok) {
    console.error(result.error);
    process.exit(1);
  }

  if (asJson) {
    console.log(JSON.stringify(result.data, null, 2));
    return;
  }

  const data = result.data as {
    projectName: string;
    filesScanned: number;
    detectedProviders: string[];
    findings: Array<{ severity: string; file: string; line: number; message: string; impact: string }>;
    breakingMau: number | null;
    firstNodeToBreak: { providerId: ProviderId; breakingMeter: string | null; breakingMau: number | null } | null;
    workspaceUrlHash: string;
  };

  console.log(`0break Repo MRI — ${data.projectName} (${data.filesScanned} files scanned)`);
  console.log(
    `Detected providers: ${data.detectedProviders.length > 0 ? data.detectedProviders.join(", ") : "None (using baseline defaults)"}`,
  );
  if (data.firstNodeToBreak && data.firstNodeToBreak.breakingMau !== null) {
    const providerName = PROVIDERS[data.firstNodeToBreak.providerId]?.name ?? data.firstNodeToBreak.providerId;
    const meterLabel = data.firstNodeToBreak.breakingMeter ?? "ToS / capacity";
    console.log(
      `First breaking point: ${providerName} (${meterLabel}) at ${data.firstNodeToBreak.breakingMau.toLocaleString("en-US")} MAU`,
    );
  } else {
    console.log("First breaking point: Survives > 1,000,000 MAU");
  }
  console.log(`Footguns found: ${data.findings.length}`);
  for (const finding of data.findings.slice(0, 12)) {
    console.log(`  [${finding.severity}] ${finding.file}:${finding.line} — ${finding.message}`);
    console.log(`    Impact: ${finding.impact}`);
  }
  console.log(`Open in canvas: https://0break.dev/manual#${data.workspaceUrlHash}`);
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function writeJsonRpc(payload: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function runMcpServer() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg: JsonRpcRequest;
    try {
      msg = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      writeJsonRpc({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }

    const id = msg.id ?? null;
    const method = msg.method ?? "";

    if (method === "notifications/initialized") {
      return;
    }

    if (method === "initialize") {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "0break-mcp", version: "0.1.0" },
        },
      });
      return;
    }

    if (method === "ping") {
      writeJsonRpc({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      });
      return;
    }

    if (method === "tools/call") {
      const params = msg.params ?? {};
      const toolName = typeof params.name === "string" ? params.name : "";
      const toolArgs = (params.arguments && typeof params.arguments === "object"
        ? params.arguments
        : {}) as Record<string, unknown>;
      const result = callMcpTool(toolName, toolArgs);

      if (!result.ok) {
        writeJsonRpc({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: result.error }],
          },
        });
        return;
      }

      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }],
        },
      });
      return;
    }

    if (id !== null) {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  });
}

function main() {
  const args = process.argv.slice(2);
  const command = args[0] ?? "help";
  const asJson = args.includes("--json");

  if (command === "scan") {
    const target = args.find((arg, index) => index > 0 && !arg.startsWith("-"));
    runScanCommand(target, asJson);
    return;
  }

  if (command === "mcp") {
    runMcpServer();
    return;
  }

  console.log("Usage:");
  console.log("  0break scan [dir] [--json]   Scan a local repo and calculate breaking MAU");
  console.log("  0break mcp                   Start stdio MCP JSON-RPC 2.0 server");
}

main();
