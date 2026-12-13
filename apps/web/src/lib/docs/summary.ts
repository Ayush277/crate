import { Extension, type JSONContent } from "@tiptap/core";
import { z } from "zod";

/**
 * Up to three summary tiles above a document: word count, checklist progress, a count of
 * headings, tables, pictures or links, days to a target date, or a number you type.
 * Stored on the document (`summary`), so they travel with the file.
 */

export const MAX_TILES = 3;
const tile = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("words"), label: z.string().max(40).catch("") }),
  z.object({ kind: z.literal("tasks"), label: z.string().max(40).catch("") }),
  z.object({ kind: z.literal("count"), label: z.string().max(40).catch(""), of: z.enum(["headings", "tables", "images", "links"]).catch("headings") }),
  z.object({ kind: z.literal("date"), label: z.string().max(40).catch(""), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ kind: z.literal("number"), label: z.string().max(40).catch(""), value: z.number(), unit: z.string().max(12).catch("") }),
]);
export type Tile = z.infer<typeof tile>;
export const tilesSchema = z.array(tile.or(z.null()).catch(null)).transform((t) => t.filter((x): x is Tile => x !== null).slice(0, MAX_TILES));

export function readTiles(raw: unknown): Tile[] {
  const r = tilesSchema.safeParse(raw ?? []);
  return r.success ? r.data : [];
}

export interface DocStats {
  words: number;
  tasks: { done: number; total: number };
  headings: number;
  tables: number;
  images: number;
  links: number;
}

export function docStats(doc: JSONContent): DocStats {
  const s: DocStats = { words: 0, tasks: { done: 0, total: 0 }, headings: 0, tables: 0, images: 0, links: 0 };
  const walk = (n: JSONContent) => {
    // Words are counted per paragraph, so a word split by formatting (half bold) counts once.
    if (n.content?.some((c) => c.type === "text")) {
      const text = n.content.map((c) => (c.type === "text" ? (c.text ?? "") : " ")).join("");
      s.words += text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
      s.links += new Set(n.content.flatMap((c) => c.marks?.filter((m) => m.type === "link").map((m) => String(m.attrs?.href)) ?? [])).size;
    }
    if (n.type === "heading") s.headings++;
    else if (n.type === "table") s.tables++;
    else if (n.type === "image") s.images++;
    else if (n.type === "taskItem") {
      s.tasks.total++;
      if (n.attrs?.checked) s.tasks.done++;
    }
    n.content?.forEach(walk);
  };
  walk(doc);
  return s;
}

const COUNT_NAMES = { headings: ["heading", "headings"], tables: ["table", "tables"], images: ["picture", "pictures"], links: ["link", "links"] } as const;

/** Whole days from `today` to `date` (both YYYY-MM-DD), in local time. */
export function daysUntil(date: string, today: Date): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(y, m - 1, d).getTime();
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.round((target - now) / 86_400_000);
}

/** What a tile shows: a big value, a caption, and progress from 0 to 1 where it has one. */
export function tileView(t: Tile, s: DocStats, today: Date): { value: string; caption: string; progress: number | null; tone: "plain" | "good" | "late" } {
  switch (t.kind) {
    case "words":
      return { value: s.words.toLocaleString(), caption: t.label || (s.words === 1 ? "word" : "words"), progress: null, tone: "plain" };
    case "tasks": {
      const { done, total } = s.tasks;
      return { value: total ? `${done}/${total}` : "—", caption: t.label || (total ? `checklist items done · ${Math.round((done / total) * 100)}%` : "no checklist items yet"), progress: total ? done / total : null, tone: total && done === total ? "good" : "plain" };
    }
    case "count": {
      const n = s[t.of];
      const [one, many] = COUNT_NAMES[t.of];
      return { value: n.toLocaleString(), caption: t.label || (n === 1 ? one : many), progress: null, tone: "plain" };
    }
    case "date": {
      const d = daysUntil(t.date, today);
      const when = d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : d > 0 ? `in ${d} days` : `${-d} days ago`;
      const pretty = new Date(`${t.date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
      return { value: d > 1 ? `${d} days` : when[0]!.toUpperCase() + when.slice(1), caption: `${t.label || "Target"} · ${pretty}`, progress: null, tone: d < 0 ? "late" : "plain" };
    }
    case "number":
      return { value: `${t.value.toLocaleString(undefined, { maximumFractionDigits: 4 })}${t.unit ? ` ${t.unit}` : ""}`, caption: t.label || "Value", progress: null, tone: "plain" };
  }
}

export const SummaryAttribute = Extension.create({
  name: "docSummary",
  addGlobalAttributes() {
    return [{ types: ["doc"], attributes: { summary: { default: null, rendered: false } } }];
  },
});
