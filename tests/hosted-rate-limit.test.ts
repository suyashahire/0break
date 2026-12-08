import { afterEach, describe, expect, it, vi } from "vitest";
import { checkHostedLimit } from "../src/lib/llm/rate-limit";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function fixture() {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "example-token-for-test");
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function generationRequest() {
  return new Request("https://0break.example.invalid/api/generate", {
    headers: { "CF-Connecting-IP": "192.0.2.20", "X-Forwarded-For": "192.0.2.30" },
  });
}

describe("hosted rate limit", () => {
  it("reserves against Cloudflare's client IP and returns an HTTP retry delay in seconds", async () => {
    const network = fixture();
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    network.mockResolvedValueOnce(Response.json({ result: [0, 1501] }));
    await expect(checkHostedLimit(generationRequest())).resolves.toEqual({ allowed: false, retryAfter: 2 });
    const [, init] = network.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual([
      "EVAL", expect.any(String), 1, "0break:generate:192.0.2.20", 86_400_000, 3, expect.any(Number), expect.any(String),
    ]);
  });

  it("does not trust forwarded IP headers in a standalone Node server", async () => {
    const network = fixture();
    vi.stubGlobal("navigator", { userAgent: "Node.js" });
    network.mockResolvedValueOnce(Response.json({ result: [1, 0] }));
    await expect(checkHostedLimit(generationRequest())).resolves.toMatchObject({ allowed: true });
    expect(JSON.parse(String(network.mock.calls[0][1]?.body))[3]).toBe("0break:generate:unknown-client");
  });

  it("fails closed when Upstash does not confirm a reservation", async () => {
    const network = fixture();
    network.mockResolvedValueOnce(Response.json({ error: "Unavailable" }));
    await expect(checkHostedLimit(generationRequest())).rejects.toThrow("Invalid rate limit response.");
  });
});
