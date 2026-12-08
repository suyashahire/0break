export const LLM_PROVIDERS = [["gemini", "Google Gemini"], ["groq", "Groq"]] as const;
export type LlmProvider = typeof LLM_PROVIDERS[number][0];

export const USER_LLM_KEY_HEADER = "X-User-LLM-Key";
export const SAVED_BLUEPRINT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{32}$/;

export type GenerationErrorCode =
  | "invalid_input"
  | "daily_limit"
  | "provider_limit"
  | "provider_unavailable"
  | "invalid_key"
  | "service_unavailable";
