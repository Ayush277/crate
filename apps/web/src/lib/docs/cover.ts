import { Extension } from "@tiptap/core";

/**
 * A banner across the top of a document, a page icon, and pinned files shown under them, as in
 * Notion. Stored in the document; Word and Markdown exports leave them out.
 */
export const CoverAttribute = Extension.create({
  name: "docCover",
  addGlobalAttributes() {
    return [{ types: ["doc"], attributes: { cover: { default: null, rendered: false }, pageIcon: { default: null, rendered: false }, pinnedFiles: { default: null, rendered: false } } }];
  },
});

export const MAX_COVER_BYTES = 1.5 * 1024 * 1024;
export const MAX_PINNED = 12;

export const GRADIENTS: { id: string; name: string; css: string }[] = [
  { id: "dawn", name: "Dawn", css: "linear-gradient(120deg,#ffb88c 0%,#de6262 100%)" },
  { id: "lagoon", name: "Lagoon", css: "linear-gradient(120deg,#43cea2 0%,#185a9d 100%)" },
  { id: "violet", name: "Violet", css: "linear-gradient(120deg,#a18cd1 0%,#fbc2eb 100%)" },
  { id: "citrus", name: "Citrus", css: "linear-gradient(120deg,#f6d365 0%,#fda085 100%)" },
  { id: "aurora", name: "Aurora", css: "linear-gradient(120deg,#00c9ff 0%,#92fe9d 100%)" },
  { id: "night", name: "Night", css: "linear-gradient(120deg,#232526 0%,#414345 100%)" },
  { id: "mesh", name: "Mesh", css: "radial-gradient(at 20% 30%,#7f5af0 0,transparent 55%),radial-gradient(at 80% 20%,#2cb67d 0,transparent 50%),radial-gradient(at 60% 90%,#ff8906 0,transparent 55%),#16161a" },
  { id: "paper", name: "Paper", css: "linear-gradient(180deg,#f5f0e6 0%,#e8dfcf 100%)" },
  { id: "ocean", name: "Ocean", css: "linear-gradient(160deg,#0f2027 0%,#203a43 50%,#2c5364 100%)" },
  { id: "blush", name: "Blush", css: "linear-gradient(120deg,#fbc2eb 0%,#a6c1ee 100%)" },
];

export type Cover = { kind: "gradient"; id: string; y?: number } | { kind: "image"; src: string; y?: number };

export function readCover(raw: unknown): Cover | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as { kind?: unknown; id?: unknown; src?: unknown; y?: unknown };
  const y = typeof c.y === "number" && c.y >= 0 && c.y <= 100 ? c.y : 50;
  if (c.kind === "gradient" && typeof c.id === "string" && GRADIENTS.some((g) => g.id === c.id)) return { kind: "gradient", id: c.id, y };
  if (c.kind === "image" && typeof c.src === "string" && /^data:image\/(png|gif|jpeg|webp);base64,/.test(c.src)) return { kind: "image", src: c.src, y };
  return null;
}

export function readPageIcon(raw: unknown): string | null {
  return typeof raw === "string" && raw.length > 0 && raw.length <= 16 ? raw : null;
}

export function readPinned(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x.length <= 64).slice(0, MAX_PINNED) : [];
}
