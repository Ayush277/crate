import type { FileRecord } from "@crate/file-core";

/** A detail read from a file's own contents, such as its page count. */
export interface Fact {
  label: string;
  value: string;
}

const IMAGES = new Set(["png", "jpeg", "gif", "webp"]);
const AUDIO = new Set(["mp3", "wav", "ogg", "m4a", "weba"]);
const VIDEO = new Set(["mp4", "webm", "mov"]);

const cache = new Map<string, Promise<Fact[]>>();

function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "Unknown (live or not in the file's header)";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

async function media(blob: Blob, video: boolean): Promise<Fact[]> {
  const url = URL.createObjectURL(blob);
  try {
    const el = document.createElement(video ? "video" : "audio");
    el.preload = "metadata";
    el.src = url;
    await new Promise<void>((resolve, reject) => {
      el.onloadedmetadata = () => resolve();
      el.onerror = () => reject(new Error("unreadable"));
    });
    const facts: Fact[] = [{ label: "Duration", value: duration(el.duration) }];
    if (el instanceof HTMLVideoElement && el.videoWidth) facts.push({ label: "Dimensions", value: `${el.videoWidth} × ${el.videoHeight} px` });
    return facts;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pdf(blob: Blob): Promise<Fact[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), enableXfa: false });
  try {
    const doc = await task.promise;
    const first = (await doc.getPage(1)).getViewport({ scale: 1 });
    // Points to millimetres, rounded: 1 pt = 25.4 / 72 mm.
    const mm = (pt: number) => Math.round((pt * 25.4) / 72);
    return [
      { label: "Pages", value: doc.numPages.toLocaleString() },
      { label: "Page size", value: `${mm(first.width)} × ${mm(first.height)} mm (first page)` },
    ];
  } finally {
    await task.destroy();
  }
}

/**
 * Details read from the file's contents, only for kinds where reading them is cheap and reliable.
 * Anything that can't be read is left out rather than guessed. Cached per version of the file.
 */
export function readFacts(file: FileRecord, load: () => Promise<Blob | null>): Promise<Fact[]> {
  const key = `${file.id}:${file.modifiedAt}`;
  let found = cache.get(key);
  if (!found) {
    found = (async () => {
      const id = file.formatId;
      if (!IMAGES.has(id) && !AUDIO.has(id) && !VIDEO.has(id) && id !== "pdf") return [];
      const blob = await load();
      if (!blob) return [];
      try {
        if (IMAGES.has(id)) {
          const bmp = await createImageBitmap(blob);
          const facts = [{ label: "Dimensions", value: `${bmp.width} × ${bmp.height} px` }];
          bmp.close();
          return facts;
        }
        if (id === "pdf") return await pdf(blob);
        return await media(blob, VIDEO.has(id));
      } catch {
        return [];
      }
    })();
    cache.set(key, found);
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
  }
  return found;
}
