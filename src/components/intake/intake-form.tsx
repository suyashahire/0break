"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { SAVED_BLUEPRINT_SLUG, USER_LLM_KEY_HEADER, type LlmProvider } from "@/lib/workspace/generate";
import {
  ACCESS_OPTIONS, BUDGET_OPTIONS, CAPABILITIES, MAX_MAU, MIN_MAU, PAYLOAD_OPTIONS, STACK_OPTIONS, USE_OPTIONS,
} from "@/lib/workspace/intake";
import { FieldSelect } from "./field-select";
import { RepoMri } from "./repo-mri";
import { TranslationFallback } from "./translation-fallback";

function intakeParams(form: HTMLFormElement) {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form)) {
    if (typeof value === "string" && value.trim()) params.set(key, value.trim());
  }
  return params;
}

export function IntakeForm() {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [entryMode, setEntryMode] = useState<"pitch" | "mri">("pitch");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState(false);

  function openManual() {
    if (form.current) router.push(`/manual#${intakeParams(form.current)}`);
  }

  async function generate(provider?: LlmProvider, key?: string) {
    if (pending || !form.current) return;
    const params = intakeParams(form.current);
    if (!params.has("pitch")) {
      setFeedback("Describe your project to generate a blueprint.");
      form.current.querySelector("textarea")?.focus();
      return;
    }
    setPending(true);
    setFeedback("");
    try {
      const headers = new Headers({ "Content-Type": "application/json" });
      if (key) headers.set(USER_LLM_KEY_HEADER, key);
      const response = await fetch("/api/generate", {
        method: "POST",
        headers,
        body: JSON.stringify({ input: Object.fromEntries(params), provider }),
      });
      const body: { slug?: unknown; code?: unknown; message?: unknown } | null = await response.json();
      if (response.ok && typeof body?.slug === "string" && SAVED_BLUEPRINT_SLUG.test(body.slug)) {
        router.push(`/b/${body.slug}`);
        return;
      }
      setFeedback(typeof body?.message === "string" ? body.message : "Blueprint generation is unavailable. Try again or continue in Manual Mode.");
      if (response.status === 429 || body?.code === "provider_unavailable" || body?.code === "invalid_key") {
        setFallback(true);
      }
    } catch {
      setFeedback("Couldn’t reach blueprint generation. Try again or continue in Manual Mode.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void generate();
  }

  return (
    <>
      <div className="intake-form">
        <div className="intake-tabs" role="tablist" aria-label="Entry mode">
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === "pitch"}
            onClick={() => setEntryMode("pitch")}
          >
            Describe architecture
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === "mri"}
            onClick={() => setEntryMode("mri")}
          >
            Repo MRI (Zero AI)
          </button>
        </div>

        {entryMode === "mri" ? (
          <RepoMri />
        ) : (
          <form ref={form} onSubmit={submit}>
            <label className="field">
              <span>What are you building?</span>
              <textarea name="pitch" maxLength={400} rows={2} placeholder="A marketplace for local makers…" />
            </label>
            <div className="intake-actions">
              <details className="intake-options">
                <summary>Project constraints</summary>
                <div className="intake-options-panel">
                  <div className="fields-grid">
                    <FieldSelect label="Budget" name="budget" options={BUDGET_OPTIONS} />
                    <FieldSelect label="Use" name="use" options={USE_OPTIONS} />
                    <FieldSelect label="Stack" name="stack" options={STACK_OPTIONS} />
                    <FieldSelect label="Access pattern" name="access" options={ACCESS_OPTIONS} />
                    <FieldSelect label="Payload" name="payload" options={PAYLOAD_OPTIONS} />
                    <label className="field">
                      <span>Starting users / month</span>
                      <input name="mau" type="number" min={MIN_MAU} max={MAX_MAU} defaultValue={1000} />
                    </label>
                  </div>
                  <fieldset className="capabilities">
                    <legend>Capabilities</legend>
                    {CAPABILITIES.map(([key, label]) => (
                      <label className="check-field" key={key}><input type="checkbox" name={key} />{label}</label>
                    ))}
                  </fieldset>
                  <label className="check-field"><input type="checkbox" name="noCard" />No credit card available</label>
                </div>
              </details>
              <div className="intake-buttons">
                <button type="button" className="button button-outline" disabled={pending} onClick={openManual}>Build manually</button>
                <button type="submit" className="button button-primary" disabled={pending}>
                  {pending ? "Generating…" : "Generate blueprint"} <span aria-hidden>↗</span>
                </button>
              </div>
            </div>
            {feedback && !fallback && <p className="intake-feedback" role="status">{feedback}</p>}
          </form>
        )}
      </div>
      {fallback && <TranslationFallback message={feedback} pending={pending} onManual={openManual}
        onClose={() => { setFallback(false); }} onUseKey={(provider, key) => { void generate(provider, key); }} />}
    </>
  );
}
