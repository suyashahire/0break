import { blueprintStorageConfigured, saveBlueprint } from "@/lib/db/blueprints";
import { readHostedCredentials } from "@/lib/llm/providers";
import { checkHostedLimit } from "@/lib/llm/rate-limit";
import { generationInput } from "@/lib/llm/schema";
import { translatePitch } from "@/lib/llm/translate";
import { solve } from "@/lib/solver/solve";
import { USER_LLM_KEY_HEADER, type GenerationErrorCode } from "@/lib/workspace/generate";

const MAX_BODY_BYTES = 8_192;

function generationError(status: number, code: GenerationErrorCode, message: string, retryAfter?: number) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter) headers.set("Retry-After", String(retryAfter));
  return Response.json({ code, message }, { status, headers });
}

async function readInput(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let position = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (position + value.length > buffer.length) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, position);
      position += value.length;
    }
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, position)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const parsed = generationInput.safeParse(await readInput(request));
  if (!parsed.success) {
    return generationError(400, "invalid_input", "Enter a project description and check your constraints.");
  }

  const { input, provider } = parsed.data;
  const key = request.headers.get(USER_LLM_KEY_HEADER);
  if ((provider || key !== null) && (!provider || !key || !/^[!-~]{1,512}$/.test(key))) {
    return generationError(400, "invalid_key", "Choose a provider and enter a valid API key.");
  }
  if (key && input.pitch.includes(key)) {
    return generationError(400, "invalid_input", "Remove your API key from the project description.");
  }
  const credentials = provider && key ? [{ provider, key }] : readHostedCredentials();
  if (credentials.length === 0) {
    return generationError(503, "provider_unavailable", "Hosted AI generation is unavailable. Continue manually or use your own key.");
  }
  if (!blueprintStorageConfigured()) {
    return generationError(503, "service_unavailable", "Blueprint storage is unavailable. Continue in Manual Mode.");
  }

  try {
    if (!provider) {
      const { allowed, retryAfter } = await checkHostedLimit(request);
      if (!allowed) {
        return generationError(429, "daily_limit", "You’ve reached the daily limit of three hosted generations.", retryAfter);
      }
    }

    const translation = await translatePitch(input, credentials);
    if (translation.status === "limited") {
      return generationError(429, "provider_limit", provider ? "Your provider’s rate limit has been reached." : "The hosted AI providers have reached their rate limits.");
    }
    if (translation.status === "invalid_key" && provider) {
      return generationError(401, "invalid_key", "The provider rejected this API key.");
    }
    if (translation.status !== "ok") {
      return generationError(503, "provider_unavailable", "The AI provider couldn’t generate a blueprint. Continue manually or try another key.");
    }

    const { spec } = translation;
    // Keep credentials out of a saved blueprint even if a provider echoes one in its output.
    if (key && JSON.stringify(spec).includes(JSON.stringify(key).slice(1, -1))) {
      return generationError(503, "provider_unavailable", "The AI provider couldn’t generate a blueprint. Continue manually or try another key.");
    }
    const { selection } = solve(spec);
    const slug = await saveBlueprint(input.pitch, spec, selection);
    return Response.json({ slug }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return generationError(503, "service_unavailable", "Blueprint generation is temporarily unavailable. Try again or continue in Manual Mode.");
  }
}
