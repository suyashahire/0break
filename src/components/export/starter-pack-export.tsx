"use client";

import { Download, FileText, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { buildStarterPack, type StarterPackInput } from "@/lib/compiler/build-files";
import { zipStarterPack } from "@/lib/compiler/zip";

type StarterPack = ReturnType<typeof buildStarterPack>;

export function StarterPackExport(props: StarterPackInput) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [pack, setPack] = useState<StarterPack | null>(null);
  const [activePath, setActivePath] = useState("ARCHITECTURE.md");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const activeFile = pack?.files.find(({ path }) => path === activePath);

  function preview() {
    setError("");
    try {
      setPack(buildStarterPack(props));
      setActivePath("ARCHITECTURE.md");
      dialog.current?.showModal();
    } catch {
      setError("Couldn’t prepare the starter pack. Try again.");
    }
  }

  async function download(snapshot?: StarterPack) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const archive = snapshot ?? buildStarterPack(props);
      const bytes = await zipStarterPack(archive.files);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = archive.filename;
      try {
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      }
    } catch {
      setError("Couldn’t download the starter pack. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="starter-pack-actions">
      <button className="button button-outline" type="button" aria-haspopup="dialog" onClick={preview}>
        <FileText size={15} aria-hidden="true" /> Preview files
      </button>
      <button className="button button-primary" type="button" disabled={pending} onClick={() => { void download(); }}>
        <Download size={15} aria-hidden="true" /> {pending ? "Preparing ZIP…" : "Download ZIP"}
      </button>
      {error && <p className="starter-pack-error" role="alert">{error}</p>}
      <dialog ref={dialog} className="starter-pack-dialog" aria-labelledby={titleId}>
        <div className="starter-pack-dialog-header">
          <h2 id={titleId}>Starter pack</h2>
          <form method="dialog">
            <button className="icon-button" type="submit" aria-label="Close preview"><X size={16} aria-hidden="true" /></button>
          </form>
        </div>
        <div className="starter-pack-preview">
          <ul className="starter-pack-files" aria-label="Starter pack files">
            {pack?.files.map(({ path }) => <li key={path}>
              <button type="button" aria-current={path === activePath ? "true" : undefined} onClick={() => setActivePath(path)}>
                {path}
              </button>
            </li>)}
          </ul>
          <pre className="starter-pack-content" tabIndex={0} aria-label={activeFile?.path ?? "File contents"}><code>{activeFile?.content}</code></pre>
        </div>
        <div className="starter-pack-dialog-footer">
          <span>{pack?.filename}</span>
          {error && <p className="starter-pack-error" role="alert">{error}</p>}
          <button type="button" className="button button-primary" disabled={pending || !pack} onClick={() => { void download(pack ?? undefined); }}>
            <Download size={15} aria-hidden="true" /> {pending ? "Preparing ZIP…" : "Download ZIP"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
