import { isShape, multiplies, opacityOf, outline, NOTE_SIZE, type Annotation, type Point } from "@crate/file-core";
import { BlendMode, degrees, LineCapStyle, PDFContentStream, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, popGraphicsState, pushGraphicsState, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage, type PDFRef } from "@cantoo/pdf-lib";

/**
 * PDF.js's page transform at 100 % (`viewport.transform`): maps the page's own PDF coordinates to
 * page points, applying /Rotate and the crop box. Export inverts it to put annotations back.
 */
export type PageTransform = readonly [number, number, number, number, number, number];

export interface ExportResult {
  bytes: Uint8Array;
  /** Things that couldn't be written exactly as shown, in plain words. Empty when everything was. */
  notes: string[];
}

/** Thrown when the PDF can't be rewritten (for example, it's encrypted). The message is for people. */
export class ExportError extends Error {}

function inverse([a, b, c, d, e, f]: PageTransform): (p: Point) => [number, number] {
  const det = a * d - b * c;
  return ([vx, vy]) => [(d * (vx - e) - c * (vy - f)) / det, (-b * (vx - e) + a * (vy - f)) / det];
}

function colourOf(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** An SVG path in the coordinates `drawSvgPath` expects at origin (0, 0): y is flipped there. */
function svgPath(lines: Point[][], toPdf: (p: Point) => [number, number]): string {
  return lines
    .filter((l) => l.length > 0)
    .map((line) => {
      // A single point (a dot) still needs a visible segment.
      const pts = line.length === 1 ? [line[0]!, [line[0]![0] + 0.01, line[0]![1]] as Point] : line;
      return pts.map((p, i) => {
        const [x, y] = toPdf(p);
        return `${i === 0 ? "M" : "L"}${x.toFixed(3)},${(-y).toFixed(3)}`;
      }).join(" ");
    })
    .join(" ");
}

/** Puts the page's original drawing commands inside save/restore, so state they leave behind can't skew ours. */
function isolate(page: PDFPage) {
  page.node.normalize();
  const ctx = page.doc.context;
  const start = ctx.register(PDFContentStream.of(ctx.obj({}), [pushGraphicsState()]));
  const end = ctx.register(PDFContentStream.of(ctx.obj({}), [popGraphicsState()]));
  page.node.wrapContentStreams(start, end);
}

function addComment(doc: PDFDocument, page: PDFPage, rect: [number, number, number, number], text: string, colour: string) {
  const c = colourOf(colour);
  const annot = doc.context.obj({
    Type: "Annot",
    Subtype: "Text",
    Rect: rect,
    Contents: PDFHexString.fromText(text),
    T: PDFHexString.fromText("Crate"),
    Name: "Comment",
    C: [c.red, c.green, c.blue],
    F: 4,
    M: PDFHexString.fromText(new Date().toISOString()),
  });
  page.node.addAnnot(doc.context.register(annot));
}

/**
 * Adds bookmarks to the PDF's outline (the bookmarks list other readers show), after any outline
 * it already has. Each entry jumps to the top of its page.
 */
function addOutline(doc: PDFDocument, bookmarks: readonly { page: number; label: string }[], notes: Set<string>) {
  const pages = doc.getPages();
  const items = bookmarks.filter((b) => b.page >= 1 && b.page <= pages.length);
  if (items.length < bookmarks.length) notes.add("Bookmarks on pages the PDF doesn't have were left out.");
  if (!items.length) return;
  const ctx = doc.context;
  const catalog = doc.catalog;
  let outlines = catalog.lookupMaybe(PDFName.of("Outlines"), PDFDict);
  if (!outlines) {
    outlines = ctx.obj({ Type: "Outlines", Count: 0 });
    catalog.set(PDFName.of("Outlines"), ctx.register(outlines));
  }
  const outlinesRef = catalog.get(PDFName.of("Outlines")) as PDFRef;
  let prev = outlines.get(PDFName.of("Last")) as PDFRef | undefined;
  const refs = items.map(() => ctx.nextRef());
  items.forEach((b, i) => {
    const page = pages[b.page - 1]!;
    const item = ctx.obj({
      Title: PDFHexString.fromText(b.label),
      Parent: outlinesRef,
      Dest: [page.ref, "XYZ", null, page.getHeight(), null],
    });
    if (prev) {
      item.set(PDFName.of("Prev"), prev);
      const prevDict = ctx.lookup(prev, PDFDict);
      prevDict.set(PDFName.of("Next"), refs[i]!);
    }
    ctx.assign(refs[i]!, item);
    prev = refs[i]!;
  });
  if (!outlines.get(PDFName.of("First"))) outlines.set(PDFName.of("First"), refs[0]!);
  outlines.set(PDFName.of("Last"), refs.at(-1)!);
  const count = outlines.lookupMaybe(PDFName.of("Count"), PDFNumber)?.asNumber() ?? 0;
  outlines.set(PDFName.of("Count"), PDFNumber.of(Math.abs(count) + items.length));
}

function dataUrlBytes(url: string): Uint8Array {
  const bin = atob(url.slice(url.indexOf(",") + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function boxAround(points: [number, number][]): [number, number, number, number] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * A new PDF with the annotations drawn into its pages. Ink, shapes and highlights become page
 * content (flattened, so every viewer shows them); notes become PDF comments; text annotations are
 * drawn in Helvetica, or added as comments when they use characters Helvetica can't encode. The
 * original bytes are never modified.
 */
export async function exportAnnotated(
  original: Uint8Array,
  annotations: readonly Annotation[],
  transforms: ReadonlyMap<number, PageTransform>,
  bookmarks: readonly { page: number; label: string }[] = [],
): Promise<ExportResult> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(original, { updateMetadata: false });
  } catch (e) {
    const name = e instanceof Error ? e.constructor.name : "";
    if (/Encrypt/i.test(name) || (e instanceof Error && /encrypt/i.test(e.message))) {
      throw new ExportError("This PDF is protected, so Crate can't write a copy of it. Your annotations are still kept in Crate.");
    }
    throw new ExportError(`Crate couldn't read this PDF to write a copy: ${e instanceof Error ? e.message : "unknown error"}. Your annotations are still kept in Crate.`);
  }

  const notes = new Set<string>();
  const pages = doc.getPages();
  const isolated = new Set<number>();
  let font: PDFFont | null = null;
  let charset: Set<number> | null = null;
  // The same signature placed on several pages is embedded once.
  const images = new Map<string, PDFImage | null>();

  for (const a of annotations) {
    const page = pages[a.page - 1];
    const transform = transforms.get(a.page);
    if (!page || !transform) {
      notes.add(`Annotations on pages the PDF doesn't have (page ${a.page}) were left out.`);
      continue;
    }
    if (!isolated.has(a.page)) {
      isolate(page);
      isolated.add(a.page);
    }
    const toPdf = inverse(transform);
    const colour = colourOf(a.colour);

    if (a.kind === "note") {
      const [x, y] = toPdf(a.at);
      const [x2, y2] = toPdf([a.at[0] + NOTE_SIZE, a.at[1] + NOTE_SIZE]);
      addComment(doc, page, boxAround([[x, y], [x2, y2]]), a.text, a.colour);
      continue;
    }

    if (a.kind === "sign") {
      if (!images.has(a.image)) images.set(a.image, await doc.embedPng(dataUrlBytes(a.image)).catch(() => null));
      const image = images.get(a.image);
      if (!image) {
        notes.add("A signature image couldn't be read, so it was left out.");
        continue;
      }
      // Drawn from its bottom-left corner, turned with the page so it sits upright as shown.
      const [x, y] = toPdf([a.at[0], a.at[1] + a.h]);
      const [ox, oy] = toPdf([0, 0]);
      const [ux, uy] = toPdf([1, 0]);
      page.drawImage(image, { x, y, width: a.w, height: a.h, rotate: degrees((Math.atan2(uy - oy, ux - ox) * 180) / Math.PI) });
      continue;
    }

    if (a.kind === "text") {
      font ??= await doc.embedFont(StandardFonts.Helvetica);
      const [ox, oy] = toPdf([0, 0]);
      const [ux, uy] = toPdf([1, 0]);
      const rotate = degrees((Math.atan2(uy - oy, ux - ox) * 180) / Math.PI);
      const lines = a.text.split("\n");
      // Check every character: this pdf-lib writes "?" for ones the font lacks instead of failing.
      charset ??= new Set(font.getCharacterSet());
      if (![...a.text.replace(/\n/g, "")].every((ch) => charset!.has(ch.codePointAt(0)!))) {
        const [x, y] = toPdf(a.at);
        addComment(doc, page, [x, y - 18, x + 18, y], a.text, a.colour);
        notes.add("Text using characters outside Western European scripts was added as a PDF comment instead of page text.");
        continue;
      }
      lines.forEach((line, i) => {
        if (!line) return;
        const [x, y] = toPdf([a.at[0], a.at[1] + a.size + i * a.size * 1.25 - a.size * 0.22]);
        page.drawText(line, { x, y, size: a.size, font: font!, color: colour, rotate });
      });
      continue;
    }

    if (!isShape(a) && a.kind !== "ink") continue;
    const path = svgPath(outline(a), toPdf);
    const blendMode = multiplies(a) ? BlendMode.Multiply : undefined;
    if (a.kind === "highlight") {
      page.drawSvgPath(path, { x: 0, y: 0, color: colour, opacity: opacityOf(a), blendMode });
    } else {
      page.drawSvgPath(path, { x: 0, y: 0, borderColor: colour, borderWidth: a.width, borderOpacity: opacityOf(a), borderLineCap: LineCapStyle.Round, blendMode });
    }
  }

  if (bookmarks.length) addOutline(doc, bookmarks, notes);
  return { bytes: await doc.save(), notes: [...notes] };
}
