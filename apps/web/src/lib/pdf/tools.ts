import { degrees, EncryptedPDFError, PDFDocument } from "@cantoo/pdf-lib";

/** Something a PDF tool couldn't do, in words for the user. The original file is never touched. */
export class PdfToolError extends Error {}

export type Turn = 0 | 90 | 180 | 270;

/** One page of a new PDF: which page of the source (0-based) and how far to turn it. */
export interface PageEdit {
  from: number;
  turn: Turn;
}

export async function open(bytes: Uint8Array, label = "This PDF"): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError) throw new PdfToolError(`${label} is password-protected. Crate can't change protected PDFs.`);
    throw new PdfToolError(`${label} couldn't be read: ${e instanceof Error ? e.message : "unknown error"}.`);
  }
}

async function build(sources: { doc: PDFDocument; pages: PageEdit[] }[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setProducer("Crate");
  for (const { doc, pages } of sources) {
    const count = doc.getPageCount();
    for (const p of pages) if (p.from < 0 || p.from >= count) throw new PdfToolError(`There's no page ${p.from + 1}; the PDF has ${count}.`);
    const copied = await out.copyPages(
      doc,
      pages.map((p) => p.from),
    );
    copied.forEach((page, i) => {
      const turn = pages[i]!.turn;
      if (turn) page.setRotation(degrees((page.getRotation().angle + turn) % 360));
      out.addPage(page);
    });
  }
  if (out.getPageCount() === 0) throw new PdfToolError("A PDF needs at least one page.");
  return out.save();
}

export async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await open(bytes)).getPageCount();
}

/** A new PDF from chosen pages of one PDF, in any order and turned: covers reorder, rotate, delete and extract. */
export async function rebuild(bytes: Uint8Array, pages: PageEdit[]): Promise<Uint8Array> {
  return build([{ doc: await open(bytes), pages }]);
}

/** Needs a password to open from now on. */
export async function lock(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const doc = await open(bytes);
  doc.encrypt({ userPassword: password, ownerPassword: password, permissions: { printing: "highResolution", modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } });
  return doc.save();
}

/** The same PDF without its password, for someone who knows it. */
export async function unlock(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, password });
  } catch (e) {
    if (e instanceof EncryptedPDFError || /password/i.test(e instanceof Error ? e.message : "")) throw new PdfToolError("That password didn't work.");
    throw new PdfToolError(`This PDF couldn't be unlocked: ${e instanceof Error ? e.message : "unknown error"}.`);
  }
  return doc.save();
}

/** One new PDF per group of (0-based) pages. */
export async function split(bytes: Uint8Array, groups: number[][]): Promise<Uint8Array[]> {
  const doc = await open(bytes);
  const out: Uint8Array[] = [];
  for (const g of groups) out.push(await build([{ doc, pages: g.map((from) => ({ from, turn: 0 })) }]));
  return out;
}

/** Every page of each PDF, in the order given. */
export async function merge(files: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  if (files.length < 2) throw new PdfToolError("Choose at least two PDFs to merge.");
  const sources = [];
  for (const f of files) {
    const doc = await open(f.bytes, `“${f.name}”`);
    sources.push({ doc, pages: doc.getPageIndices().map((from) => ({ from, turn: 0 as Turn })) });
  }
  return build(sources);
}

/**
 * Reads page ranges like "1-3, 5, 8-" (1-based, as people count) into groups of 0-based pages.
 * "8-" runs to the last page. Each comma-separated part is one group.
 */
export function parseRanges(text: string, count: number): { groups: number[][] } | { error: string } {
  const parts = text
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return { error: "Enter pages, like 1-3, 5." };
  const groups: number[][] = [];
  for (const part of parts) {
    const m = /^(\d+)?\s*(?:(-|–)\s*(\d+)?)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) return { error: `“${part}” isn't a page or a range. Use numbers like 2 or 4-7.` };
    const a = m[1] ? Number(m[1]) : 1;
    const b = m[2] ? (m[3] ? Number(m[3]) : count) : a;
    if (a < 1 || b < 1) return { error: "Pages start at 1." };
    if (a > count || b > count) return { error: `This PDF has ${count} page${count === 1 ? "" : "s"}; “${part}” goes past the end.` };
    if (a > b) return { error: `“${part}” runs backwards. Write it as ${b}-${a}.` };
    groups.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  return { groups };
}

/** "1-3, 5" for 0-based pages [0,1,2,4]: used in file names. */
export function describePages(pages: number[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < pages.length) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j]! + 1) j++;
    out.push(i === j ? `${pages[i]! + 1}` : `${pages[i]! + 1}-${pages[j]! + 1}`);
    i = j + 1;
  }
  return out.join(", ");
}

/** Groups of `size` pages: 0-based. */
export function everyN(count: number, size: number): number[][] {
  const out: number[][] = [];
  for (let s = 0; s < count; s += size) out.push(Array.from({ length: Math.min(size, count - s) }, (_, i) => s + i));
  return out;
}
