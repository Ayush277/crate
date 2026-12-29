import type { JSONContent } from "@tiptap/core";
import { splitSlides } from "./slides";
import { imageSize } from "./word";

/**
 * A document as a real PowerPoint file (.pptx), split into slides the same way Present does:
 * at each divider (---), or else at each top-level heading. Each slide's first heading becomes
 * its title; text, lists and checklists become bullet text, the first table a PowerPoint table
 * and the first picture a picture. Fonts, colours and notes aren't carried over.
 */

type Run = { text: string; options?: Record<string, unknown> };

const W = 13.333; // 16:9, inches
const H = 7.5;
const MARGIN = 0.75;
const ACCENT = "1D2BD9";
const INK = "15161C";

const plain = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : n.type === "hardBreak" ? "\n" : (n.content ?? []).map(plain).join(""));

function inlineRuns(n: JSONContent): Run[] {
  const out: Run[] = [];
  for (const c of n.content ?? []) {
    if (c.type === "text") {
      const marks = new Set((c.marks ?? []).map((m) => m.type));
      out.push({ text: c.text ?? "", options: { ...(marks.has("bold") ? { bold: true } : {}), ...(marks.has("italic") ? { italic: true } : {}), ...(marks.has("underline") ? { underline: { style: "sng" } } : {}), ...(marks.has("strike") ? { strike: "sngStrike" } : {}) } });
    } else if (c.type === "hardBreak") out.push({ text: "", options: { softBreakBefore: true } });
    else out.push(...inlineRuns(c));
  }
  return out;
}

/** One paragraph's runs, all carrying the paragraph's bullet and level, ending the line. */
function paragraph(runs: Run[], para: Record<string, unknown>): Run[] {
  const list = runs.length ? runs : [{ text: "" }];
  return list.map((r, i) => ({ text: r.text, options: { ...r.options, ...para, ...(i === list.length - 1 ? { breakLine: true } : {}) } }));
}

function blockRuns(b: JSONContent, level = 0): Run[] {
  switch (b.type) {
    case "paragraph":
      return paragraph(inlineRuns(b), level ? { indentLevel: level } : {});
    case "heading":
      return paragraph(inlineRuns(b), { bold: true, fontSize: 24 });
    case "blockquote":
      return (b.content ?? []).flatMap((c) => paragraph(inlineRuns(c), { italic: true, indentLevel: 1 }));
    case "codeBlock":
      return paragraph([{ text: plain(b) }], { fontFace: "Courier New", fontSize: 16 });
    case "bulletList":
    case "orderedList":
    case "taskList":
      return (b.content ?? []).flatMap((item) =>
        (item.content ?? []).flatMap((c, i) => {
          if (c.type === "bulletList" || c.type === "orderedList" || c.type === "taskList") return blockRuns(c, level + 1);
          if (i > 0) return blockRuns(c, level + 1);
          const tick = b.type === "taskList" ? (item.attrs?.checked ? "☑ " : "☐ ") : "";
          const runs = inlineRuns(c);
          if (tick) runs.unshift({ text: tick });
          return paragraph(runs, { bullet: b.type === "orderedList" ? { type: "number" } : b.type === "taskList" ? false : true, indentLevel: level });
        }),
      );
    default:
      return [];
  }
}

function dataImage(src: string): { data: string; w: number; h: number } | null {
  const m = src.match(/^data:(image\/(?:png|jpeg|gif));base64,(.+)$/);
  if (!m) return null;
  const bin = atob(m[2]!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const size = imageSize(bytes);
  if (!size) return null;
  return { data: `${m[1]};base64,${m[2]}`, w: size.w, h: size.h };
}

/** Fits a picture into a box, keeping its shape. */
function fit(img: { w: number; h: number }, box: { x: number; y: number; w: number; h: number }) {
  const s = Math.min(box.w / img.w, box.h / img.h);
  const w = img.w * s;
  const h = img.h * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

export async function docToPptx(doc: JSONContent, title: string): Promise<{ blob: Blob; slides: number; skipped: string[] }> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = title;
  pptx.company = "Crate";
  // Real title placeholders, so PowerPoint (and Crate) know each slide's title for outlines and screen readers.
  const place = (x: number, y: number, h: number) => ({ placeholder: { options: { name: "title", type: "title" as const, align: "left" as const, x, y, w: W - x - MARGIN, h }, text: "" } });
  pptx.defineSlideMaster({
    title: "CRATE",
    background: { color: "FFFFFF" },
    objects: [{ rect: { x: 0, y: MARGIN + 0.08, w: 0.14, h: 0.74, fill: { color: ACCENT } } }, place(MARGIN, MARGIN - 0.1, 1.1)],
  });
  pptx.defineSlideMaster({
    title: "CRATE OPEN",
    background: { color: INK },
    objects: [{ rect: { x: MARGIN, y: 2.35, w: 0.9, h: 0.09, fill: { color: "7C89FF" } } }, place(MARGIN, 2.6, 1.9)],
  });
  const { slides } = splitSlides(doc);
  const skipped = new Set<string>();

  for (const [at, s] of slides.entries()) {
    const blocks = s.content ?? [];
    const first = blocks[0]?.type === "heading" ? blocks[0] : null;
    const body = first ? blocks.slice(1) : blocks;
    // A first slide with a title and at most a line or two of text opens the deck.
    if (!at && first && slides.length > 1 && body.every((b) => b.type === "paragraph") && body.map(plain).join(" ").length < 260) {
      const open = pptx.addSlide({ masterName: "CRATE OPEN" });
      open.addText(plain(first), { placeholder: "title", fontSize: plain(first).length > 44 ? 38 : 50, bold: true, color: "FFFFFF", align: "left", valign: "top", fit: "shrink" });
      const under = body.flatMap((b) => blockRuns(b));
      if (under.some((r) => r.text.trim())) open.addText(under as never, { x: MARGIN, y: 4.55, w: W * 0.7, h: 1.9, fontSize: 22, color: "C9CCDA", valign: "top", fit: "shrink" });
      continue;
    }
    const slide = pptx.addSlide({ masterName: "CRATE" });
    const table = body.find((b) => b.type === "table");
    const images = body.filter((b) => b.type === "image").map((b) => dataImage(String(b.attrs?.src ?? ""))).filter((x): x is NonNullable<typeof x> => !!x);
    if (body.filter((b) => b.type === "table").length > 1) skipped.add("Extra tables on a slide (only the first is kept)");
    if (images.length > 1) skipped.add("Extra pictures on a slide (only the first is kept)");
    if (body.some((b) => b.type === "image") && !images.length) skipped.add("Pictures in formats PowerPoint export doesn't support");
    const runs = body.filter((b) => b.type !== "table" && b.type !== "image").flatMap((b) => blockRuns(b));
    const hasText = runs.some((r) => r.text.trim());

    let top = MARGIN;
    if (first) {
      slide.addText(plain(first), { placeholder: "title", fontSize: plain(first).length > 52 ? 28 : 36, bold: true, color: INK, align: "left", valign: "middle", fit: "shrink" });
      top = MARGIN + 1.35;
    }
    const area = { x: MARGIN, y: top, w: W - MARGIN * 2, h: H - top - MARGIN };
    const img = images[0];
    const textBox = img && hasText ? { ...area, w: area.w * 0.55 } : area;
    let textH = textBox.h;
    if (table) textH = hasText ? textBox.h * 0.45 : 0;

    // Few words are set large, many small, so a slide is neither empty nor spilling over.
    const long = runs.reduce((n, r) => n + r.text.length, 0) * (textBox.w < area.w ? 1.8 : 1) * (table ? 2 : 1);
    const size = long < 240 ? 28 : long < 420 ? 24 : long < 700 ? 20 : long < 1100 ? 16 : 13;
    if (hasText) slide.addText(runs as never, { ...textBox, h: textH, fontSize: size, color: "2B2D36", valign: "top", fit: "shrink", paraSpaceAfter: Math.round(size * 0.55), lineSpacingMultiple: 1.08 });
    if (table) {
      const rows = (table.content ?? []).map((row, ri) => (row.content ?? []).map((cell) => ({ text: plain(cell), options: { bold: ri === 0 || cell.type === "tableHeader", fill: ri === 0 ? { color: "E9EBFB" } : undefined } })));
      const y = textBox.y + (hasText ? textH + 0.2 : 0);
      slide.addTable(rows as never, { x: textBox.x, y, w: textBox.w, fontSize: 16, color: "2B2D36", margin: 0.1, border: { type: "solid", pt: 0.75, color: "D4D7E3" }, autoPage: false });
    }
    if (img) {
      const box = hasText || table ? { x: area.x + area.w * 0.58, y: area.y, w: area.w * 0.42, h: area.h } : area;
      slide.addImage({ data: img.data, ...fit(img, box) });
    }
  }

  const blob = (await pptx.write({ outputType: "blob" })) as Blob;
  return { blob: new Blob([blob], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }), slides: slides.length, skipped: [...skipped] };
}
