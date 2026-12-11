import { decodePDFRawStream, degrees, PDFArray, PDFDocument, PDFName, PDFRawStream, type PDFContentStream, type PDFDict, type PDFStream } from "@cantoo/pdf-lib";
import type { Annotation } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import { exportAnnotated, ExportError, type PageTransform } from "./annotated-export";

const W = 612;
const H = 792;
const at = { colour: "#e5484d", createdAt: 0 };
/** PDF.js's 100 % transforms for an upright page and one with /Rotate 90 (checked against PageViewport). */
const upright: PageTransform = [1, 0, 0, -1, 0, H];
const turned: PageTransform = [0, 1, 1, 0, 0, 0];

async function twoPages(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([W, H]).drawText("Hello", { x: 72, y: 700 });
  doc.addPage([W, H]).setRotation(degrees(90));
  return doc.save();
}

/** All drawing commands on a page, decoded. */
async function contentOf(bytes: Uint8Array, index: number): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(index);
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  return refs
    .map((r) => doc.context.lookup(r) as PDFStream)
    .map((s) => (s instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(s).decode()) : new TextDecoder().decode((s as PDFContentStream).getContents())))
    .join("\n");
}

describe("annotated PDF export", () => {
  it("draws ink and shapes in the page's own coordinates and keeps the original untouched", async () => {
    const original = await twoPages();
    const before = original.slice();
    const list: Annotation[] = [
      { ...at, id: "a", page: 1, kind: "ink", tool: "pen", width: 2, points: [[10, 10], [110, 10]] },
      { ...at, id: "b", page: 1, kind: "highlight", width: 1, from: [72, 80], to: [200, 100] },
    ];
    const { bytes, notes } = await exportAnnotated(original, list, new Map([[1, upright], [2, turned]]));
    expect(notes).toEqual([]);
    expect(original).toEqual(before);
    const page = await contentOf(bytes, 0);
    // (10, 10) page points from the top left is (10, 782) in PDF space; drawSvgPath flips y.
    expect(page).toContain("10 -782");
    expect(page).toContain("110 -782");
    // The original content is wrapped in save/restore before Crate's drawing.
    expect(page.trim().startsWith("q")).toBe(true);
    const out = await PDFDocument.load(bytes);
    expect(out.getPageCount()).toBe(2);
  });

  it("maps points on rotated pages through the page's rotation", async () => {
    const list: Annotation[] = [{ ...at, id: "r", page: 2, kind: "line", width: 2, from: [20, 30], to: [40, 30] }];
    const { bytes } = await exportAnnotated(await twoPages(), list, new Map([[1, upright], [2, turned]]));
    // On a /Rotate 90 page, page point (x, y) is PDF point (y, x).
    expect(await contentOf(bytes, 1)).toMatch(/30 -20[\s\S]*30 -40/);
  });

  it("turns notes into PDF comments and keeps non-Latin text as a comment, saying so", async () => {
    const list: Annotation[] = [
      { ...at, id: "n", page: 1, kind: "note", at: [50, 50], text: "Check the totals" },
      { ...at, id: "t", page: 1, kind: "text", at: [50, 120], size: 12, text: "नमस्ते" },
      { ...at, id: "u", page: 1, kind: "text", at: [50, 200], size: 12, text: "Plain words" },
    ];
    const { bytes, notes } = await exportAnnotated(await twoPages(), list, new Map([[1, upright]]));
    const doc = await PDFDocument.load(bytes);
    const annots = doc.getPage(0).node.Annots()!;
    const contents = annots.asArray().map((r) => (doc.context.lookup(r) as PDFDict).lookup(PDFName.of("Contents"))!.toString());
    expect(annots.size()).toBe(2);
    expect(contents.some((c) => c.includes("FEFF"))).toBe(true);
    expect(notes).toEqual(["Text using characters outside Western European scripts was added as a PDF comment instead of page text."]);
    expect(await contentOf(bytes, 0)).toContain("Tj");
  });

  it("leaves out annotations on pages the PDF doesn't have, and explains damaged input", async () => {
    const { notes } = await exportAnnotated(await twoPages(), [{ ...at, id: "x", page: 9, kind: "note", at: [1, 1], text: "" }], new Map([[1, upright]]));
    expect(notes[0]).toMatch(/page 9/);
    await expect(exportAnnotated(new TextEncoder().encode("not a pdf"), [], new Map())).rejects.toBeInstanceOf(ExportError);
  });
});

describe("bookmarks in the PDF outline", () => {
  it("adds one outline entry per bookmark, each pointing at its page", async () => {
    const { bytes, notes } = await exportAnnotated(await twoPages(), [], new Map(), [
      { page: 1, label: "Intro" },
      { page: 2, label: "Säule ★" },
      { page: 9, label: "Gone" },
    ]);
    expect(notes.join(" ")).toContain("Bookmarks on pages");
    const doc = await PDFDocument.load(bytes);
    const outlines = doc.catalog.lookup(PDFName.of("Outlines")) as PDFDict;
    const first = outlines.lookup(PDFName.of("First")) as PDFDict;
    const second = first.lookup(PDFName.of("Next")) as PDFDict;
    const title = (d: PDFDict) => (d.lookup(PDFName.of("Title")) as unknown as { decodeText: () => string }).decodeText();
    expect(title(first)).toBe("Intro");
    expect(title(second)).toBe("Säule ★");
    expect(second.get(PDFName.of("Next"))).toBeUndefined();
    const dest = second.lookup(PDFName.of("Dest")) as PDFArray;
    expect(dest.get(0)).toBe(doc.getPage(1).ref);
    expect((outlines.lookup(PDFName.of("Count")) as unknown as { asNumber: () => number }).asNumber()).toBe(2);
  });
});
