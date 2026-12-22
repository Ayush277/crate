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

/** Plain banner colours. Saved as kind "gradient" from when they were gradients, so older files still open with theirs. */
export const GRADIENTS: { id: string; name: string; css: string }[] = [
  { id: "dawn", name: "Dawn", css: "#D9776B" },
  { id: "lagoon", name: "Lagoon", css: "#2F7A86" },
  { id: "violet", name: "Violet", css: "#A08BC6" },
  { id: "citrus", name: "Citrus", css: "#E3A857" },
  { id: "aurora", name: "Aurora", css: "#6DB7A5" },
  { id: "night", name: "Night", css: "#2B2D30" },
  { id: "mesh", name: "Mesh", css: "#5B5BD6" },
  { id: "paper", name: "Paper", css: "#E9E3D6" },
  { id: "ocean", name: "Ocean", css: "#23445A" },
  { id: "blush", name: "Blush", css: "#D6A9C4" },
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
