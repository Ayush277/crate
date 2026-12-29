import type { JSONContent } from "@tiptap/core";
import { commentForWord } from "./comments";
import {
  AlignmentType,
  BorderStyle,
  CommentRangeEnd,
  CommentRangeStart,
  CommentReference,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import JSZip from "jszip";
import { isSafeHref } from "./schema";
import { mmToTwips, pageDims, pageFromWord, readPage, type PageSetup } from "./page";

/* ---------- Export: Crate document → .docx ---------- */

const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4] as const;
const MAX_IMAGE_WIDTH = 600;

/** The size a picture was given in the editor, or its own size kept within the page's width. */
export function shownSize(n: JSONContent, size: { w: number; h: number }, max: number): { w: number; h: number } {
  const w = Number(n.attrs?.width);
  const h = Number(n.attrs?.height);
  if (w > 0) return { w, h: h > 0 ? h : (w * size.h) / size.w };
  const k = Math.min(1, max / size.w);
  return { w: size.w * k, h: size.h * k };
}

export interface ExportResult {
  blob: Blob;
  /** Content that couldn't be represented, listed for the user. Empty when everything was exported. */
  skipped: string[];
}

/** Pixel size from the image's own header (PNG, JPEG, GIF). */
export function imageSize(b: Uint8Array): { type: "png" | "jpg" | "gif"; w: number; h: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { type: "png", w: dv.getUint32(16), h: dv.getUint32(20) };
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49) return { type: "gif", w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      const len = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { type: "jpg", h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}

function dataUrlBytes(src: string): Uint8Array | null {
  const m = /^data:[^;,]+;base64,(.*)$/s.exec(src);
  if (!m) return null;
  const bin = atob(m[1]!);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** "#c0392b" or "rgb(192, 57, 43)" → "C0392B" for Word; anything else is ignored. */
export function hex(c: string | null | undefined): string | null {
  if (!c) return null;
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (h) return (h[1]!.length === 3 ? [...h[1]!].map((x) => x + x).join("") : h[1]!).toUpperCase();
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c.trim());
  return rgb ? rgb.slice(1, 4).map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("").toUpperCase() : null;
}

/** CSS font size ("16px", "12pt") in points. */
export function toPoints(size: string): number | null {
  const m = /^([\d.]+)(px|pt)?$/.exec(size.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "pt" ? n : n * 0.75;
}

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED } as const;
const align = (n: JSONContent) => {
  const a = n.attrs?.textAlign as keyof typeof ALIGN | undefined;
  return a && a !== "left" && ALIGN[a] ? { alignment: ALIGN[a] } : {};
};

/** Word measures line spacing in 240ths of a line ("auto" rule). */
function spacing(n: JSONContent): { spacing?: { line: number } } {
  const v = Number(n.attrs?.lineHeight);
  return v > 0 ? { spacing: { line: Math.round(v * 240) } } : {};
}

export async function exportDocx(doc: JSONContent, title: string): Promise<ExportResult> {
  const skipped: string[] = [];
  /** Numbers that ordered lists start from, other than 1. */
  const starts = new Set<number>();
  let listInstance = 0;
  const comments: { id: number; text: string; open: ParagraphChild[]; endAt: number }[] = [];

  const runs = (nodes: JSONContent[] | undefined, extra: { code?: boolean } = {}): ParagraphChild[] => {
    const out: ParagraphChild[] = [];
    for (const n of nodes ?? []) {
      if (n.type === "hardBreak") {
        out.push(new TextRun({ break: 1 }));
        continue;
      }
      if (n.type === "wordInline") {
        if (n.attrs?.label) out.push(new TextRun({ text: String(n.attrs.label) }));
        continue;
      }
      if (n.type !== "text") continue;
      const marks = new Map((n.marks ?? []).map((m) => [m.type, m]));
      const code = extra.code || marks.has("code");
      const style = (marks.get("textStyle")?.attrs ?? {}) as { color?: string | null; fontSize?: string | null; fontFamily?: string | null };
      const colour = hex(style.color);
      const mark = marks.has("highlight") ? (hex(marks.get("highlight")?.attrs?.color as string | undefined) ?? "FFF59D") : null;
      const pt = style.fontSize ? toPoints(style.fontSize) : null;
      const family = style.fontFamily ? style.fontFamily.split(",")[0]!.replace(/["']/g, "").trim() : null;
      const run = new TextRun({
        text: n.text ?? "",
        bold: marks.has("bold"),
        italics: marks.has("italic"),
        underline: marks.has("underline") ? {} : undefined,
        strike: marks.has("strike"),
        ...(marks.has("superscript") ? { superScript: true } : marks.has("subscript") ? { subScript: true } : {}),
        ...(code ? { font: "Courier New" } : family ? { font: family } : {}),
        ...(colour ? { color: colour } : {}),
        ...(mark ? { shading: { fill: mark, color: "auto", type: ShadingType.CLEAR } } : {}),
        ...(pt ? { size: Math.round(pt * 2) } : {}),
        ...(marks.has("link") ? { style: "Hyperlink" } : {}),
      });
      const href = marks.get("link")?.attrs?.href as string | undefined;
      const piece = href && isSafeHref(href) ? new ExternalHyperlink({ link: href, children: [run] }) : run;
      const note = marks.has("note") ? commentForWord(marks.get("note")!.attrs ?? {}) : "";
      if (note) {
        // Neighbouring runs with the same note share one Word comment.
        const last = comments.at(-1);
        const same = last && last.text === note && last.open === out && last.endAt === out.length;
        const id = same ? last.id : comments.length;
        if (same) out.splice(-2, 2); // the previous run's end and reference move after this run
        else {
          comments.push({ id, text: note, open: out, endAt: 0 });
          out.push(new CommentRangeStart(id));
        }
        out.push(piece, new CommentRangeEnd(id), new TextRun({ children: [new CommentReference(id)] }));
        comments[id]!.endAt = out.length;
      } else out.push(piece);
    }
    return out;
  };

  const blocks = (nodes: JSONContent[] | undefined, ctx: { list?: { ordered: boolean; level: number; instance: number; from?: number }; quote?: boolean } = {}): (Paragraph | Table)[] => {
    const out: (Paragraph | Table)[] = [];
    const indent = ctx.quote ? { indent: { left: 720 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: "BBBBBB", space: 8 } } } : {};
    for (const n of nodes ?? []) {
      switch (n.type) {
        case "paragraph":
          out.push(
            new Paragraph({
              children: runs(n.content),
              ...align(n),
              ...spacing(n),
              ...indent,
              ...(ctx.list ? (ctx.list.ordered ? { numbering: { reference: ctx.list.from ? `crate-numbers-${ctx.list.from}` : "crate-numbers", level: ctx.list.level, instance: ctx.list.instance } } : { bullet: { level: ctx.list.level } }) : {}),
            }),
          );
          break;
        case "heading":
          out.push(new Paragraph({ heading: headings[Math.min(4, Number(n.attrs?.level ?? 1)) - 1], children: runs(n.content), ...align(n), spacing: { before: Number(n.attrs?.level ?? 1) === 1 ? 240 : 280, after: 100, ...spacing(n).spacing } }));
          break;
        case "pageBreak":
          out.push(new Paragraph({ children: [new PageBreak()] }));
          break;
        case "codeBlock":
          for (const line of (n.content ?? []).map((t) => t.text ?? "").join("").split("\n")) {
            out.push(new Paragraph({ children: [new TextRun({ text: line, font: "Courier New" })], shading: { fill: "F2F0EB" }, ...indent }));
          }
          break;
        case "blockquote":
          out.push(...blocks(n.content, { ...ctx, quote: true }));
          break;
        case "wordBlock":
          if (n.attrs?.label) out.push(new Paragraph({ children: [new TextRun({ text: String(n.attrs.label) })] }));
          break;
        case "appBlock":
          out.push(new Paragraph({ children: [new TextRun({ text: `[Interactive block: ${String(n.attrs?.name ?? "")}]`, italics: true })] }));
          skipped.push("Interactive blocks (Word gets a note where each one was)");
          break;
        case "horizontalRule":
          out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "BBBBBB", space: 1 } } }));
          break;
        case "bulletList":
        case "orderedList": {
          const ordered = n.type === "orderedList";
          const level = ctx.list ? ctx.list.level + 1 : 0;
          // A top-level list starts its own numbering; nested lists continue their parent's.
          const instance = ctx.list?.instance ?? ++listInstance;
          const first = Math.round(Number(n.attrs?.start) || 1);
          const from = ctx.list ? ctx.list.from : ordered && first !== 1 ? first : undefined;
          if (from) starts.add(from);
          for (const li of n.content ?? []) {
            const parts = li.content ?? [];
            out.push(...blocks(parts.slice(0, 1), { ...ctx, list: { ordered, level, instance, from } }));
            for (const rest of parts.slice(1)) {
              if (rest.type === "bulletList" || rest.type === "orderedList") out.push(...blocks([rest], { ...ctx, list: { ordered, level, instance, from } }));
              else out.push(...blocks([rest], { ...ctx, list: undefined }));
            }
          }
          break;
        }
        case "taskList": {
          // Word has no portable checkbox list, so each item starts with a box character.
          for (const li of n.content ?? []) {
            const [first, ...rest] = li.content ?? [];
            if (first) {
              const box = { type: "text", text: li.attrs?.checked ? "☒ " : "☐ " };
              out.push(...blocks([{ ...first, content: [box, ...(first.content ?? [])] }], { ...ctx, list: undefined, quote: ctx.quote }));
            }
            out.push(...blocks(rest, ctx));
          }
          break;
        }
        case "table": {
          const rows = (n.content ?? []).map(
            (row) =>
              new TableRow({
                tableHeader: (row.content ?? []).every((c) => c.type === "tableHeader"),
                children: (row.content ?? []).map((cell) => {
                  const kids = blocks(cell.content).filter((b): b is Paragraph => b instanceof Paragraph);
                  return new TableCell({
                    children: kids.length ? kids : [new Paragraph({})],
                    columnSpan: Number(cell.attrs?.colspan ?? 1),
                    rowSpan: Number(cell.attrs?.rowspan ?? 1),
                  });
                }),
              }),
          );
          if (rows.length) out.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
          break;
        }
        case "image": {
          const src = String(n.attrs?.src ?? "");
          const bytes = dataUrlBytes(src);
          const size = bytes ? imageSize(bytes) : null;
          if (!bytes || !size || !size.w || !size.h) {
            skipped.push(`An image${n.attrs?.alt ? ` (“${n.attrs.alt}”)` : ""} in a format Word export doesn't support`);
            break;
          }
          const shown = shownSize(n, size, MAX_IMAGE_WIDTH);
          out.push(
            new Paragraph({
              children: [
                new ImageRun({
                  type: size.type,
                  data: bytes,
                  transformation: { width: Math.round(shown.w), height: Math.round(shown.h) },
                  ...(n.attrs?.alt ? { altText: { name: String(n.attrs.alt), description: String(n.attrs.alt), title: String(n.attrs.alt) } } : {}),
                }),
              ],
            }),
          );
          break;
        }
        default:
          if (n.content) out.push(...blocks(n.content, ctx));
          else skipped.push(`Unsupported content (${n.type})`);
      }
    }
    return out;
  };

  const body = blocks(doc.content);
  const document = new Document({
    title,
    creator: "Crate",
    ...(comments.length ? { comments: { children: comments.map((c) => ({ id: c.id, author: "Crate", initials: "CR", date: new Date(), children: [new Paragraph({ children: [new TextRun(c.text)] })] })) } } : {}),
    numbering: {
      config: [undefined, ...starts].map((from) => ({
          reference: from ? `crate-numbers-${from}` : "crate-numbers",
          levels: Array.from({ length: 9 }, (_, level) => ({
            level,
            format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3]!,
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            ...(from && level === 0 ? { start: from } : {}),
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
      })),
    },
    sections: [{ ...sectionLayout(readPage(doc.attrs?.page)), children: body }],
  });
  return { blob: await Packer.toBlob(document), skipped };
}

/** Page size, margins, header, footer and page numbers for the Word section. */
function sectionLayout(p: PageSetup | null) {
  if (!p) return {};
  const { m } = pageDims(p);
  const small = { size: 18, color: "555555" };
  const portrait = { w: Math.min(pageDims(p).w, pageDims(p).h), h: Math.max(pageDims(p).w, pageDims(p).h) };
  const footerRuns = [
    ...(p.footer ? [new TextRun({ text: p.footer, ...small })] : []),
    ...(p.footer && p.numbers ? [new TextRun({ text: "    ", ...small })] : []),
    ...(p.numbers ? [new TextRun({ children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], ...small })] : []),
  ];
  return {
    properties: {
      page: {
        size: { width: mmToTwips(portrait.w), height: mmToTwips(portrait.h), orientation: p.orientation === "landscape" ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
        margin: { top: mmToTwips(m), right: mmToTwips(m), bottom: mmToTwips(m), left: mmToTwips(m) },
      },
    },
    ...(p.header ? { headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: p.header, ...small })] })] }) } } : {}),
    ...(footerRuns.length ? { footers: { default: new Footer({ children: [new Paragraph({ children: footerRuns })] }) } } : {}),
  };
}

/** The page layout of a Word file's last section, mapped to the nearest Crate presets. */
async function readWordPage(zip: JSZip): Promise<PageSetup | null> {
  const body = (await zip.file("word/document.xml")?.async("string")) ?? "";
  const sects = body.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g);
  const sect = sects?.[sects.length - 1];
  if (!sect) return null;
  const attr = (tag: string, name: string) => Number(sect.match(new RegExp(`<w:${tag}\\b[^>]*\\bw:${name}="(\\d+)"`))?.[1] ?? NaN);
  const w = attr("pgSz", "w");
  const h = attr("pgSz", "h");
  if (!w || !h) return null;
  const landscape = /<w:pgSz\b[^>]*w:orient="landscape"/.test(sect) || w > h;
  const margin = attr("pgMar", "left") || 1440;
  const text = async (re: RegExp) => {
    const name = Object.keys(zip.files).find((n) => re.test(n));
    const xml = name ? ((await zip.file(name)?.async("string")) ?? "") : "";
    return { xml, text: [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("").trim() };
  };
  const header = await text(/^word\/header1\.xml$/i);
  const footer = await text(/^word\/footer1\.xml$/i);
  const numbers = /\bPAGE\b/.test(footer.xml);
  const footerText = numbers ? footer.text.replace(/\b(page|of)\b/gi, "").replace(/\s+/g, " ").trim() : footer.text;
  return pageFromWord(w, h, landscape, margin, header.text, footerText, numbers);
}

/* ---------- Import: .docx → HTML (then the editor's schema) ---------- */

export interface WordImport {
  html: string;
  /** Things in the file that the conversion leaves out, found by looking inside it. */
  notKept: string[];
  /** Mammoth's own warnings, deduplicated. */
  warnings: string[];
  /** Page size, margins, header and footer, if the file has them. */
  page: PageSetup | null;
}

/** Inspects the .docx package for content the conversion can't carry over. */
async function inspect(bytes: Uint8Array): Promise<string[]> {
  const notKept: string[] = [];
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return notKept;
  }
  const names = Object.keys(zip.files).map((n) => n.toLowerCase());
  const has = (re: RegExp) => names.some((n) => re.test(n));
  const body = (await zip.file("word/document.xml")?.async("string")) ?? "";
  const count = (re: RegExp) => (body.match(re) ?? []).length;
  if (has(/^word\/(header|footer)\d*\.xml$/)) notKept.push("Header and footer formatting (their text and page numbers are kept)");
  const comments = (await zip.file("word/comments.xml")?.async("string"))?.match(/<w:comment\b/g)?.length ?? 0;
  if (comments) notKept.push(comments === 1 ? "1 comment" : `${comments} comments`);
  if (count(/<w:(ins|del)\b/g)) notKept.push("Tracked changes (the document is converted as if all changes were accepted)");
  if (has(/^word\/charts\//)) notKept.push("Charts");
  if (has(/^word\/diagrams\//)) notKept.push("SmartArt");
  if (count(/<m:oMath\b/g)) notKept.push("Equations");
  if (count(/<w:txbxContent\b/g)) notKept.push("Text boxes");
  if (count(/<w:sectPr\b/g) > 1) notKept.push("Section and column layout");
  notKept.push("Fonts and colours. Page size and margins are matched to the nearest standard size");
  return notKept;
}

export async function importDocx(bytes: Uint8Array): Promise<WordImport> {
  // The browser build bundles its own dependencies and needs no Node polyfills.
  const mod = await import("mammoth/mammoth.browser.js");
  // The bundle is CommonJS; bundlers expose it as the default export, some also as the namespace.
  const lib = (mod.default ?? mod) as typeof mod.default;
  const [result, notKept, page] = await Promise.all([
    lib.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer }, { styleMap: ["u => u", "strike => s"] }),
    inspect(bytes),
    JSZip.loadAsync(bytes).then(readWordPage, () => null),
  ]);
  const warnings = [...new Set(result.messages.filter((m) => m.type === "warning" || m.type === "error").map((m) => m.message))].slice(0, 20);
  return { html: result.value, notKept, warnings, page };
}
