import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROVIDERS_FILE = resolve("src/lib/registry/providers.ts");
const SNAPSHOT_FILE = resolve(".github/radar-snapshots.json");

function extractSourceUrls() {
  const source = readFileSync(PROVIDERS_FILE, "utf8");
  const matches = [...source.matchAll(/sourceUrl:\s*"(https:\/\/[^"]+)"/g)];
  return [...new Set(matches.map((match) => match[1]))].sort();
}

function normalizeText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function main() {
  const urls = extractSourceUrls();
  const previous = existsSync(SNAPSHOT_FILE)
    ? JSON.parse(readFileSync(SNAPSHOT_FILE, "utf8"))
    : {};
  const next = { ...previous };
  const changed = [];

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "0break-radar-watcher/1.0" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) continue;
      const normalized = normalizeText(await response.text());
      const digest = createHash("sha256").update(normalized).digest("hex");
      if (previous[url] && previous[url] !== digest) {
        changed.push(url);
      }
      next[url] = digest;
    } catch {
      // Skip transient network failures without breaking scheduled runs.
    }
  }

  writeFileSync(SNAPSHOT_FILE, JSON.stringify(next, null, 2) + "\n");
  if (changed.length > 0) {
    console.log("Changed provider documentation URLs:");
    for (const url of changed) console.log(`- ${url}`);
  } else {
    console.log(`Checked ${urls.length} provider documentation URLs with no detected changes.`);
  }
}

await main();
