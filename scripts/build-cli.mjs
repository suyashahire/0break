import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outfile = path.resolve(process.cwd(), "cli/0break.mjs");

await build({
  entryPoints: [path.resolve(process.cwd(), "src/lib/mcp/cli.ts")],
  outfile,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  banner: {
    js: "#!/usr/bin/env node",
  },
  logLevel: "info",
});

fs.chmodSync(outfile, 0o755);
