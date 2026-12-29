import { decodeText, type FileRecord } from "@crate/file-core";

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
      // A page with (almost) no text layer is most likely a scan: read it with OCR.
      if (text.replace(/\s/g, "").length < 20) {
        if (opts.ocr && ocrPages < MAX_OCR_PAGES) {
          const view = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.min(4000, Math.round(view.width));
          canvas.height = Math.min(5600, Math.round(view.height));
          await page.render({ canvas, viewport: view }).promise;
          const { ocrImage } = await import("./ocr");
          const read = await ocrImage(canvas);
          canvas.width = canvas.height = 0;
          if (read) {
            text = read;
            ocrPages++;
          }
        } else skippedPages++;
      }
      pages.push(text);
      page.cleanup();
      opts.onProgress?.(i, doc.numPages);
    }
    return { pages: cap(pages), ocrPages, skippedPages };
  } finally {
    void task.destroy();
  }
}

export async function extractText(file: Pick<FileRecord, "name" | "formatId">, blob: Blob, opts: ExtractOptions): Promise<Extracted> {
  const id = file.formatId;
  const bytes = async () => new Uint8Array(await blob.arrayBuffer());
  const one = (text: string): Extracted => ({ pages: cap([text]), ocrPages: 0, skippedPages: 0 });

  if (id === "pdf") return pdfText(blob, opts);
  if (IMAGE_FORMATS.has(id)) {
    if (!opts.ocr) return { pages: [""], ocrPages: 0, skippedPages: 1 };
    const { ocrImage } = await import("./ocr");
    const picture = id === "heic" ? await (await import("@/lib/tools/picture")).openPicture(blob) : blob;
    return { pages: cap([await ocrImage(picture)]), ocrPages: 1, skippedPages: 0 };
  }
  if (TEXT_FORMATS.has(id)) return one(decodeText(await bytes(), MAX_CHARS * 2).text);
  if (SHEET_FORMATS.has(id)) {
    const { readBook, display } = await import("@/lib/sheets/book");
    const { model } = readBook(await bytes(), id as "xlsx" | "xls" | "ods");
    return {
      pages: cap(model.sheets.map((s) => `${s.name}\n` + s.rows.map((r) => r.map((c) => display(c ?? null)).filter(Boolean).join("\t")).filter(Boolean).join("\n"))),
      ocrPages: 0,
      skippedPages: 0,
    };
  }
  if (id === "cratedoc") {
    const { parseDoc, docText } = await import("@/lib/docs/schema");
    const r = parseDoc(new TextDecoder().decode(await bytes()));
    return one(r.ok ? docText(r.doc.content) : "");
  }
  if (id === "epub") return { pages: cap((await import("@/lib/epub/epub")).readEpub(await bytes(), false).text), ocrPages: 0, skippedPages: 0 };
  if (id === "docx" || id === "odt" || id === "doc") {
    const { html } = id === "doc" ? (await import("@/lib/legacy/doc")).readDoc(await bytes()) : id === "odt" ? (await import("@/lib/odf/text")).readOdt(await bytes()) : await (await import("@/lib/docs/word")).importDocx(await bytes());
    const box = new DOMParser().parseFromString(html, "text/html");
    box.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, tr").forEach((el) => el.append("\n"));
    return one(box.body.textContent ?? "");
  }
  if (id === "pptx" || id === "odp" || id === "ppt") {
    const { readDeck } = await import("@/lib/slides/outline");
    const deck = await readDeck(id !== "pptx" ? await (await (id === "odp" ? (await import("@/lib/odf/slides")).odpToPptx : (await import("@/lib/legacy/ppt")).pptToPptx)(await bytes(), file.name)).blob.arrayBuffer() : await bytes());
    return {
      pages: cap(
        deck.slides.map((s) =>
          [s.title, ...s.blocks.map((b) => (b.kind === "para" ? b.text : b.rows.map((r) => r.join("\t")).join("\n"))), s.notes ? `Notes: ${s.notes}` : ""].filter(Boolean).join("\n"),
        ),
      ),
      ocrPages: 0,
      skippedPages: 0,
    };
  }
  return one("");
}
