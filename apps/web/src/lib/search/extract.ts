import { decodeText, type FileRecord } from "@crate/file-core";
import type { WordBox } from "./ocr";

/**
 * Takes the text out of a file so it can be searched and asked about. Runs on this device; the
 * file is only read, never changed. PDFs and decks keep one entry per page or slide.
 */

/** The largest file Crate reads text from in the background. */
export const MAX_INDEX_BYTES = 60 * 1024 * 1024;
/** Characters kept per file; enough for long reports, small enough for memory. */
export const MAX_CHARS = 600_000;
/** Scanned pages read with OCR per PDF. OCR takes a few seconds a page. */
export const MAX_OCR_PAGES = 30;

const TEXT_FORMATS = new Set(["txt", "log", "md", "json", "yaml", "xml", "sql", "source", "csv", "tsv"]);
const SHEET_FORMATS = new Set(["xlsx", "xls", "ods"]);
const IMAGE_FORMATS = new Set(["png", "jpeg", "webp", "gif", "heic"]);

export type ExtractKind = "text" | "ocr";

export function extractable(file: Pick<FileRecord, "formatId" | "size">): ExtractKind | null {
  if (file.size > MAX_INDEX_BYTES) return null;
  if (IMAGE_FORMATS.has(file.formatId)) return "ocr";
  if (TEXT_FORMATS.has(file.formatId) || SHEET_FORMATS.has(file.formatId) || ["pdf", "docx", "cratedoc", "pptx", "odt", "odp", "doc", "ppt", "epub"].includes(file.formatId)) return "text";
  return null;
}

export interface Extracted {
  pages: string[];
  /** Pages (or the image) whose text came from OCR. */
  ocrPages: number;
  /** Scanned pages left unread because OCR was off or the page limit was reached. */
  skippedPages: number;
  /** How each line of each page looked: one letter a line (h heading, l list item, r table row, p text). */
  looks?: string[];
  /** Where each word is on a page that was read with OCR; null for the other pages. */
  boxes?: (WordBox[] | null)[];
}

export interface ExtractOptions {
  ocr: boolean;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

function cap(pages: string[]): string[] {
  let left = MAX_CHARS;
  return pages.map((p) => {
    const kept = p.slice(0, Math.max(0, left));
    left -= kept.length;
    return kept;
  });
}

/** Opens a PDF for reading. The caller destroys the task when it's done. */
export async function openPdf(blob: Blob, password?: string) {
  const pdfjs = await import("pdfjs-dist");
  const ASSETS = "/vendor/pdfjs";
  pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
  return pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: `${ASSETS}/cmaps/`, standardFontDataUrl: `${ASSETS}/standard_fonts/`, wasmUrl: `${ASSETS}/wasm/`, iccUrl: `${ASSETS}/iccs/`, enableXfa: false, ...(password ? { password } : {}) });
}

async function pdfText(blob: Blob, opts: ExtractOptions): Promise<Extracted> {
  const task = await openPdf(blob);
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    const boxes: (WordBox[] | null)[] = [];
    let ocrPages = 0;
    let skippedPages = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      if (opts.signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let text = content.items
        .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : ""))
        .join("")
        .replace(/ +\n/g, "\n")
        .trim();
      boxes.push(null);
      // A page with (almost) no text layer is most likely a scan: read it with OCR.
      if (text.replace(/\s/g, "").length < 20) {
        if (opts.ocr && ocrPages < MAX_OCR_PAGES) {
          const view = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.min(4000, Math.round(view.width));
          canvas.height = Math.min(5600, Math.round(view.height));
          await page.render({ canvas, viewport: view }).promise;
          const { ocrPage } = await import("./ocr");
          const read = await ocrPage(canvas);
          canvas.width = canvas.height = 0;
          if (read.text) {
            text = read.text;
            boxes[i - 1] = read.words;
            ocrPages++;
          }
        } else skippedPages++;
      }
      pages.push(text);
      page.cleanup();
      opts.onProgress?.(i, doc.numPages);
    }
    return { pages: cap(pages), ocrPages, skippedPages, ...(ocrPages ? { boxes } : {}) };
  } finally {
    void task.destroy();
  }
}

/** One letter a line, from a rule that looks at the line itself. */
const looksOf = (text: string, of: (line: string, i: number) => string) => text.split("\n").map(of).join("");
const mdLook = (l: string) => (/^#{1,6}\s/.test(l) ? "h" : /^\s*(?:[-*+]|\d+[.)])\s/.test(l) ? "l" : /^\s*\|/.test(l) || l.includes("\t") ? "r" : "p");

/** The text of a page of HTML, a line for each heading, paragraph, list item and table row. */
function htmlLines(root: Element): { text: string; looks: string } {
  const lines: string[] = [];
  let looks = "";
  const push = (text: string, look: string) => {
    for (const l of text.split("\n")) {
      const line = look === "r" ? l : l.replace(/[ \t\u00a0]+/g, " ").trim();
      if (!line.trim()) continue;
      lines.push(line);
      looks += look;
    }
  };
  const flat = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const walk = (el: Element, look: string) => {
    let loose = "";
    const flush = () => {
      push(loose, look);
      loose = "";
    };
    for (const n of el.childNodes) {
      if (n.nodeType === 3) loose += n.nodeValue ?? "";
      if (n.nodeType !== 1) continue;
      const c = n as Element;
      const tag = c.tagName;
      if (tag === "BR") loose += "\n";
      else if (/^(H[1-6]|TR|LI|P|DIV|PRE|UL|OL|TABLE|TBODY|THEAD|TFOOT|BLOCKQUOTE|SECTION|ARTICLE|FIGURE|FIGCAPTION|HR)$/.test(tag) || c.querySelector("br, p, li, tr")) {
        flush();
        if (/^H[1-6]$/.test(tag)) push(flat(c), "h");
        else if (tag === "TR") push([...c.children].map(flat).join("\t"), "r");
        else walk(c, tag === "LI" ? "l" : look);
      } else loose += c.textContent ?? "";
    }
    flush();
  };
  walk(root, "p");
  return { text: lines.join("\n"), looks };
}

export async function extractText(file: Pick<FileRecord, "name" | "formatId">, blob: Blob, opts: ExtractOptions): Promise<Extracted> {
  const id = file.formatId;
  const bytes = async () => new Uint8Array(await blob.arrayBuffer());
  const one = (text: string): Extracted => ({ pages: cap([text]), ocrPages: 0, skippedPages: 0 });

  if (id === "pdf") return pdfText(blob, opts);
  if (IMAGE_FORMATS.has(id)) {
    if (!opts.ocr) return { pages: [""], ocrPages: 0, skippedPages: 1 };
    const { ocrPage } = await import("./ocr");
    const picture = id === "heic" ? await (await import("@/lib/tools/picture")).openPicture(blob) : blob;
    const read = await ocrPage(picture);
    return { pages: cap([read.text]), ocrPages: 1, skippedPages: 0, boxes: [read.words] };
  }
  if (TEXT_FORMATS.has(id)) {
    const text = decodeText(await bytes(), MAX_CHARS * 2).text.replace(/\r\n?/g, "\n");
    const look = id === "md" ? mdLook : id === "csv" || id === "tsv" ? () => "r" : null;
    return { ...one(text), ...(look ? { looks: [looksOf(text, look)] } : {}) };
  }
  if (SHEET_FORMATS.has(id)) {
    const { readBook, display } = await import("@/lib/sheets/book");
    const { model } = readBook(await bytes(), id as "xlsx" | "xls" | "ods");
    // Empty cells and rows keep their place, so line 7 is row 7 and its third part is column C.
    const pages = cap(model.sheets.map((s) => `${s.name}\n${s.rows.map((r) => Array.from(r, (c) => display(c ?? null).replace(/[\t\n\r]+/g, " ")).join("\t").trimEnd()).join("\n")}`.trimEnd()));
    return { pages, ocrPages: 0, skippedPages: 0, looks: pages.map((p) => looksOf(p, (_, i) => (i ? "r" : "h"))) };
  }
  if (id === "cratedoc") {
    const { parseDoc, docText } = await import("@/lib/docs/schema");
    const r = parseDoc(new TextDecoder().decode(await bytes()));
    if (!r.ok) return one("");
    const text = docText(r.doc.content);
    const heads = new Set<string>();
    const find = (n: { type?: string; text?: string; content?: unknown[] }): string => {
      const inside = (n.content ?? []).map((c) => find(c as typeof n)).join("");
      if (n.type === "heading") heads.add(inside);
      return n.text ?? inside;
    };
    find(r.doc.content as Parameters<typeof find>[0]);
    return { ...one(text), looks: [looksOf(text, (l) => (heads.has(l) ? "h" : /^\s*(?:- |\d+\. |\[[ x]\] )/.test(l) ? "l" : l.includes("\t") ? "r" : "p"))] };
  }
  if (id === "epub") return { pages: cap((await import("@/lib/epub/epub")).readEpub(await bytes(), false).text), ocrPages: 0, skippedPages: 0 };
  if (id === "docx" || id === "odt" || id === "doc") {
    const { html } = id === "doc" ? (await import("@/lib/legacy/doc")).readDoc(await bytes()) : id === "odt" ? (await import("@/lib/odf/text")).readOdt(await bytes()) : await (await import("@/lib/docs/word")).importDocx(await bytes());
    const box = new DOMParser().parseFromString(html, "text/html");
    const read = htmlLines(box.body);
    return { ...one(read.text), looks: [read.looks] };
  }
  if (id === "pptx" || id === "odp" || id === "ppt") {
    const { readDeck } = await import("@/lib/slides/outline");
    const deck = await readDeck(id !== "pptx" ? await (await (id === "odp" ? (await import("@/lib/odf/slides")).odpToPptx : (await import("@/lib/legacy/ppt")).pptToPptx)(await bytes(), file.name)).blob.arrayBuffer() : await bytes());
    const pages = cap(
      deck.slides.map((s) => [s.title, ...s.blocks.map((b) => (b.kind === "para" ? b.text : b.rows.map((r) => r.join("\t")).join("\n"))), s.notes ? `Notes: ${s.notes}` : ""].filter(Boolean).join("\n")),
    );
    return { pages, ocrPages: 0, skippedPages: 0, looks: pages.map((p, n) => looksOf(p, (l, i) => (i === 0 && deck.slides[n]?.title ? "h" : l.includes("\t") ? "r" : "p"))) };
  }
  return one("");
}
