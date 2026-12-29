import { decodeText, splitName, type FileRecord } from "@crate/file-core";
import { openPicture, type Picture } from "@/lib/tools/picture";
import type { JSONContent } from "@tiptap/core";
import type { Cell } from "@/lib/sheets/book";

/**
 * File conversion that runs entirely on this device. Each source format lists only targets Crate
 * really produces, with a note on what the target can't hold. Sources are read, never changed.
 */

export type TargetId = "pptx" | "xlsx" | "ods" | "csv" | "tsv" | "json" | "yaml" | "cratedoc" | "docx" | "md" | "txt" | "html" | "png" | "jpeg" | "webp" | "pdf" | "png-pages" | "jpeg-pages";

export interface Target {
  id: TargetId;
  label: string;
  ext: string;
  /** What changes or is lost, in plain words. */
  note: string;
  /** Makes one file per page. */
  perPage?: boolean;
}

export interface Output {
  name: string;
  blob: Blob;
}

export interface Result {
  outputs: Output[];
  /** Things this particular file had that the result doesn't keep. */
  notes: string[];
}

export class ConvertError extends Error {}

/** All that is read about a file: converting works on ones outside the library too. */
export type Source = Pick<FileRecord, "name" | "formatId">;

export type Progress = (done: number, total: number) => void;

const SHEETS = new Set(["csv", "tsv", "xlsx", "xls", "ods"]);
export const IMAGES = new Set(["png", "jpeg", "gif", "webp", "heic"]);
const DOCS = new Set(["cratedoc", "docx", "odt", "doc", "md", "txt"]);
const DECKS = new Set(["pptx", "odp", "ppt"]);
export const MAX_PDF_PAGES = 300;

const T: Record<TargetId, Target> = {
  xlsx: { id: "xlsx", label: "Excel workbook", ext: "xlsx", note: "Keeps values, formulas (not recalculated), number formats, merged cells and column widths. Charts, images and conditional formatting aren't kept." },
  ods: { id: "ods", label: "OpenDocument spreadsheet", ext: "ods", note: "Keeps values, formulas (not recalculated), number formats and merged cells. Charts, images and conditional formatting aren't kept." },
  csv: { id: "csv", label: "CSV", ext: "csv", note: "Only the first sheet, as the values you see. Formulas, formatting and other sheets aren't kept." },
  tsv: { id: "tsv", label: "Tab-separated text", ext: "tsv", note: "Only the first sheet, as the values you see. Formulas, formatting and other sheets aren't kept." },
  json: { id: "json", label: "JSON", ext: "json", note: "" },
  yaml: { id: "yaml", label: "YAML", ext: "yaml", note: "The same data written as YAML." },
  cratedoc: { id: "cratedoc", label: "Crate document", ext: "cratedoc", note: "An editable document. Headings, lists, tables, links and images are kept; fonts, colours and page layout aren't." },
  docx: { id: "docx", label: "Word document", ext: "docx", note: "Headings, lists, tables, links and images. Page layout is Word's default." },
  pptx: { id: "pptx", label: "PowerPoint deck", ext: "pptx", note: "Text, pictures, tables, common shapes, backgrounds and speaker notes. Animations, video and free-drawn shapes aren't kept." },
  md: { id: "md", label: "Markdown", ext: "md", note: "Headings, lists, tables, links and emphasis. Underline and images stored inside the document aren't kept." },
  txt: { id: "txt", label: "Plain text", ext: "txt", note: "Text only: all formatting, tables and images are dropped." },
  html: { id: "html", label: "Web page (HTML)", ext: "html", note: "A standalone page that opens in any browser. Fonts and page layout aren't kept." },
  png: { id: "png", label: "PNG image", ext: "png", note: "Lossless. Animated GIFs keep only their first frame." },
  jpeg: { id: "jpeg", label: "JPEG image", ext: "jpg", note: "Smaller, with some loss of quality. Transparent areas become white; animated GIFs keep only their first frame." },
  webp: { id: "webp", label: "WebP image", ext: "webp", note: "Small and widely supported. Animated GIFs keep only their first frame." },
  pdf: { id: "pdf", label: "PDF", ext: "pdf", note: "One page, the size of the image. Animated GIFs keep only their first frame." },
  "png-pages": { id: "png-pages", label: "PNG image of each page", ext: "png", perPage: true, note: "One image per page at 144 dpi. Text in the images can't be selected or searched." },
  "jpeg-pages": { id: "jpeg-pages", label: "JPEG image of each page", ext: "jpg", perPage: true, note: "One smaller image per page at 144 dpi, with some loss of quality." },
};

let webpOk: boolean | null = null;
/** Safari can't write WebP: its canvas quietly returns PNG instead, so WebP is offered only where it works. */
function canWriteWebp(): boolean {
  if (typeof document === "undefined") return false;
  if (webpOk === null) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    webpOk = c.toDataURL("image/webp").startsWith("data:image/webp");
  }
  return webpOk;
}

/** The conversions Crate can do for a format, best first. Empty if none. */
export function targetsFor(formatId: string): Target[] {
  const ids: TargetId[] = [];
  if (SHEETS.has(formatId)) ids.push("xlsx", "ods", "pdf", "csv", "tsv", "json");
  else if (formatId === "json") ids.push("yaml", "csv");
  else if (formatId === "yaml") ids.push("json");
  else if (formatId === "cratedoc") ids.push("docx", "pdf", "pptx", "md", "html", "txt");
  else if (formatId === "docx") ids.push("pdf", "pptx", "cratedoc", "md", "html", "txt");
  else if (formatId === "odt" || formatId === "doc") ids.push("docx", "pdf", "cratedoc", "md", "html", "txt");
  else if (formatId === "md") ids.push("docx", "pdf", "pptx", "cratedoc", "html");
  else if (formatId === "txt") ids.push("docx", "pdf", "cratedoc");
  else if (formatId === "pptx") ids.push("pdf");
  else if (formatId === "odp" || formatId === "ppt") ids.push("pptx", "pdf");
  else if (formatId === "heic") ids.push("jpeg", "png", "pdf", ...(canWriteWebp() ? (["webp"] as const) : []));
  else if (IMAGES.has(formatId)) ids.push("pdf", "png", "jpeg", ...(canWriteWebp() ? (["webp"] as const) : []));
  else if (formatId === "pdf") ids.push("docx", "cratedoc", "txt", "png-pages", "jpeg-pages");
  const own: Record<string, TargetId> = { xlsx: "xlsx", ods: "ods", csv: "csv", tsv: "tsv", png: "png", jpeg: "jpeg", webp: "webp", cratedoc: "cratedoc" };
  return ids.filter((id) => id !== own[formatId]).map((id) => (id === "pdf" && !IMAGES.has(formatId) ? { ...T.pdf, note: SHEETS.has(formatId) ? TO_PDF.sheet : DECKS.has(formatId) ? TO_PDF.slides : TO_PDF.doc } : id === "pptx" && DOCS.has(formatId) ? { ...T.pptx, note: DOC_TO_PPTX } : formatId === "pdf" && PDF_TEXT_NOTES[id] ? { ...T[id], note: PDF_TEXT_NOTES[id] } : formatId === "csv" || formatId === "tsv" ? sheetNoteForText(T[id]) : T[id]));
}

const DOC_TO_PPTX = "A new slide at each main heading, or at each divider line. Headings, text, lists, the first table and the first picture of each slide are kept; fonts and colours aren't.";

const TO_PDF = {
  doc: "Text you can select and search, with headings, lists, tables, links' words and pictures. Fonts become Times, Helvetica or Courier, so lines and pages can break in other places than in Word.",
  sheet: "Every sheet as a table of the values you see, on sideways A4 pages. Wide sheets are made smaller to fit. Charts, colours and pictures aren't kept.",
  slides: "One page per slide, drawn from Crate's preview. Animations, video and notes aren't kept.",
};

/** From a PDF, Crate takes the text (reading scanned pages with OCR); the layout can't come along. */
const PDF_TEXT_NOTES: Partial<Record<TargetId, string>> = {
  docx: "The text, paragraph by paragraph, with a page break for each PDF page. Fonts, columns, tables and images aren't kept. Scanned pages are read with OCR (English), up to 30 pages.",
  cratedoc: "An editable document of the PDF's text, a page break for each page. Fonts, columns, tables and images aren't kept. Scanned pages are read with OCR (English), up to 30 pages.",
  txt: "The PDF's text, page by page, without layout. Scanned pages are read with OCR (English), up to 30 pages.",
};

/**
 * A PDF page's text as paragraphs. Blank lines always split. A line break inside a block is joined
 * only when the line looks wrapped (long, close to the page's widest line); short lines such as
 * table rows, addresses and headings stay on their own.
 */
export function pageParagraphs(text: string): string[] {
  const out: string[] = [];
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const wide = Math.max(...lines.map((l) => l.length));
    const wrapAt = Math.max(wide * 0.6, 40);
    let cur = lines[0]!;
    for (let i = 1; i < lines.length; i++) {
      const prev = lines[i - 1]!;
      if (prev.length >= wrapAt && !/[:.!?]$/.test(prev)) cur = cur.endsWith("-") && /^[a-z]/.test(lines[i]!) ? cur.slice(0, -1) + lines[i] : `${cur} ${lines[i]}`;
      else {
        out.push(cur);
        cur = lines[i]!;
      }
    }
    out.push(cur);
  }
  return out;
}

/** From CSV or TSV there are no formulas or formatting to lose. */
function sheetNoteForText(t: Target): Target {
  if (t.id === "xlsx" || t.id === "ods") return { ...t, note: "One sheet. Numbers and TRUE/FALSE become real values; everything else stays text." };
  if (t.id === "csv" || t.id === "tsv") return { ...t, note: "The same rows with a different separator." };
  return t;
}

export const canConvert = (f: FileRecord) => targetsFor(f.formatId).length > 0;

const text = async (blob: Blob) => decodeText(new Uint8Array(await blob.arrayBuffer()), Number.MAX_SAFE_INTEGER).text;
const out = (base: string, t: Target, data: BlobPart, type: string): Output => ({ name: `${base}.${t.ext}`, blob: new Blob([data], { type }) });

/* ---------- spreadsheets ---------- */

function typed(v: string): Cell | null {
  if (v === "") return null;
  // Plain numbers only: no leading zeros (IDs, phone numbers) and nothing Excel would read as a formula.
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(v) && v.length < 16) return { v: Number(v) };
  if (/^(true|false)$/i.test(v)) return { v: v.toLowerCase() === "true" };
  return { v };
}

async function sheet(file: Source, blob: Blob, t: Target, onProgress?: Progress): Promise<Result> {
  const { readBook, writeBook, display, mimeFor } = await import("@/lib/sheets/book");
  const source = file.formatId as "csv" | "tsv" | "xlsx" | "xls" | "ods";
  const { model, base, fidelity } = readBook(new Uint8Array(await blob.arrayBuffer()), source);
  const name = splitName(file.name).base;
  if (t.id === "pdf") {
    const [{ htmlToPdf, A4 }, { sheetTableHtml }] = await Promise.all([import("@/lib/pdf/from-html"), import("@/lib/print")]);
    const html = model.sheets.map((s) => sheetTableHtml(s.name, s.rows.map((r) => r.map((c) => (c ? (typeof c.v === "number" && !c.z ? c.v : display(c)) : null))))).join('<div class="crate-page-break"></div>');
    return pdfResult(name, await htmlToPdf(html, name, { kind: "sheet", paper: { width: A4.height, height: A4.width, margin: 45, numbers: true }, onProgress }));
  }
  const notes = [...(fidelity.rewrite ?? fidelity.lost)];
  if ((t.id === "csv" || t.id === "tsv" || t.id === "json") && model.sheets.length > 1) notes.push(`Only the first sheet, “${model.sheets[0]!.name}”, was converted; ${model.sheets.length - 1} other sheet${model.sheets.length === 2 ? " isn't" : "s aren't"} included.`);
  if (t.id === "json") {
    const [head = [], ...rows] = model.sheets[0]!.rows;
    const keys = Array.from({ length: Math.max(head.length, ...rows.map((r) => r.length)) }, (_, i) => display(head[i] ?? null).trim() || `Column ${i + 1}`);
    const seen = new Map<string, number>();
    const unique = keys.map((k) => {
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      return n > 1 ? `${k} (${n})` : k;
    });
    const data = rows.map((r) => Object.fromEntries(unique.map((k, i) => [k, r[i]?.v ?? null])));
    notes.push("The first row was used as the field names.");
    return { outputs: [out(name, t, JSON.stringify(data, null, 2) + "\n", "application/json")], notes };
  }
  const bookType = t.id as "xlsx" | "ods" | "csv" | "tsv";
  const fromText = source === "csv" || source === "tsv";
  const shaped = fromText && (bookType === "xlsx" || bookType === "ods") ? { ...model, sheets: model.sheets.map((s) => ({ ...s, name: "Sheet1", rows: s.rows.map((r) => r.map((c) => (c && typeof c.v === "string" ? typed(c.v) : c))) })) } : model;
  if (model.reencoded) notes.push("The file wasn't UTF-8; the result is UTF-8.");
  return { outputs: [out(name, t, writeBook(shaped, base, bookType), mimeFor[bookType])], notes };
}

/* ---------- JSON and YAML ---------- */

export function toCsv(value: unknown): string {
  const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const quote = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  if (!Array.isArray(value) || value.length === 0) throw new ConvertError("Only a JSON list (an array of objects or of rows) can become CSV.");
  let rows: string[][];
  if (value.every((r) => Array.isArray(r))) rows = (value as unknown[][]).map((r) => r.map(cell));
  else if (value.every((r) => r && typeof r === "object" && !Array.isArray(r))) {
    const keys = [...new Set(value.flatMap((r) => Object.keys(r as object)))];
    rows = [keys, ...value.map((r) => keys.map((k) => cell((r as Record<string, unknown>)[k])))];
  } else throw new ConvertError("Every item in the list must be an object, or every item a row (an array), to become CSV.");
  return rows.map((r) => r.map(quote).join(",")).join("\n") + "\n";
}

async function data(file: Source, blob: Blob, t: Target): Promise<Result> {
  const { parseJson, parseYaml } = await import("@/lib/viewers/parse");
  const name = splitName(file.name).base;
  const parsed = file.formatId === "yaml" ? parseYaml(await text(blob)) : parseJson(await text(blob));
  if (!parsed.ok) throw new ConvertError(`This file couldn't be read: ${parsed.error.message}`);
  if (t.id === "yaml") {
    const YAML = await import("yaml");
    return { outputs: [out(name, t, YAML.stringify(parsed.value), "application/yaml")], notes: [] };
  }
  if (t.id === "json") return { outputs: [out(name, t, JSON.stringify(parsed.value, null, 2) + "\n", "application/json")], notes: ["YAML comments aren't kept, and repeated (anchored) values are written out in full."] };
  const notes = Array.isArray(parsed.value) && parsed.value.some((r) => r && typeof r === "object" && Object.values(r).some((v) => v && typeof v === "object")) ? ["Nested values were written into their cells as JSON."] : [];
  return { outputs: [out(name, t, toCsv(parsed.value), "text/csv")], notes };
}

/* ---------- documents ---------- */

function textToDoc(s: string): JSONContent {
  const paras = s.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  return {
    type: "doc",
    content: paras.map((p) => {
      const lines = p.split("\n");
      const content: JSONContent[] = [];
      lines.forEach((l, i) => {
        if (i) content.push({ type: "hardBreak" });
        if (l) content.push({ type: "text", text: l });
      });
      return content.length ? { type: "paragraph", content } : { type: "paragraph" };
    }),
  };
}

async function markdownHtml(md: string): Promise<string> {
  const [{ createElement }, { renderToStaticMarkup }, { default: Markdown }, { default: gfm }] = await Promise.all([import("react"), import("react-dom/server"), import("react-markdown"), import("remark-gfm")]);
  // Raw HTML in the Markdown is escaped, not rendered, and unsafe link schemes are removed.
  return renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [gfm] }, md));
}

function page(title: string, body: string): string {
  const esc = title.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc}</title>
<style>body{max-width:72ch;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui,sans-serif;color:#1a1a1a}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.3em .6em}img{max-width:100%}pre{background:#f4f4f4;padding:1em;overflow:auto}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

/** What to say about a PDF made here. */
function pdfResult(name: string, r: { pdf: Uint8Array<ArrayBuffer>; drawnLetters: boolean; lostPictures: number }, notes: string[] = []): Result {
  if (r.drawnLetters) notes.push("Letters outside the PDF's built-in fonts (Hindi, emoji and others) are drawn as pictures: they look right, but can't be searched or copied.");
  if (r.lostPictures) notes.push(`${r.lostPictures} picture${r.lostPictures === 1 ? " is" : "s are"} missing: this browser can't read ${r.lostPictures === 1 ? "it" : "them"}.`);
  return { outputs: [{ name: `${name}.pdf`, blob: new Blob([r.pdf], { type: "application/pdf" }) }], notes };
}

async function slides(file: Source, blob: Blob, t: Target): Promise<Result> {
  const name = splitName(file.name).base;
  const notes: string[] = [];
  if (file.formatId !== "pptx") {
    const read = file.formatId === "odp" ? (await import("@/lib/odf/slides")).odpToPptx : (await import("@/lib/legacy/ppt")).pptToPptx;
    const made = await read(new Uint8Array(await blob.arrayBuffer()), name);
    notes.push(...made.notKept.map((n) => `Not kept exactly: ${n}.`));
    if (t.id === "pptx") return { outputs: [{ name: `${name}.pptx`, blob: made.blob }], notes };
    blob = made.blob;
  }
  const [{ readDeck }, { renderSlides }, { presentationToPdf }] = await Promise.all([import("@/lib/slides/outline"), import("@/lib/slides/preview"), import("@/lib/slides/to-pdf")]);
  const bytes = await blob.arrayBuffer();
  const deck = await readDeck(bytes);
  const html = await renderSlides(bytes, deck).catch(() => null);
  const r = await presentationToPdf(deck, html, name);
  return { outputs: [{ name: `${name}.pdf`, blob: new Blob([r.pdf], { type: "application/pdf" }) }], notes: r.textOnly ? [...notes, `${r.textOnly} slide${r.textOnly === 1 ? "" : "s"} couldn't be drawn in this browser, so ${r.textOnly === 1 ? "its page has" : "their pages have"} the text and tables only.`] : notes };
}

async function doc(file: Source, blob: Blob, t: Target, onProgress?: Progress): Promise<Result> {
  const name = splitName(file.name).base;
  const notes: string[] = [];
  // Markdown straight to HTML keeps everything Markdown has; no need to pass through a document.
  if (file.formatId === "md" && t.id === "html") return { outputs: [out(name, t, page(name, await markdownHtml(await text(blob))), "text/html")], notes };

  const [{ generateJSON }, schema] = await Promise.all([import("@tiptap/core"), import("@/lib/docs/schema")]);
  let content: JSONContent;
  if (file.formatId === "cratedoc") {
    const r = schema.parseDoc(await text(blob));
    if (!r.ok) throw new ConvertError(r.message);
    content = r.doc.content;
  } else if (file.formatId === "docx") {
    const { importDocx } = await import("@/lib/docs/word");
    let r;
    try {
      r = await importDocx(new Uint8Array(await blob.arrayBuffer()));
    } catch (e) {
      throw new ConvertError(`This Word document couldn't be read. It may be damaged or password-protected. (${e instanceof Error ? e.message : e})`);
    }
    notes.push(...r.notKept.map((n) => `Not kept from the Word file: ${n}.`));
    content = generateJSON(r.html, schema.docExtensions());
    if (r.page) content.attrs = { ...content.attrs, page: r.page };
  } else if (file.formatId === "odt" || file.formatId === "doc") {
    const old = file.formatId === "doc";
    const read = old ? (await import("@/lib/legacy/doc")).readDoc : (await import("@/lib/odf/text")).readOdt;
    let r;
    try {
      r = read(new Uint8Array(await blob.arrayBuffer()));
    } catch (e) {
      throw new ConvertError(`This ${old ? "old Word document" : "OpenDocument text"} couldn't be read. ${e instanceof Error ? e.message : e}`);
    }
    notes.push(...r.notKept.map((n) => `Not kept from the file: ${n}.`));
    content = generateJSON(r.html, schema.docExtensions());
    if (r.page) content.attrs = { ...content.attrs, page: r.page };
  } else if (file.formatId === "md") {
    content = generateJSON(await markdownHtml(await text(blob)), schema.docExtensions());
  } else {
    content = textToDoc(await text(blob));
  }

  if (t.id === "pdf") {
    const [{ htmlToPdf, A4, mm }, { docHtml }, { readPage, pageDims }] = await Promise.all([import("@/lib/pdf/from-html"), import("@/lib/docs/markdown"), import("@/lib/docs/page")]);
    const setup = readPage(content.attrs?.page);
    const d = setup && pageDims(setup);
    const paper = setup && d ? { width: mm(d.w), height: mm(d.h), margin: mm(d.m), header: setup.header, footer: setup.footer, numbers: setup.numbers } : A4;
    return pdfResult(name, await htmlToPdf(docHtml(content), name, { paper, onProgress }), notes);
  }
  if (t.id === "cratedoc") return { outputs: [{ name: `${name}.${t.ext}`, blob: schema.serializeDoc(content) }], notes };
  if (t.id === "txt") return { outputs: [out(name, t, schema.docText(content) + "\n", "text/plain")], notes };
  if (t.id === "md") {
    const { exportMarkdown } = await import("@/lib/docs/markdown");
    const r = exportMarkdown(content);
    return { outputs: [out(name, t, r.text, "text/markdown")], notes: [...notes, ...r.skipped.map((s) => `Not kept in Markdown: ${s}.`)] };
  }
  if (t.id === "html") {
    const { docHtml } = await import("@/lib/docs/markdown");
    return { outputs: [out(name, t, page(name, docHtml(content)), "text/html")], notes };
  }
  if (t.id === "pptx") {
    const { docToPptx } = await import("@/lib/docs/to-pptx");
    const r = await docToPptx(content, name);
    return { outputs: [{ name: `${name}.pptx`, blob: r.blob }], notes: [...notes, ...r.skipped.map((s) => `Not kept in PowerPoint: ${s}.`)] };
  }
  const { exportDocx } = await import("@/lib/docs/word");
  const r = await exportDocx(content, name);
  return { outputs: [{ name: `${name}.docx`, blob: r.blob }], notes: [...notes, ...r.skipped.map((s) => `Not kept in Word: ${s}.`)] };
}

/* ---------- images ---------- */

async function bitmap(blob: Blob): Promise<Picture> {
  try {
    return await openPicture(blob);
  } catch {
    throw new ConvertError("This image couldn't be decoded. It may be damaged.");
  }
}

const letGo = (p: Picture) => "close" in p && p.close();

function encode(bmp: Picture, type: "image/png" | "image/jpeg" | "image/webp", quality = 0.9): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(bmp, 0, 0);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b && b.type === type ? resolve(b) : reject(new ConvertError(b ? `This browser can't write ${type.slice(6).toUpperCase()} images.` : "The image is too large for this browser to convert."))), type, quality),
  );
}

/** Each image becomes one page the size of the image (96 px per inch). JPEGs are embedded as they are. */
export async function imagesToPdf(images: { formatId: string; blob: Blob }[], onProgress?: Progress): Promise<Blob> {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setProducer("Crate");
  for (const [i, im] of images.entries()) {
    const bytes = new Uint8Array(await im.blob.arrayBuffer());
    let embedded;
    try {
      if (im.formatId === "jpeg") embedded = await pdf.embedJpg(bytes);
      else if (im.formatId === "png") embedded = await pdf.embedPng(bytes);
      else {
        const bmp = await bitmap(im.blob);
        embedded = await pdf.embedPng(new Uint8Array(await (await encode(bmp, "image/png")).arrayBuffer()));
        letGo(bmp);
      }
    } catch (e) {
      if (e instanceof ConvertError) throw e;
      throw new ConvertError(`Image ${i + 1} couldn't be added: ${e instanceof Error ? e.message : "unknown error"}.`);
    }
    const w = embedded.width * 0.75;
    const h = embedded.height * 0.75;
    pdf.addPage([w, h]).drawImage(embedded, { x: 0, y: 0, width: w, height: h });
    onProgress?.(i + 1, images.length);
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
}

async function image(file: Source, blob: Blob, t: Target): Promise<Result> {
  const name = splitName(file.name).base;
  if (t.id === "pdf") return { outputs: [{ name: `${name}.pdf`, blob: await imagesToPdf([{ formatId: file.formatId, blob }]) }], notes: [] };
  const bmp = await bitmap(blob);
  try {
    const type = t.id === "png" ? "image/png" : t.id === "jpeg" ? "image/jpeg" : "image/webp";
    return { outputs: [{ name: `${name}.${t.ext}`, blob: await encode(bmp, type) }], notes: [] };
  } finally {
    letGo(bmp);
  }
}

/* ---------- PDF ---------- */

async function pdfText(file: Source, blob: Blob, t: Target, onProgress?: Progress): Promise<Result> {
  const name = splitName(file.name).base;
  const { extractText } = await import("@/lib/search/extract");
  let read;
  try {
    read = await extractText(file, blob, { ocr: true, onProgress });
  } catch {
    throw new ConvertError("This PDF couldn't be opened. It may be damaged or password-protected.");
  }
  const { pages, ocrPages, skippedPages } = read;
  if (!pages.some((p) => p.trim())) throw new ConvertError("No text could be read from this PDF, even with OCR.");
  const notes: string[] = [];
  if (ocrPages) notes.push(`${ocrPages} scanned page${ocrPages === 1 ? " was" : "s were"} read with OCR; check names and numbers.`);
  if (skippedPages) notes.push(`${skippedPages} scanned page${skippedPages === 1 ? " is" : "s are"} beyond the OCR limit and empty in the result.`);
  if (t.id === "txt") return { outputs: [out(name, t, pages.map((p) => p.trim()).join("\n\n\f\n\n") + "\n", "text/plain")], notes };
  const content: JSONContent[] = [];
  pages.forEach((p, i) => {
    if (i > 0) content.push({ type: "pageBreak" });
    const paras = pageParagraphs(p);
    for (const para of paras.length ? paras : [""]) content.push(para ? { type: "paragraph", content: [{ type: "text", text: para }] } : { type: "paragraph" });
  });
  const docJson: JSONContent = { type: "doc", content };
  if (t.id === "cratedoc") {
    const { serializeDoc } = await import("@/lib/docs/schema");
    return { outputs: [{ name: `${name}.cratedoc`, blob: serializeDoc(docJson) }], notes };
  }
  const { exportDocx } = await import("@/lib/docs/word");
  return { outputs: [{ name: `${name}.docx`, blob: (await exportDocx(docJson, name)).blob }], notes };
}

async function pdf(file: Source, blob: Blob, t: Target, onProgress?: Progress): Promise<Result> {
  if (t.id === "txt" || t.id === "docx" || t.id === "cratedoc") return pdfText(file, blob, t, onProgress);
  const name = splitName(file.name).base;
  const pdfjs = await import("pdfjs-dist");
  const ASSETS = "/vendor/pdfjs";
  pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: `${ASSETS}/cmaps/`, standardFontDataUrl: `${ASSETS}/standard_fonts/`, wasmUrl: `${ASSETS}/wasm/`, iccUrl: `${ASSETS}/iccs/`, enableXfa: false });
  task.onPassword = () => void task.destroy();
  try {
    let doc;
    try {
      doc = await task.promise;
    } catch {
      throw new ConvertError("This PDF couldn't be opened. It may be damaged or password-protected.");
    }
    const n = doc.numPages;
    if (n > MAX_PDF_PAGES) throw new ConvertError(`This PDF has ${n} pages; Crate makes images of at most ${MAX_PDF_PAGES} at once. Extract fewer pages with PDF tools first.`);
    const type = t.id === "png-pages" ? "image/png" : "image/jpeg";
    const outputs: Output[] = [];
    const digits = String(n).length;
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 2 });
      const c = document.createElement("canvas");
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      await page.render({ canvas: c, viewport: vp, background: "#ffffff" }).promise;
      const b = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.88));
      if (!b) throw new ConvertError(`Page ${i} is too large for this browser to turn into an image.`);
      outputs.push({ name: `${name} page ${String(i).padStart(digits, "0")}.${t.ext}`, blob: b });
      c.width = c.height = 0;
      page.cleanup();
      onProgress?.(i, n);
    }
    return { outputs, notes: [] };
  } finally {
    await task.destroy();
  }
}

/** Converts one file. Throws ConvertError with a message for the user; the source is never written. */
export async function convert(file: Source, blob: Blob, target: TargetId, onProgress?: Progress): Promise<Result> {
  const t = targetsFor(file.formatId).find((x) => x.id === target);
  if (!t) throw new ConvertError("Crate can't make that from this kind of file.");
  try {
    if (SHEETS.has(file.formatId)) return await sheet(file, blob, t, onProgress);
    if (file.formatId === "json" || file.formatId === "yaml") return await data(file, blob, t);
    if (DOCS.has(file.formatId)) return await doc(file, blob, t, onProgress);
    if (DECKS.has(file.formatId)) return await slides(file, blob, t);
    if (IMAGES.has(file.formatId)) return await image(file, blob, t);
    return await pdf(file, blob, t, onProgress);
  } catch (e) {
    if (e instanceof ConvertError) throw e;
    throw new ConvertError(`The conversion failed: ${e instanceof Error ? e.message : "unknown error"}. The original is unchanged.`);
  }
}
