import { isIP } from "node:net";

const DAILY_LIMIT = 3;
const DAY_MS = 24 * 60 * 60 * 1_000;

// Check and reserve a generation in a single operation so concurrent requests share the same quota.
const RESERVE_GENERATION = `
local key = KEYS[1]
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
if redis.call('ZCARD', key) >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return {0, tonumber(oldest[2]) + window - now}
end
redis.call('ZADD', key, now, ARGV[4])
redis.call('PEXPIRE', key, window)
return {1, 0}
`;

export async function checkHostedLimit(request: Request) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Hosted rate limiting is unconfigured.");

  // Only Cloudflare's runtime can vouch for its client-IP header.
  const address = globalThis.navigator?.userAgent === "Cloudflare-Workers"
    ? request.headers.get("CF-Connecting-IP") : null;
  const identifier = address && isIP(address) ? address : "unknown-client";
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", RESERVE_GENERATION, 1, `0break:generate:${identifier}`,
      DAY_MS, DAILY_LIMIT, Date.now(), crypto.randomUUID()]),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error("Hosted rate limiting is unavailable.");
  const payload: { result?: unknown } = await response.json();
  if (!Array.isArray(payload?.result)) throw new Error("Invalid rate limit response.");
  const [allowed, retryMs] = payload.result;
  if ((allowed !== 0 && allowed !== 1) || typeof retryMs !== "number" || !Number.isFinite(retryMs)) {
    throw new Error("Invalid rate limit response.");
  }
  return { allowed: allowed === 1, retryAfter: Math.max(1, Math.ceil(retryMs / 1_000)) };
}
