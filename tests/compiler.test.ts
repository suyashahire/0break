import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildStarterPack, type StarterPackInput } from "../src/lib/compiler/build-files";
import { zipStarterPack } from "../src/lib/compiler/zip";
import { PRESETS } from "../src/lib/presets";
import { PROVIDERS } from "../src/lib/registry/providers";
import { SIMULATION_MODES, simulate } from "../src/lib/simulator/simulate";
import type { StackSelection } from "../src/lib/workload";

const { spec, selection } = PRESETS["image-marketplace"];

function snapshot(stack: StackSelection, mau = 2_500, mode: StarterPackInput["simulation"]["mode"] = "egress"): StarterPackInput {
  const assumptions = { mediaUploadsPerUser: 2 };
  return { selection: stack, spec, assumptions, simulation: simulate(stack, spec, mau, mode, assumptions) };
}

function filesFor(stack: StackSelection) {
  return Object.fromEntries(buildStarterPack(snapshot(stack)).files.map(({ path, content }) => [path, content]));
}

describe("starter pack compiler", () => {
  it("switches the schema, provider instructions, and credentials between Neon and MongoDB Atlas", () => {
    const postgres = filesFor({ ...selection, database: "neon-free" });
    const mongo = filesFor({ ...selection, database: "mongodb-atlas-m0" });

    expect(postgres["schema.sql"]).toContain("CREATE TABLE IF NOT EXISTS records");
    expect(postgres["models/schema.ts"]).toBeUndefined();
    expect(postgres["docker-compose.yml"]).toContain("postgres:16-alpine");
    expect(postgres["docker-compose.yml"]).not.toContain("mongo:7");
    expect(postgres["README.md"]).toContain("psql");
    expect(postgres[".env.example"]).toContain("DATABASE_URL=\n");
    expect(postgres[".env.example"]).not.toContain("MONGODB_URI");

    expect(mongo["models/schema.ts"]).toContain('from "mongoose"');
    expect(mongo["schema.sql"]).toBeUndefined();
    expect(mongo["docker-compose.yml"]).toContain("mongo:7");
    expect(mongo["0break.limits.ts"]).toContain("shouldShedLoad");
    expect(mongo["0break.limits.ts"]).toContain('"dailyRequests": 70000');
    expect(mongo["README.md"]).toContain("RecordModel");
    expect(mongo[".env.example"]).toContain("MONGODB_URI=\n");
    expect(mongo[".env.example"]).not.toContain("DATABASE_URL");
    expect(postgres["AGENTS.md"]).toContain("Architecture wiring rules");
    expect(postgres["AGENTS.md"]).toContain("Growth & upgrade triggers");
    expect(postgres[".cursor/rules/0break-stack.mdc"]).toContain("Enforced wiring rules");
    expect(postgres["ARCHITECTURE.md"]).toContain("Dominant bottleneck shape");
    for (const path of ["AGENTS.md", ".cursor/rules/0break-stack.mdc"]) {
      expect(postgres[path]).toContain("Neon Free");
      expect(mongo[path]).toContain("MongoDB Atlas M0");
      expect(mongo[path]).not.toContain("Neon Free");
    }
  });

  it("switches storage setup from R2 to Upstash Blob and keeps other layer settings", () => {
    const stack = { ...selection, database: "neon-free" } as const;
    const r2 = filesFor({ ...stack, file_storage: "cloudflare-r2" });
    const blob = filesFor({ ...stack, file_storage: "upstash-blob" });

    expect(r2[".env.example"]).toContain("R2_SECRET_ACCESS_KEY=\n");
    expect(r2[".env.example"]).not.toContain("UPSTASH_BLOB_TOKEN");
    expect(blob[".env.example"]).toContain("UPSTASH_BLOB_TOKEN=\n");
    expect(blob[".env.example"]).not.toContain("R2_");
    expect(blob[".env.example"]).toContain("DATABASE_URL=\n");
    expect(blob[".env.example"].split("\n").filter((line) => line.includes("="))).toEqual([
      "DATABASE_URL=", "SUPABASE_PUBLISHABLE_KEY=", "SUPABASE_URL=", "UPSTASH_BLOB_TOKEN=",
    ]);
    expect(r2["README.md"]).toContain("S3-compatible client");
    expect(blob["README.md"]).not.toContain("S3-compatible client");
    expect(blob[".cursor/rules/0break-stack.mdc"]).toContain("Upstash Blob");
  });

  it("deduplicates Supabase credentials across roles and omits the schema for a database-free stack", () => {
    const supabase = filesFor({ auth: "supabase-free", file_storage: "supabase-free" });
    expect(supabase[".env.example"].match(/^SUPABASE_URL=$/gm)).toHaveLength(1);
    expect(supabase[".env.example"]).not.toContain("DATABASE_URL");
    expect(supabase["schema.sql"]).toBeUndefined();
    expect(supabase["models/schema.ts"]).toBeUndefined();
    expect(supabase["docker-compose.yml"]).toBeUndefined();
    expect(supabase["README.md"]).toContain("no database layer");

    const cached = filesFor({ database: "neon-free", cache: "upstash-redis" });
    expect(cached["docker-compose.yml"]).toContain("redis:7-alpine");
    expect(cached["0break.limits.ts"]).toContain('"cacheCommands": 350000');
  });

  it("reports the live scenario and matches the engine's first break in all four modes", () => {
    const state = snapshot({ ...selection, file_storage: "upstash-blob" }, 7_321, "storage_creep");
    const report = buildStarterPack(state).files.find(({ path }) => path === "ARCHITECTURE.md")?.content;
    expect(report).toContain("12-month creep at 7,321 MAU");
    expect(report).toContain('"mediaUploadsPerUser": 2');
    const labels = ["Steady", "Viral spike", "12-month creep", "Egress"];
    for (const [index, mode] of SIMULATION_MODES.entries()) {
      const first = simulate(state.selection, state.spec, state.simulation.mau, mode, state.assumptions).firstNodeToBreak;
      const provider = first ? PROVIDERS[first.providerId].name : "No modeled bottleneck";
      const limit = first?.breakingMau != null ? `${first.breakingMau.toLocaleString("en-US")} MAU` : "Beyond modeled range";
      expect(report).toContain(`| ${labels[index]} | ${provider} | ${limit} |`);
    }
  });

  it("keeps a policy failure at zero users distinct from a break beyond the modeled range", () => {
    const preset = PRESETS["b2b-micro-saas"];
    const simulation = simulate(preset.selection, preset.spec, 100, "steady");
    const report = buildStarterPack({ ...preset, simulation }).files.find(({ path }) => path === "ARCHITECTURE.md")?.content;
    expect(report).toContain("| Steady | Vercel Hobby | 0 MAU |");
    expect(report).toContain("Commercial use is restricted on this tier.");
    expect(filesFor({})["ARCHITECTURE.md"]).toContain("| Steady | No modeled bottleneck | Beyond modeled range |");
  });

  it("produces the exact preview files in a byte-identical ZIP even when input order changes", async () => {
    const starter = buildStarterPack(snapshot({ ...selection, database: "mongodb-atlas-m0" }));
    expect(starter.filename).toBe(`${spec.slugSuggestion}-0break-starter.zip`);

    const bytes = await zipStarterPack(starter.files);
    const again = await zipStarterPack([...starter.files].reverse());
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array(again));
    const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
    expect(Object.keys(archive.files).sort()).toEqual([
      ".cursor/rules/0break-stack.mdc", ".env.example", "0break.limits.ts", "AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md", "README.md", "docker-compose.yml", "models/schema.ts",
    ].sort());
    for (const { path, content } of starter.files) {
      await expect(archive.file(path)?.async("string")).resolves.toBe(content);
    }
  });
});
