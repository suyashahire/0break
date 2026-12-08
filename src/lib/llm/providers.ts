import type { LlmProvider } from "../workspace/generate";

export interface LlmCredential {
  provider: LlmProvider;
  key: string;
}

type ProviderResult =
  | { status: "ok"; value: unknown }
  | { status: "limited" | "invalid_key" | "unavailable" | "invalid_output" };

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const GEMINI_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 10_000;

export function readHostedCredentials(): LlmCredential[] {
  const credentials: LlmCredential[] = [];
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (geminiKey) credentials.push({ provider: "gemini", key: geminiKey });
  if (groqKey) credentials.push({ provider: "groq", key: groqKey });
  return credentials;
}

function buildRequest({ provider, key }: LlmCredential, system: string, input: string, schema: object): {
  url: string;
  headers: Record<string, string>;
  body: object;
} {
  if (provider === "gemini") {
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    return {
      url: `${GEMINI_MODELS_URL}/${encodeURIComponent(model)}:generateContent`,
      headers: { "x-goog-api-key": key },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: input }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: 1800,
          ...(model === DEFAULT_GEMINI_MODEL ? { thinkingConfig: { thinkingLevel: "LOW" } } : {}),
        },
      },
    };
  }
  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  return {
    url: GROQ_URL,
    headers: { Authorization: `Bearer ${key}` },
    body: {
      model,
      messages: [
        { role: "system", content: `${system}\nReturn a JSON object matching this schema:\n${JSON.stringify(schema)}` },
        { role: "user", content: input },
      ],
      response_format: { type: "json_object" },
      ...(model === DEFAULT_GROQ_MODEL ? { reasoning_effort: "low" } : {}),
      max_completion_tokens: 2000,
    },
  };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: unknown; thought?: boolean }[] } }[];
}

interface GroqResponse {
  choices?: { message?: { content?: unknown } }[];
}

export async function requestTranslation(
  credential: LlmCredential, system: string, input: string, schema: object,
): Promise<ProviderResult> {
  const { url, headers, body } = buildRequest(credential, system, input, schema);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { status: "unavailable" };
  }
  if (response.status === 429) return { status: "limited" };
  if (response.status === 401 || response.status === 403) return { status: "invalid_key" };
  if (response.status === 400 && credential.provider === "gemini") {
    const payload: { error?: { details?: { reason?: unknown }[] } } | null = await response.json().catch(() => null);
    const details = payload?.error?.details;
    if (Array.isArray(details) && details.some((detail) => detail?.reason === "API_KEY_INVALID")) {
      return { status: "invalid_key" };
    }
  }
  if (!response.ok) return { status: "unavailable" };

  try {
    const payload: GeminiResponse & GroqResponse = await response.json();
    const text = credential.provider === "gemini"
      ? payload?.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text).join("")
      : payload?.choices?.[0]?.message?.content;
    if (typeof text !== "string") return { status: "invalid_output" };
    return { status: "ok", value: JSON.parse(text) };
  } catch {
    return { status: "invalid_output" };
  }
}
