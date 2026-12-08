import { afterEach, describe, expect, it, vi } from "vitest";
import { generationInput, normalizeTranslation, translationSchema } from "../src/lib/llm/schema";
import { translatePitch } from "../src/lib/llm/translate";

const pitch = { pitch: "A reading club for indie devs" };
const translation = {
  projectName: "Indie Book Club",
  capabilities: {
    auth: true, payments: false, realtime: false, fileUploads: false, backgroundJobs: false, aiLlm: false,
  },
  workload: {
    sessionsPerUserPerMonth: 4, apiRequestsPerSession: 4, readsPerSession: 3, writesPerSession: 0.5,
    avgDbRowKb: 1, avgMediaUploadMbPerUser: 0, avgMediaViewsPerUpload: 0,
    avgComputeMsPerRequest: 4, aiCallsPerUserPerMonth: 0, bgJobStepsPerTrigger: 0, isDemoOrPortfolio: false,
  },
  killShotCritique: {
    hardestBottleneckTitle: "Group activity bursts",
    hardestBottleneckExplanation: "Discussion threads can drive repeat reads after a new book announcement.",
    hiddenTrapWarning: "Idle hosting can make the first visit after a break slow.",
  },
};

function mockProviders() {
  const network = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", network);
  return network;
}

const hosted = [{ provider: "gemini", key: "test-gemini-key" }, { provider: "groq", key: "test-groq-key" }] as const;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("pitch translation", () => {
  it("preserves the user's policy and traffic settings and combines selected and inferred capabilities", () => {
    const spec = normalizeTranslation({ ...pitch, budget: "zero", use: "commercial", stack: "mern", noCard: "on",
      mau: "12300", payload: "images", backgroundJobs: "on" }, translation);
    expect(spec).toMatchObject({
      budgetMode: "zero", useMode: "commercial", stackPreference: "mern", noCreditCard: true,
      slugSuggestion: "indie-book-club",
      capabilities: { auth: true, fileUploads: true, backgroundJobs: true },
      workload: { initialMau: 12_300, avgMediaUploadMbPerUser: 1, bgJobStepsPerTrigger: 2 },
    });
  });

  it("rejects out-of-range inputs and numeric or unexpected model claims", () => {
    expect(generationInput.safeParse({ input: { ...pitch, mau: "100001" } }).success).toBe(false);
    expect(translationSchema.safeParse({ ...translation, breakingMau: 100 }).success).toBe(false);
    expect(translationSchema.safeParse({ ...translation, workload: {
      ...translation.workload, avgComputeMsPerRequest: -1,
    } }).success).toBe(false);
    expect(translationSchema.safeParse({ ...translation, killShotCritique: {
      ...translation.killShotCritique, hiddenTrapWarning: "The free tier ends at 1000 users.",
    } }).success).toBe(false);
  });

  it.each([429, 503, 200])("falls back to Groq after an unusable Gemini response with status %s", async (status) => {
    const network = mockProviders();
    network.mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }, { status }));
    network.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify(translation) } }] }));
    const result = await translatePitch(pitch, [...hosted]);
    expect(result).toMatchObject({ status: "ok", spec: { projectName: translation.projectName } });
    expect(network.mock.calls.map(([url]) => new URL(String(url)).hostname))
      .toEqual(["generativelanguage.googleapis.com", "api.groq.com"]);
  });

  it("uses the default Gemini and Groq models with compatible reasoning settings", async () => {
    vi.stubEnv("GEMINI_MODEL", undefined);
    vi.stubEnv("GROQ_MODEL", " ");
    const network = mockProviders();
    network.mockImplementation(async () => new Response(null, { status: 429 }));
    await translatePitch(pitch, [...hosted]);

    const [[geminiUrl, geminiRequest], [, groqRequest]] = network.mock.calls;
    expect(new URL(String(geminiUrl)).pathname).toBe("/v1beta/models/gemini-3.8-flash:generateContent");
    expect(JSON.parse(String(geminiRequest?.body)).generationConfig.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(JSON.parse(String(groqRequest?.body))).toMatchObject({ model: "openai/gpt-oss-120b", reasoning_effort: "low" });
  });

  it("uses the model overrides for personal keys and leaves model-specific reasoning settings unset", async () => {
    vi.stubEnv("GEMINI_MODEL", " gemini-custom-model ");
    vi.stubEnv("GROQ_MODEL", " groq/custom-model ");
    const network = mockProviders();
    network.mockImplementation(async () => new Response(null, { status: 429 }));
    await translatePitch(pitch, [hosted[0]]);
    await translatePitch(pitch, [hosted[1]]);

    const [[geminiUrl, geminiRequest], [, groqRequest]] = network.mock.calls;
    expect(new URL(String(geminiUrl)).pathname).toBe("/v1beta/models/gemini-custom-model:generateContent");
    expect(JSON.parse(String(geminiRequest?.body)).generationConfig).not.toHaveProperty("thinkingConfig");
    expect(JSON.parse(String(groqRequest?.body))).toMatchObject({ model: "groq/custom-model" });
    expect(JSON.parse(String(groqRequest?.body))).not.toHaveProperty("reasoning_effort");
  });

  it("reports provider exhaustion when both hosted providers return 429", async () => {
    const network = mockProviders();
    network.mockImplementation(async () => new Response(null, { status: 429 }));
    await expect(translatePitch(pitch, [...hosted])).resolves.toEqual({ status: "limited" });
    expect(network).toHaveBeenCalledTimes(2);
  });

  it("sends a personal key only to the selected provider and only in its auth header", async () => {
    const network = mockProviders();
    network.mockResolvedValueOnce(Response.json({ error: { details: [{ reason: "API_KEY_INVALID" }] } }, { status: 400 }));
    await expect(translatePitch(pitch, [hosted[0]])).resolves.toEqual({ status: "invalid_key" });
    const [url, init] = network.mock.calls[0];
    expect(network).toHaveBeenCalledTimes(1);
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe(hosted[0].key);
    expect(`${String(url)} ${init?.body}`).not.toContain(hosted[0].key);
  });

  it("skips providers when no keys are configured", async () => {
    const network = mockProviders();
    await expect(translatePitch(pitch, [])).resolves.toEqual({ status: "unavailable" });
    expect(network).not.toHaveBeenCalled();
  });
});
