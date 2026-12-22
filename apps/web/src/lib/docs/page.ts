import { Extension } from "@tiptap/core";
import { z } from "zod";

/**
 * Page setup for documents: paper size, orientation, margins, a header, a footer and page
 * numbers. Stored as an attribute of the document itself, so it's saved, synced live and
 * undone like any edit. Print/PDF and Word export lay pages out with it; the editor's page
 * view shows where each page ends.
 */

export const PAGE_SIZES = {
  a4: { label: "A4", w: 210, h: 297 },
  letter: { label: "Letter", w: 215.9, h: 279.4 },
  legal: { label: "Legal", w: 215.9, h: 355.6 },
  a5: { label: "A5", w: 148, h: 210 },
} as const;
export type PageSize = keyof typeof PAGE_SIZES;

export const MARGINS = {
  narrow: { label: "Narrow", mm: 12.7 },
  normal: { label: "Normal", mm: 25.4 },
  wide: { label: "Wide", mm: 38.1 },
} as const;
export type MarginPreset = keyof typeof MARGINS;

export const pageSchema = z.object({
  size: z.enum(["a4", "letter", "legal", "a5"]).catch("a4"),
  orientation: z.enum(["portrait", "landscape"]).catch("portrait"),
  margin: z.enum(["narrow", "normal", "wide"]).catch("normal"),
  header: z.string().max(200).catch(""),
  footer: z.string().max(200).catch(""),
  /** "Page X of Y" in the footer. */
  numbers: z.boolean().catch(false),
});
export type PageSetup = z.infer<typeof pageSchema>;

export const DEFAULT_PAGE: PageSetup = { size: "a4", orientation: "portrait", margin: "normal", header: "", footer: "", numbers: false };

/** Reads a stored page setup; anything unreadable falls back field by field. */
export function readPage(raw: unknown): PageSetup | null {
  if (!raw || typeof raw !== "object") return null;
  return pageSchema.parse(raw);
}

/** Width, height and margin in millimetres, with orientation applied. */
export function pageDims(p: PageSetup): { w: number; h: number; m: number } {
  const s = PAGE_SIZES[p.size];
  const [w, h] = p.orientation === "landscape" ? [s.h, s.w] : [s.w, s.h];
  return { w, h, m: MARGINS[p.margin].mm };
}

const cssString = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;

/** @page rules for printing and "Save as PDF", including the header, footer and page numbers. */
export function pageCss(p: PageSetup | null): string {
  if (!p) return "";
  const { w, h, m } = pageDims(p);
  const boxes: string[] = [];
  if (p.header) boxes.push(`@top-center{content:${cssString(p.header)};font:9pt system-ui,sans-serif;color:#555}`);
  if (p.footer) boxes.push(`@bottom-left{content:${cssString(p.footer)};font:9pt system-ui,sans-serif;color:#555}`);
  if (p.numbers) boxes.push(`@bottom-right{content:"Page " counter(page) " of " counter(pages);font:9pt system-ui,sans-serif;color:#555}`);
  return `@page{size:${w}mm ${h}mm;margin:${m}mm;${boxes.join("")}}`;
}

/** Millimetres → Word's twentieths of a point. */
export const mmToTwips = (mm: number) => Math.round((mm / 25.4) * 1440);

/** Nearest preset for a Word section's page size and margin (in twips). */
export function pageFromWord(wTw: number, hTw: number, landscape: boolean, marginTw: number, header = "", footer = "", numbers = false): PageSetup {
  const [pw, ph] = [Math.min(wTw, hTw), Math.max(wTw, hTw)].map((t) => (t / 1440) * 25.4) as [number, number];
  const size = (Object.keys(PAGE_SIZES) as PageSize[]).reduce((best, k) => (Math.abs(PAGE_SIZES[k].w - pw) + Math.abs(PAGE_SIZES[k].h - ph) < Math.abs(PAGE_SIZES[best].w - pw) + Math.abs(PAGE_SIZES[best].h - ph) ? k : best), "a4");
  const mm = (marginTw / 1440) * 25.4;
  const margin = (Object.keys(MARGINS) as MarginPreset[]).reduce((best, k) => (Math.abs(MARGINS[k].mm - mm) < Math.abs(MARGINS[best].mm - mm) ? k : best), "normal");
  return { size, orientation: landscape ? "landscape" : "portrait", margin, header: header.slice(0, 200), footer: footer.slice(0, 200), numbers };
}

/** Lets the document node carry the page setup. */
export const PageAttribute = Extension.create({
  name: "pageSetup",
  addGlobalAttributes() {
    return [{ types: ["doc"], attributes: { page: { default: null, rendered: false }, wordParts: { default: null, rendered: false } } }];
  },
});
