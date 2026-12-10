import type { JSONContent } from "@tiptap/core";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import JSZip from "jszip";
import { isSafeHref } from "./schema";

/* ---------- Export: Crate document → .docx ---------- */

const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4] as const;
const MAX_IMAGE_WIDTH = 600;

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

export async function exportDocx(doc: JSONContent, title: string): Promise<ExportResult> {
  const skipped: string[] = [];
  let listInstance = 0;

  const runs = (nodes: JSONContent[] | undefined, extra: { code?: boolean } = {}): ParagraphChild[] => {
    const out: ParagraphChild[] = [];
    for (const n of nodes ?? []) {
      if (n.type === "hardBreak") {
        out.push(new TextRun({ break: 1 }));
        continue;
      }
      if (n.type !== "text") continue;
      const marks = new Map((n.marks ?? []).map((m) => [m.type, m]));
      const code = extra.code || marks.has("code");
      const run = new TextRun({
        text: n.text ?? "",
        bold: marks.has("bold"),
        italics: marks.has("italic"),
        underline: marks.has("underline") ? {} : undefined,
        strike: marks.has("strike"),
        ...(code ? { font: "Courier New" } : {}),
        ...(marks.has("link") ? { style: "Hyperlink" } : {}),
      });
      const href = marks.get("link")?.attrs?.href as string | undefined;
      out.push(href && isSafeHref(href) ? new ExternalHyperlink({ link: href, children: [run] }) : run);
    }
    return out;
  };

  const blocks = (nodes: JSONContent[] | undefined, ctx: { list?: { ordered: boolean; level: number; instance: number }; quote?: boolean } = {}): (Paragraph | Table)[] => {
    const out: (Paragraph | Table)[] = [];
    const indent = ctx.quote ? { indent: { left: 720 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: "BBBBBB", space: 8 } } } : {};
    for (const n of nodes ?? []) {
      switch (n.type) {
        case "paragraph":
          out.push(
            new Paragraph({
              children: runs(n.content),
              ...indent,
              ...(ctx.list ? (ctx.list.ordered ? { numbering: { reference: "crate-numbers", level: ctx.list.level, instance: ctx.list.instance } } : { bullet: { level: ctx.list.level } }) : {}),
            }),
          );
          break;
        case "heading":
          out.push(new Paragraph({ heading: headings[Math.min(4, Number(n.attrs?.level ?? 1)) - 1], children: runs(n.content) }));
          break;
        case "codeBlock":
          for (const line of (n.content ?? []).map((t) => t.text ?? "").join("").split("\n")) {
            out.push(new Paragraph({ children: [new TextRun({ text: line, font: "Courier New" })], shading: { fill: "F2F0EB" }, ...indent }));
          }
          break;
        case "blockquote":
          out.push(...blocks(n.content, { ...ctx, quote: true }));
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
          for (const li of n.content ?? []) {
            const parts = li.content ?? [];
            out.push(...blocks(parts.slice(0, 1), { ...ctx, list: { ordered, level, instance } }));
            for (const rest of parts.slice(1)) {
              if (rest.type === "bulletList" || rest.type === "orderedList") out.push(...blocks([rest], { ...ctx, list: { ordered, level, instance } }));
              else out.push(...blocks([rest], { ...ctx, list: undefined }));
            }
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
          const scale = Math.min(1, MAX_IMAGE_WIDTH / size.w);
          out.push(
            new Paragraph({
              children: [
                new ImageRun({
                  type: size.type,
                  data: bytes,
                  transformation: { width: Math.round(size.w * scale), height: Math.round(size.h * scale) },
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

  const document = new Document({
    title,
    creator: "Crate",
    numbering: {
      config: [
        {
          reference: "crate-numbers",
          levels: Array.from({ length: 9 }, (_, level) => ({
            level,
            format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3]!,
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [{ children: blocks(doc.content) }],
  });
  return { blob: await Packer.toBlob(document), skipped };
}

/* ---------- Import: .docx → HTML (then the editor's schema) ---------- */

export interface WordImport {
  html: string;
  /** Things in the file that the conversion leaves out, found by looking inside it. */
  notKept: string[];
  /** Mammoth's own warnings, deduplicated. */
  warnings: string[];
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
  if (has(/^word\/(header|footer)\d*\.xml$/)) notKept.push("Headers and footers");
  const comments = (await zip.file("word/comments.xml")?.async("string"))?.match(/<w:comment\b/g)?.length ?? 0;
  if (comments) notKept.push(comments === 1 ? "1 comment" : `${comments} comments`);
  if (count(/<w:(ins|del)\b/g)) notKept.push("Tracked changes (the document is converted as if all changes were accepted)");
  if (has(/^word\/charts\//)) notKept.push("Charts");
  if (has(/^word\/diagrams\//)) notKept.push("SmartArt");
  if (count(/<m:oMath\b/g)) notKept.push("Equations");
  if (count(/<w:txbxContent\b/g)) notKept.push("Text boxes");
  if (count(/<w:sectPr\b/g) > 1) notKept.push("Section and column layout");
  notKept.push("Fonts, colours, page size and margins");
  return notKept;
}

export async function importDocx(bytes: Uint8Array): Promise<WordImport> {
  // The browser build bundles its own dependencies and needs no Node polyfills.
  const mod = await import("mammoth/mammoth.browser.js");
  // The bundle is CommonJS; bundlers expose it as the default export, some also as the namespace.
  const lib = (mod.default ?? mod) as typeof mod.default;
  const [result, notKept] = await Promise.all([
    lib.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer }, { styleMap: ["u => u", "strike => s"] }),
    inspect(bytes),
  ]);
  const warnings = [...new Set(result.messages.filter((m) => m.type === "warning" || m.type === "error").map((m) => m.message))].slice(0, 20);
  return { html: result.value, notKept, warnings };
}
