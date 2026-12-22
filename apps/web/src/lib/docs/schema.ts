import { wordInlineView, type WordInlineAttrs } from "./word-view";
import { Extension, Mark, mergeAttributes, Node, type Extensions, type JSONContent } from "@tiptap/core";
import { readReplies } from "./comments";
import { PageAttribute } from "./page";
import { Folding } from "./fold";
import { SummaryAttribute } from "./summary";
import { CoverAttribute } from "./cover";
import { MathAnswer } from "./math-rule";
import { AppBlock } from "./app-block";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import StarterKit from "@tiptap/starter-kit";
import { z } from "zod";

/**
 * Crate documents (.cratedoc) are UTF-8 JSON: a small envelope around the editor's own document
 * tree. The same extension list is used to edit, to import Word files and to export, so a
 * document never contains something the exporters don't know about.
 */

export const DOC_EXT = "cratedoc";
export const DOC_MIME = "application/vnd.crate.doc+json";

const SAFE_LINK = /^(https?:|mailto:|#)/i;

/** Links are limited to web, mail and in-document anchors; javascript: and data: never become links. */
export const isSafeHref = (href: string) => SAFE_LINK.test(href.trim());

/**
 * A note attached to a run of text (right-click → Add note). Shown highlighted with the note as
 * its tooltip, and exported to Word as a real comment.
 */
export const NoteMark = Mark.create({
  name: "note",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      text: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-note") ?? "",
        renderHTML: (a) => ({ "data-note": String(a.text ?? ""), title: `${a.by ? `${String(a.by)}: ` : "Comment: "}${String(a.text ?? "")}` }),
      },
      // A comment's thread (lib/docs/comments.ts). Older notes have none of these.
      id: { default: null, parseHTML: (el) => el.getAttribute("data-comment") || null, renderHTML: (a) => (a.id ? { "data-comment": String(a.id) } : {}) },
      by: { default: "", parseHTML: (el) => el.getAttribute("data-by") ?? "", renderHTML: (a) => (a.by ? { "data-by": String(a.by) } : {}) },
      at: { default: 0, parseHTML: (el) => Number(el.getAttribute("data-at")) || 0, renderHTML: (a) => (a.at ? { "data-at": String(a.at) } : {}) },
      resolved: { default: false, parseHTML: (el) => el.hasAttribute("data-resolved"), renderHTML: (a) => (a.resolved ? { "data-resolved": "" } : {}) },
      replies: { default: [], parseHTML: (el) => readReplies(el.getAttribute("data-replies")), renderHTML: (a) => (Array.isArray(a.replies) && a.replies.length ? { "data-replies": JSON.stringify(a.replies) } : {}) },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-note]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "crate-note" }), 0];
  },
});

/**
 * Text an AI skill wrote, inserted by Crate itself (never guessed from the text). Shown with a
 * light tint and a tooltip until accepted, which turns it into ordinary text. Exports as plain text.
 */
export const AiMark = Mark.create({
  name: "aiText",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      skill: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-ai") ?? "",
        renderHTML: (a) => ({ "data-ai": String(a.skill ?? ""), title: `Written by AI with @${String(a.skill ?? "")}. Accept AI text to make it ordinary text.` }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-ai]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "crate-ai" }), 0];
  },
});

/** Raised and lowered text (x², H₂O). Each turns the other off. Word keeps both. */
export const Superscript = Mark.create({
  name: "superscript",
  excludes: "subscript",
  parseHTML: () => [{ tag: "sup" }, { style: "vertical-align", getAttrs: (v) => (v === "super" ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ["sup", HTMLAttributes, 0],
});
export const Subscript = Mark.create({
  name: "subscript",
  excludes: "superscript",
  parseHTML: () => [{ tag: "sub" }, { style: "vertical-align", getAttrs: (v) => (v === "sub" ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ["sub", HTMLAttributes, 0],
});

/** Line spacing per paragraph or heading (1, 1.15, 1.5, 2), as in Word's Line spacing menu. */
export const LINE_SPACINGS = ["1", "1.15", "1.5", "2"] as const;
export const LineSpacing = Extension.create({
  name: "lineSpacing",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => {
              const v = el.style.lineHeight;
              return v && /^\d+(\.\d+)?$/.test(v) ? v : null;
            },
            renderHTML: (a) => (a.lineHeight ? { style: `line-height: ${String(a.lineHeight)}` } : {}),
          },
        },
      },
    ];
  },
});

/** A page break: the next content starts on a new page when printed or opened in Word. */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "", class: "crate-page-break", contenteditable: "false" }), ["span", {}, "Page break"]],
});

/**
 * Word files edited in place (lib/docs/word-keep.ts): where each paragraph, table, row and cell
 * came from in the original file, so untouched ones are saved back exactly as they were.
 */
export const WordSource = Extension.create({
  name: "wordSource",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading", "table", "tableRow", "tableCell", "tableHeader", "pageBreak"],
        attributes: {
          wx: { default: null, parseHTML: (el) => el.getAttribute("data-wx"), renderHTML: (a) => (a.wx ? { "data-wx": String(a.wx) } : {}) },
        },
      },
    ];
  },
});

/** A Word run's own formatting (character style, language, spacing…), kept for when its paragraph is rewritten. */
export const WordRun = Mark.create({
  name: "wordRun",
  addAttributes() {
    return { rpr: { default: "", parseHTML: (el) => el.getAttribute("data-wr") ?? "", renderHTML: (a) => (a.rpr ? { "data-wr": String(a.rpr) } : {}) } };
  },
  parseHTML: () => [{ tag: "span[data-wr]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});

const wordAttrs = {
  wx: { default: null },
  kind: { default: "other" },
  label: { default: "" },
  title: { default: "" },
  img: { default: null },
  /** A picture's size on the page, in CSS pixels. */
  w: { default: null },
  h: { default: null },
  /** Which footnote ("f2") or endnote ("e2") this mark belongs to; its text is the title. */
  note: { default: null },
  /** What a tracked change holds, as document JSON, for when it's accepted or rejected. */
  inner: { default: null },
};
const readWordAttrs = (el: HTMLElement) => ({ wx: el.getAttribute("data-wx"), kind: el.getAttribute("data-kind") ?? "other", label: el.getAttribute("data-label") ?? "", title: el.getAttribute("title") ?? "", img: el.querySelector("img")?.getAttribute("src") ?? null, w: Number(el.getAttribute("data-w")) || null, h: Number(el.getAttribute("data-h")) || null, note: el.getAttribute("data-note"), inner: el.getAttribute("data-inner") });

/**
 * Something in a Word file that Crate keeps exactly but can't edit: a field, footnote or comment
 * mark, tracked change, picture, text box or equation. It can be moved or deleted with the text
 * around it.
 */
export const WordInline = Node.create({
  name: "wordInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,
  addNodeView: () => wordInlineView,
  addAttributes: () => wordAttrs,
  parseHTML: () => [{ tag: "span[data-word-inline]", getAttrs: (el) => readWordAttrs(el as HTMLElement) }],
  renderHTML: ({ node }) => {
    const a = node.attrs as WordInlineAttrs;
    const attrs = { "data-word-inline": "", "data-wx": a.wx ?? "", "data-kind": a.kind, "data-label": a.label, title: a.title || a.label, class: "crate-word-inline", contenteditable: "false", ...(a.w ? { "data-w": String(a.w) } : {}), ...(a.h ? { "data-h": String(a.h) } : {}), ...(a.note ? { "data-note": a.note } : {}), ...(a.inner ? { "data-inner": a.inner } : {}) };
    return a.img ? ["span", attrs, ["img", { src: a.img, alt: a.label || "Picture", ...(a.w ? { width: String(a.w) } : {}) }]] : ["span", attrs, a.label];
  },
});

/** A whole block from a Word file that Crate keeps but can't edit, such as a table of contents. */
export const WordBlock = Node.create({
  name: "wordBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes: () => wordAttrs,
  parseHTML: () => [{ tag: "div[data-word-block]", getAttrs: (el) => readWordAttrs(el as HTMLElement) }],
  renderHTML: ({ node }) => {
    const a = node.attrs as { wx: string | null; kind: string; label: string };
    return ["div", { "data-word-block": "", "data-wx": a.wx ?? "", "data-kind": a.kind, "data-label": a.label, class: "crate-word-block", contenteditable: "false", title: "Kept as it is in Word" }, a.label];
  },
});

/** Without history when editing live: the shared document brings its own undo, per person. */
export function docExtensions(opts: { history?: boolean } = {}): Extensions {
  return [
    StarterKit.configure({
      ...(opts.history === false ? { undoRedo: false as const } : {}),
      heading: { levels: [1, 2, 3, 4] },
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        protocols: ["http", "https", "mailto"],
        isAllowedUri: (url) => isSafeHref(url),
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      },
    }),
    TableKit.configure({ table: { resizable: false } }),
    // Images live inside the document as data URLs; nothing is fetched from the network.
    Image.configure({ allowBase64: true, inline: false, resize: { enabled: true, minWidth: 24, minHeight: 24, alwaysPreserveAspectRatio: true, directions: ["bottom-right", "bottom-left"] } }),
    // Word-style formatting: font, size, colour, highlight and alignment, all exported to .docx.
    TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    // Checklists, as in Google Docs. Word export writes ☐ / ☒ in front of each item.
    TaskList,
    TaskItem.configure({ nested: true }),
    NoteMark,
    AiMark,
    Superscript,
    Subscript,
    LineSpacing,
    PageBreak,
    PageAttribute,
    Folding,
    SummaryAttribute,
    CoverAttribute,
    MathAnswer,
    AppBlock,
    WordSource,
    WordRun,
    WordInline,
    WordBlock,
  ];
}

const docSchema = z.object({
  format: z.literal("crate-doc"),
  version: z.literal(1),
  content: z.object({ type: z.literal("doc") }).passthrough(),
});

export type CrateDoc = { format: "crate-doc"; version: 1; content: JSONContent };

export function emptyDoc(): CrateDoc {
  return { format: "crate-doc", version: 1, content: { type: "doc", content: [{ type: "paragraph" }] } };
}

export function serializeDoc(content: JSONContent): Blob {
  const doc: CrateDoc = { format: "crate-doc", version: 1, content };
  return new Blob([JSON.stringify(doc)], { type: DOC_MIME });
}

export function parseDoc(text: string): { ok: true; doc: CrateDoc } | { ok: false; message: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: "The file isn't valid JSON, so it isn't a Crate document Crate can open." };
  }
  const r = docSchema.safeParse(raw);
  if (!r.success) {
    const v = (raw as { version?: unknown } | null)?.version;
    if (typeof v === "number" && v > 1) return { ok: false, message: `This document was saved by a newer version of Crate (format ${v}).` };
    return { ok: false, message: "This JSON isn't a Crate document." };
  }
  return { ok: true, doc: r.data as CrateDoc };
}

/** Plain text of a document, paragraphs separated by blank lines. */
export function docText(node: JSONContent): string {
  const blocks: string[] = [];
  const inline = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : n.type === "hardBreak" ? "\n" : n.type === "wordInline" ? String(n.attrs?.label ?? "") : (n.content ?? []).map(inline).join(""));
  const walk = (n: JSONContent, prefix = "") => {
    switch (n.type) {
      case "paragraph":
      case "heading":
      case "codeBlock":
        blocks.push(prefix + inline(n));
        return;
      case "horizontalRule":
        blocks.push("---");
        return;
      case "bulletList":
      case "orderedList":
      case "taskList":
        (n.content ?? []).forEach((li, i) => {
          const marker = n.type === "taskList" ? (li.attrs?.checked ? "[x] " : "[ ] ") : n.type === "bulletList" ? "- " : `${(n.attrs?.start ?? 1) + i}. `;
          (li.content ?? []).forEach((c, j) => walk(c, j === 0 ? prefix + marker : prefix + "   "));
        });
        return;
      case "tableRow":
        blocks.push((n.content ?? []).map((cell) => (cell.content ?? []).map(inline).join(" ")).join("\t"));
        return;
      case "image":
        blocks.push(`[Image${n.attrs?.alt ? `: ${n.attrs.alt}` : ""}]`);
        return;
      case "wordBlock":
        if (n.attrs?.label) blocks.push(String(n.attrs.label));
        return;
      case "appBlock":
        blocks.push(`[Interactive block: ${String(n.attrs?.name ?? "")}]`);
        return;
      default:
        (n.content ?? []).forEach((c) => walk(c, prefix));
    }
  };
  walk(node);
  return blocks.join("\n\n") + "\n";
}
