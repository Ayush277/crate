import type { Annotation } from "@crate/file-core";

/** Words a person marked in a PDF, or a note they left there. */
export interface MarkedText {
  id: string;
  page: number;
  text: string;
  note: boolean;
  colour: string;
}
interface Word {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Area {
  from: { x: number; y: number } | [number, number];
  to: { x: number; y: number } | [number, number];
}
const xy = (p: Area["from"]) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p);

/** The part of each word that lies under a mark, in reading order. */
export function wordsUnder(words: readonly Word[], a: Area, line: boolean): string {
  const [p, q] = [xy(a.from), xy(a.to)];
  const [left, right] = [Math.min(p.x, q.x), Math.max(p.x, q.x)];
  // A line under or through words belongs to the words just above it.
  const [top, bottom] = [Math.min(p.y, q.y) - (line ? 9 : 0), Math.max(p.y, q.y) + (line ? 1 : 0)];
  return words
    .flatMap((w) => {
      const mid = w.y + w.h / 2;
      if (mid < top || mid > bottom || w.x + w.w < left || w.x > right || !w.w) return [];
      const per = w.w / w.text.length;
      const cut = w.text.slice(Math.max(0, Math.round((left - w.x) / per)), Math.max(0, Math.round((right - w.x) / per)));
      return cut.trim() ? [cut] : [];
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Reads the words under every highlight, underline and strike-through, and the notes. Marks made together are one. */
export async function markedText(blob: Blob, list: readonly Annotation[]): Promise<MarkedText[]> {
  const wanted = list.filter((a) => a.kind === "highlight" || a.kind === "underline" || ((a.kind === "note" || a.kind === "text") && a.text.trim()));
  if (!wanted.length) return [];
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: "/vendor/pdfjs/cmaps/", standardFontDataUrl: "/vendor/pdfjs/standard_fonts/", wasmUrl: "/vendor/pdfjs/wasm/", enableXfa: false }).promise;
  const out: (MarkedText & { at: number })[] = [];
  try {
    for (const n of [...new Set(wanted.map((a) => a.page))].sort((a, b) => a - b)) {
      if (n > doc.numPages) continue;
      const page = await doc.getPage(n);
      const [, , , , , height] = page.getViewport({ scale: 1 }).transform as number[];
      const words: Word[] = (await page.getTextContent()).items.flatMap((i) => ("str" in i && i.str.trim() ? [{ text: i.str, x: i.transform[4] as number, y: height! - (i.transform[5] as number) - i.height, w: i.width, h: i.height || 10 }] : []));
      for (const a of wanted.filter((x) => x.page === n)) {
        const text = a.kind === "note" || a.kind === "text" ? a.text.trim() : "from" in a ? wordsUnder(words, a as unknown as Area, a.kind === "underline") : "";
        if (!text) continue;
        const last = out.at(-1);
        if (last && !last.note && a.kind !== "note" && a.kind !== "text" && last.page === n && last.at === a.createdAt) last.text = `${last.text} ${text}`;
        else out.push({ id: a.id, page: n, text, note: a.kind === "note" || a.kind === "text", colour: a.colour, at: a.createdAt });
      }
    }
  } finally {
    await doc.loadingTask.destroy();
  }
  return out;
}
