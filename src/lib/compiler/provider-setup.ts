import type { Layer, ProviderId } from "../registry/types";
import type { StackSelection } from "../workload";

const ENV_BY_PROVIDER: Record<ProviderId, readonly string[]> = {
  "vercel-hobby": [],
  "cloudflare-workers": [],
  "render-free": [],
  "mongodb-atlas-m0": ["MONGODB_URI"],
  "supabase-free": [],
  "neon-free": ["DATABASE_URL"],
  "cloudflare-r2": ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"],
  "upstash-blob": ["UPSTASH_BLOB_TOKEN"],
  "clerk-hobby": ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"],
  "better-auth": ["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"],
  "upstash-redis": ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  "inngest-free": ["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY"],
  "upstash-qstash": ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"],
  "gemini-free": ["GEMINI_API_KEY"],
  "groq-free": ["GROQ_API_KEY"],
};

const SUPABASE_ENV_BY_LAYER: Partial<Record<Layer, readonly string[]>> = {
  database: ["DATABASE_URL"],
  auth: ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"],
  file_storage: ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_STORAGE_BUCKET"],
};

export function providerEnv(selection: StackSelection): string[] {
  const variables = new Set<string>();
  for (const layer of Object.keys(selection) as Layer[]) {
    const provider = selection[layer];
    if (!provider) continue;
    const names = provider === "supabase-free" ? SUPABASE_ENV_BY_LAYER[layer] ?? [] : ENV_BY_PROVIDER[provider];
    for (const name of names) variables.add(name);
  }
  return [...variables].sort();
}
