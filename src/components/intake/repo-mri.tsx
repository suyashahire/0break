"use client";

import { FolderOpen, GitBranch, ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  buildMriWorkspaceHash, parseGitHubRepoUrl, scanRepositoryFiles, type RepoFileInput, type RepoScanResult,
} from "@/lib/mri/scan";
import { PROVIDERS } from "@/lib/registry/providers";

const RAW_MANIFEST_PATHS = [
  "package.json",
  ".env.example",
  "wrangler.jsonc",
  "wrangler.toml",
  "vercel.json",
  "render.yaml",
  "requirements.txt",
] as const;

const RELEVANT_FILE = /(?:^|\/)(?:package\.json|\.env[^/]*|wrangler\.(?:jsonc|toml)|vercel\.json|render\.yaml|requirements\.txt|pyproject\.toml|.*\.(?:ts|tsx|js|jsx|mjs|cjs|py))$/i;
const IGNORED_PATH = /(?:^|\/)(?:node_modules|\.next|\.git|\.open-next|dist|build)\//;
const MAX_LOCAL_FILES = 150;
const MAX_FILE_BYTES = 100_000;

export function RepoMri() {
  const router = useRouter();
  const folderInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [repoUrl, setRepoUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [scan, setScan] = useState<RepoScanResult | null>(null);

  async function scanLocalFileList(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setPending(true);
    try {
      const candidates = Array.from(fileList)
        .filter((file) => {
          const path = file.webkitRelativePath || file.name;
          return !IGNORED_PATH.test(path) && RELEVANT_FILE.test(path) && file.size <= MAX_FILE_BYTES;
        })
        .slice(0, MAX_LOCAL_FILES);

      if (candidates.length === 0) {
        setError("No package.json, env, or source files found in selection.");
        setScan(null);
        return;
      }

      const inputs: RepoFileInput[] = await Promise.all(
        candidates.map(async (file) => ({
          path: file.webkitRelativePath || file.name,
          content: await file.text(),
        })),
      );
      setScan(scanRepositoryFiles(inputs, "Local project"));
    } catch {
      setError("Could not read selected files.");
    } finally {
      setPending(false);
    }
  }

  async function scanGitHubManifests(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = parseGitHubRepoUrl(repoUrl);
    if (!parsed) {
      setError("Enter a public GitHub URL like https://github.com/owner/repo.");
      return;
    }
    setPending(true);
    try {
      const fetched = await Promise.all(
        RAW_MANIFEST_PATHS.map(async (path): Promise<RepoFileInput | null> => {
          const url = `https://raw.githubusercontent.com/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/HEAD/${path}`;
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) return null;
          return { path, content: await response.text() };
        }),
      );
      const files = fetched.filter((item): item is RepoFileInput => item !== null);
      if (files.length === 0) {
        setError("No public manifests found at that repository root (or repo is private). Drop a local folder instead.");
        setScan(null);
        return;
      }
      setScan(scanRepositoryFiles(files, `${parsed.owner}/${parsed.repo}`));
    } catch {
      setError("Could not reach raw.githubusercontent.com. Drop local files or a folder for offline scanning.");
    } finally {
      setPending(false);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    void scanLocalFileList(event.dataTransfer.files);
  }

  function onFilesChange(event: ChangeEvent<HTMLInputElement>) {
    void scanLocalFileList(event.currentTarget.files);
    event.currentTarget.value = "";
  }

  function openInSimulator(result: RepoScanResult) {
    router.push(`/manual#${buildMriWorkspaceHash(result)}`);
  }

  return (
    <div className="mri-panel">
      <div
        className="mri-dropzone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
      >
        <ScanSearch size={18} aria-hidden="true" className="mri-icon" />
        <div>
          <strong>Scan local codebase offline</strong>
          <span>Drop <code>package.json</code> / <code>.env.example</code> or select a project folder (0 network calls)</span>
        </div>
        <div className="mri-drop-buttons">
          <button type="button" className="button button-outline" disabled={pending} onClick={() => fileInput.current?.click()}>
            Choose files
          </button>
          <button type="button" className="button button-outline" disabled={pending} onClick={() => folderInput.current?.click()}>
            <FolderOpen size={14} aria-hidden="true" /> Select folder
          </button>
        </div>
        <input ref={fileInput} type="file" multiple hidden onChange={onFilesChange} />
        <input
          ref={(element) => {
            folderInput.current = element;
            if (element) element.setAttribute("webkitdirectory", "");
          }}
          type="file"
          multiple
          hidden
          onChange={onFilesChange}
        />
      </div>

      <form className="mri-github-form" onSubmit={scanGitHubManifests}>
        <label className="field">
          <span>Or fetch public GitHub manifests (no API rate limit)</span>
          <div className="mri-url-row">
            <input
              type="url"
              value={repoUrl}
              onChange={(event) => setRepoUrl(event.currentTarget.value)}
              placeholder="https://github.com/owner/repo"
              disabled={pending}
            />
            <button type="submit" className="button button-outline" disabled={pending}>
              <GitBranch size={14} aria-hidden="true" /> {pending ? "Scanning…" : "Scan URL"}
            </button>
          </div>
        </label>
      </form>

      {error && <p className="intake-feedback" role="status">{error}</p>}

      {scan && (
        <div className="mri-result" aria-live="polite">
          <div className="mri-result-head">
            <div>
              <span className="eyebrow">{scan.filesScanned} files scanned · {scan.stackPreference}</span>
              <strong>{scan.projectName}</strong>
            </div>
            <button type="button" className="button button-primary" onClick={() => openInSimulator(scan)}>
              Open in simulator ↗
            </button>
          </div>
          <div className="mri-providers">
            {scan.detectedProviders.length > 0
              ? scan.detectedProviders.map((id) => <span key={id} className="status status-ok"><i />{PROVIDERS[id].name}</span>)
              : <span className="overage-label">No managed providers matched; solver will pick optimal $0 defaults.</span>}
          </div>
          {scan.findings.length > 0 && (
            <ul className="mri-findings">
              {scan.findings.slice(0, 4).map((finding, index) => (
                <li key={`${finding.file}-${finding.line}-${index}`} data-severity={finding.severity}>
                  <strong>{finding.file}:{finding.line}</strong> — {finding.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
