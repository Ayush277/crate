import type { PDFFont, PDFPage, RGB } from "@cantoo/pdf-lib";
import type { Deck, SlideOutline } from "./outline";

/**
 * A PDF copy of a presentation, one page per slide, made on this device. Each slide is drawn
 * from Crate's preview as a picture where the browser allows it (Chrome, Edge, Firefox).
 * Where it doesn't (Safari blocks reading back such drawings), or the preview is off, the page
 * holds the slide's text and tables instead. The .pptx itself is never changed.
 */

export interface PdfCopyResult {
  pdf: Uint8Array<ArrayBuffer>;
  /** Slides that became text-only pages. */
  textOnly: number;
}

/** Notes shown before converting, so nothing is lost by surprise. */
export const PDF_COPY_LIMITS = [
  "Animations, transitions, video and sound aren't kept; each slide becomes one still page.",
  "Slides are drawn from Crate's preview, which is close to PowerPoint but not exact: some fonts, effects and charts may look different.",
  "Text on picture pages can't be selected or searched. Where a slide can't be drawn, its page has the slide's text and tables instead.",
  "Speaker notes aren't included.",
  "Your .pptx stays as it is; the PDF is a separate file next to it.",
];

/** Draws one slide's HTML into a PNG through an SVG foreignObject. Throws where the browser won't allow it. */
async function rasterize(html: string, width: number, height: number, scale = 2): Promise<Uint8Array> {
  // foreignObject needs well-formed XHTML. As in the on-screen preview, each slide keeps its background
  // layer (z-index: -1) in front of its own white.
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
  const body = new XMLSerializer().serializeToString(doc.body).replace(/^<body[^>]*>|<\/body>$/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;overflow:hidden;background:#fff;isolation:isolate"><style>.slide{isolation:isolate}</style>${body}</div></foreignObject></svg>`;
  // Chrome lets a drawing be read back only when it comes from a data: address, not a blob: one.
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const img = new Image();
  img.decoding = "sync";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("The slide couldn't be drawn."));
    img.src = url;
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The browser wouldn't save the drawing.");
  return new Uint8Array(await blob.arrayBuffer());
}

export async function presentationToPdf(deck: Deck, html: string[] | null, title: string): Promise<PdfCopyResult> {
  const { PDFDocument, StandardFonts, rgb } = await import("@cantoo/pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator("Crate");
  const w = deck.width * 0.75; // CSS px → points
  const h = deck.height * 0.75;
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(font.getCharacterSet());
  const safe = (s: string) => [...s].map((c) => (supported.has(c.codePointAt(0)!) ? c : c === "\t" ? " " : "?")).join("");
  let textOnly = 0;
  let canDraw = !!html;

  for (let i = 0; i < deck.slides.length; i++) {
    const page = pdf.addPage([w, h]);
    const slideHtml = html?.[i];
    if (canDraw && slideHtml) {
      try {
        const png = await pdf.embedPng(await rasterize(slideHtml, deck.width, deck.height));
        page.drawImage(png, { x: 0, y: 0, width: w, height: h });
        continue;
      } catch {
        // One failure means the browser blocks it; don't try the rest.
        canDraw = false;
      }
    }
    textOnly++;
    drawTextSlide(page, deck.slides[i]!, { w, h, font, bold, safe, ink: rgb(0.09, 0.09, 0.1), soft: rgb(0.4, 0.4, 0.42) });
  }
  return { pdf: (await pdf.save()) as Uint8Array<ArrayBuffer>, textOnly };
}

type Page = PDFPage;
type Font = PDFFont;
type Colour = RGB;

function drawTextSlide(page: Page, slide: SlideOutline, o: { w: number; h: number; font: Font; bold: Font; safe: (s: string) => string; ink: Colour; soft: Colour }) {
  const margin = Math.min(o.w, o.h) * 0.08;
  let y = o.h - margin;
  const maxW = o.w - margin * 2;
  const lineOut = (text: string, size: number, f: Font, colour: Colour, indent = 0) => {
    const words = o.safe(text).split(/\s+/);
    let line = "";
    const flush = () => {
      if (!line || y < margin) return;
      y -= size * 1.3;
      page.drawText(line, { x: margin + indent, y, size, font: f, color: colour });
      line = "";
    };
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > maxW - indent && line) {
        flush();
        line = word;
      } else line = next;
    }
    flush();
  };
  lineOut(slide.title || `Slide ${slide.n}`, 28, o.bold, o.ink);
  y -= 10;
  for (const b of slide.blocks) {
    if (y < margin) break;
    if (b.kind === "para") {
      if (b.text.trim() && b.text.trim() !== slide.title.trim()) lineOut(`${b.level > 0 ? "• " : ""}${b.text}`, 16, o.font, o.ink, b.level * 18);
    } else {
      for (const row of b.rows) lineOut(row.join("  |  "), 12, o.font, o.soft);
      y -= 6;
    }
  }
  const missing = [slide.pictures && `${slide.pictures} picture${slide.pictures === 1 ? "" : "s"}`, slide.charts && `${slide.charts} chart${slide.charts === 1 ? "" : "s"}`, slide.media && "video or sound"].filter(Boolean);
  if (missing.length) page.drawText(o.safe(`Text only: ${missing.join(", ")} not shown`), { x: margin, y: margin / 2, size: 9, font: o.font, color: o.soft });
}
