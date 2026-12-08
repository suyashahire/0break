import { readdirSync } from "node:fs";

// OpenNext embeds Next.js env files in the Worker bundle. Check names without loading their contents.
const nextEnvFile = /^\.env(?:\.(?:development|production|test))?(?:\.local)?$/;
if (readdirSync(new URL("../", import.meta.url)).some((name) => nextEnvFile.test(name))) {
  console.error("Build the Worker from a checkout free of Next.js env files. Use .dev.vars for Wrangler preview and Worker secrets for deployment.");
  process.exitCode = 1;
}
