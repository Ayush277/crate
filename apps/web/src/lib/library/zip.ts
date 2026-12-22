import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import type { Item } from "./ops";
import type { Snapshot } from "./store";

/** Built in memory, so there is a limit. */
export const MAX_ZIP = 500 * 1024 * 1024;

/** The files to pack and their paths inside the ZIP: folders keep their structure, and nothing in Trash comes along. */
export function zipPaths(s: Snapshot, items: Item[]): { path: string; file: FileRecord | null }[] {
  const out: { path: string; file: FileRecord | null }[] = [];
  const taken = new Set<string>();
  const free = (path: string) => {
    let p = path;
    const dot = path.lastIndexOf(".") > path.lastIndexOf("/") ? path.lastIndexOf(".") : path.length;
    for (let i = 2; taken.has(p.toLowerCase()); i++) p = `${path.slice(0, dot)} (${i})${path.slice(dot)}`;
    taken.add(p.toLowerCase());
    return p;
  };
  // A name can't be read as a step up out of the folder it's unpacked into.
  const safe = (n: string) => n.replace(/[/\\]/g, "-").replace(/^\.+$/, "_");
  const walk = (id: string, at: string) => {
    const files = s.files.filter((f) => f.folderId === id && f.trashedAt === null);
    const folders = s.folders.filter((f) => f.parentId === id && f.trashedAt === null);
    if (!files.length && !folders.length) out.push({ path: `${at}/`, file: null });
    for (const f of files) out.push({ path: free(`${at}/${safe(f.name)}`), file: f });
    for (const f of folders) walk(f.id, free(`${at}/${safe(f.name)}`));
  };
  for (const i of items) {
    if (i.type === "file") out.push({ path: free(safe(i.file.name)), file: i.file });
    else walk(i.folder.id, free(safe(i.folder.name)));
  }
  return out;
}

/** Already packed tight; squeezing them again only costs time. */
const PACKED = new Set(["jpeg", "png", "webp", "gif", "heic", "zip", "docx", "xlsx", "pptx", "odt", "ods", "odp", "epub", "cratelock", "pdf"]);

export async function makeZip(entries: { path: string; file: FileRecord | null }[], bytes: (f: FileRecord) => Promise<Blob | null>, onProgress?: (percent: number) => void): Promise<Blob> {
  const size = entries.reduce((n, e) => n + (e.file?.size ?? 0), 0);
  if (size > MAX_ZIP) throw new Error(`These files add up to ${formatBytes(size)}. A ZIP made here can hold up to ${formatBytes(MAX_ZIP)}.`);
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const { path, file } of entries) {
    if (!file) {
      zip.folder(path);
      continue;
    }
    const data = await bytes(file);
    if (!data) throw new Error(`The contents of “${file.name}” are missing.`);
    const f = getFormat(file.formatId);
    // ZIP dates have no time zone and JSZip writes them in UTC, so they're shifted to show local time.
    const when = file.originalModifiedAt ?? file.modifiedAt;
    zip.file(path, await data.arrayBuffer(), { createFolders: true, date: new Date(when - new Date(when).getTimezoneOffset() * 60_000), compression: PACKED.has(f.id) || ["mp3", "mp4", "webm", "m4a", "weba", "ogg"].includes(f.id) ? "STORE" : "DEFLATE" });
  }
  return zip.generateAsync({ type: "blob", mimeType: "application/zip", compressionOptions: { level: 6 } }, (m) => onProgress?.(m.percent));
}
