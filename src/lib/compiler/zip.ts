import JSZip from "jszip";
import type { StarterPackFile } from "./build-files";

export function zipStarterPack(files: readonly StarterPackFile[]): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const date = new Date(Date.UTC(2000, 0, 1));
  for (const { path, content } of [...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)) {
    zip.file(path, content, { date, createFolders: false });
  }
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE", platform: "DOS" });
}
