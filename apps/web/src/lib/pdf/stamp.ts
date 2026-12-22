import { degrees, rgb, StandardFonts, type PDFDocument, type PDFFont, type PDFPage } from "@cantoo/pdf-lib";

/** Words across every page, and page numbers. */
export interface Watermark {
  text: string;
  /** Points. */
  size: number;
  /** Degrees, turning anticlockwise. */
  angle: number;
  opacity: number;
  color: string;
}
export type Corner = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
export interface Numbers {
  at: Corner;
  /** `{n}` is the page and `{total}` the last number. */
  format: string;
  first: number;
  /** Leaves the cover page alone. */
  skipFirst: boolean;
  size: number;
}

/** Where a point on the page as you see it falls in the PDF's own coordinates, which ignore the page's turn. */
export function seen(page: PDFPage) {
  const { x, y, width: w, height: h } = page.getCropBox();
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  const side = turn === 90 || turn === 270;
  return {
    width: side ? h : w,
    height: side ? w : h,
    turn,
    at: (vx: number, vy: number) => (turn === 90 ? { x: x + w - vy, y: y + vx } : turn === 180 ? { x: x + w - vx, y: y + h - vy } : turn === 270 ? { x: x + vy, y: y + h - vx } : { x: x + vx, y: y + vy }),
  };
}

const colour = (hex: string) => rgb(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));

/** Text as an image, for writing the PDF's built-in fonts don't have (Hindi, emoji, ₹). */
export async function pictureOf(text: string, css: { font: string; color: string }): Promise<{ png: Uint8Array; width: number; ascent: number; descent: number }> {
  const SCALE = 4;
  const c = document.createElement("canvas");
  const measure = c.getContext("2d")!;
  measure.font = css.font;
  const m = measure.measureText(text);
  const ascent = Math.max(m.fontBoundingBoxAscent, m.actualBoundingBoxAscent);
  const descent = Math.max(m.fontBoundingBoxDescent, m.actualBoundingBoxDescent);
  const width = Math.max(1, m.width);
  c.width = Math.ceil(width * SCALE);
  c.height = Math.max(1, Math.ceil((ascent + descent) * SCALE));
  const ctx = c.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  ctx.font = css.font;
  ctx.fillStyle = css.color;
  ctx.fillText(text, 0, ascent);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("The browser wouldn't draw these letters.");
  return { png: new Uint8Array(await blob.arrayBuffer()), width, ascent, descent };
}

export const canWrite = (font: PDFFont, text: string) => {
  const set = new Set(font.getCharacterSet());
  return [...text].every((c) => set.has(c.codePointAt(0)!));
};

export async function stamp(doc: PDFDocument, mark: Watermark | null, numbers: Numbers | null): Promise<void> {
  const pages = doc.getPages();
  if (mark?.text.trim()) {
    const text = mark.text.trim();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const plain = canWrite(font, text);
    const pic = plain ? null : await pictureOf(text, { font: `700 ${mark.size}px sans-serif`, color: mark.color });
    const image = pic ? await doc.embedPng(pic.png) : null;
    const width = pic?.width ?? font.widthOfTextAtSize(text, mark.size);
    const height = pic ? pic.ascent + pic.descent : font.heightAtSize(mark.size, { descender: false });
    const a = (mark.angle * Math.PI) / 180;
    for (const page of pages) {
      const v = seen(page);
      // Centred on the page, turned about its own middle.
      const corner = v.at(v.width / 2 - (Math.cos(a) * width - Math.sin(a) * height) / 2, v.height / 2 - (Math.sin(a) * width + Math.cos(a) * height) / 2);
      const o = { ...corner, rotate: degrees(mark.angle + v.turn), opacity: mark.opacity };
      if (image) page.drawImage(image, { ...o, width, height });
      else page.drawText(text, { ...o, size: mark.size, font, color: colour(mark.color) });
    }
  }
  if (numbers) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const from = numbers.skipFirst ? 1 : 0;
    const total = numbers.first + pages.length - from - 1;
    pages.slice(from).forEach((page, i) => {
      const text = numbers.format.replaceAll("{n}", String(numbers.first + i)).replaceAll("{total}", String(total));
      const v = seen(page);
      const w = font.widthOfTextAtSize(text, numbers.size);
      const margin = 28;
      const vx = numbers.at.endsWith("left") ? margin : numbers.at.endsWith("right") ? v.width - margin - w : (v.width - w) / 2;
      const vy = numbers.at.startsWith("top") ? v.height - margin - numbers.size * 0.7 : margin;
      page.drawText(text, { ...v.at(vx, vy), rotate: degrees(v.turn), size: numbers.size, font, color: rgb(0.2, 0.2, 0.2) });
    });
  }
}
