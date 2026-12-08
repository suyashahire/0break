"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LLM_PROVIDERS, type LlmProvider } from "@/lib/workspace/generate";

function keyStorageName(provider: LlmProvider) {
  return `0break:llm-key:${provider}`;
}

function readStoredKey(provider: LlmProvider) {
  try {
    return localStorage.getItem(keyStorageName(provider)) ?? "";
  } catch {
    return "";
  }
}

interface TranslationFallbackProps {
  message: string;
  pending: boolean;
  onClose: () => void;
  onManual: () => void;
  onUseKey: (provider: LlmProvider, key: string) => void;
}

export function TranslationFallback({ message, pending, onClose, onManual, onUseKey }: TranslationFallbackProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [provider, setProvider] = useState<LlmProvider>("gemini");
  const [key, setKey] = useState(() => readStoredKey("gemini"));

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  function submitKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedKey = key.trim();
    if (pending || !trimmedKey) return;
    try {
      localStorage.setItem(keyStorageName(provider), trimmedKey);
    } catch {
      // The key can still be used for this attempt if browser storage is unavailable.
    }
    onUseKey(provider, trimmedKey);
  }

  return (
    <dialog ref={dialog} className="translation-dialog" aria-labelledby="translation-dialog-title" onCancel={(event) => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
      <div className="translation-dialog-heading">
        <h2 id="translation-dialog-title">Choose how to continue</h2>
        <button className="icon-button" type="button" aria-label="Close" disabled={pending} onClick={onClose}>×</button>
      </div>
      <p role="status">{message}</p>
      <button type="button" className="button button-outline" disabled={pending} onClick={onManual}>Continue in Manual Mode</button>
      <form onSubmit={submitKey} className="translation-key-form">
        <fieldset disabled={pending}>
          <legend>Use your own API key</legend>
          <label className="field">
            <span>Provider</span>
            <select value={provider} onChange={(event) => {
              const selection = event.currentTarget.value;
              const selected = LLM_PROVIDERS.find(([value]) => value === selection)?.[0];
              if (!selected) return;
              setProvider(selected);
              setKey(readStoredKey(selected));
            }}>
              {LLM_PROVIDERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>API key</span>
            <input type="password" autoComplete="off" required maxLength={512} value={key}
              onChange={(event) => setKey(event.currentTarget.value)} />
          </label>
          <small>Your browser remembers this key for future attempts.</small>
          <button type="submit" className="button button-primary">{pending ? "Generating…" : "Generate with my key"}</button>
        </fieldset>
      </form>
    </dialog>
  );
}
