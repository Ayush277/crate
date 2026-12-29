/** Things saved for later: videos, pages, podcasts and papers, in lists a person names themself. */
import { z } from "zod";
import { readLinks, titleOf, toUrl } from "../tools/links.ts";

export const KINDS = ["video", "page", "podcast", "paper"] as const;
export type SavedKind = (typeof KINDS)[number];

const mark = z.object({
  id: z.string(),
  /** Seconds from the start of the video or episode. */
  at: z.number().nonnegative().default(0),
  text: z.string().default(""),
  /** A file in the library, and the page of it, to look at in this moment. */
  fileId: z.string().default(""),
  page: z.number().int().positive().default(1),
});
export type Mark = z.infer<typeof mark>;

const item = z.object({
  id: z.string(),
  kind: z.enum(KINDS).catch("page"),
  url: z.string(),
  title: z.string(),
  /** The channel, site, podcast or authors. */
  by: z.string().default(""),
  note: z.string().default(""),
  addedAt: z.number(),
  doneAt: z.number().nullable().default(null),
  /** Playlists it's in, by id. */
  lists: z.array(z.string()).default([]),
  image: z.string().default(""),
  /** Where the sound is, for an episode. */
  audio: z.string().default(""),
  /** In seconds; 0 when it isn't known. */
  length: z.number().nonnegative().default(0),
  /** Where the person stopped. */
  at: z.number().nonnegative().default(0),
  marks: z.array(mark).default([]),
  /** The library file with its text, once one is kept. */
  fileId: z.string().default(""),
  /** Sentences marked in a page. */
  lines: z.array(z.object({ id: z.string(), text: z.string(), note: z.string().default("") })).default([]),
});
export type SavedItem = z.infer<typeof item>;

export const savedSchema = z.object({
  items: z.array(item).default([]),
  lists: z.array(z.object({ id: z.string(), name: z.string(), /** Items in the person's own order; ones not listed come last. */ order: z.array(z.string()).default([]) })).default([]),
  /** Podcasts followed. */
  shows: z.array(z.object({ id: z.string(), name: z.string(), feed: z.string().default(""), image: z.string().default("") })).default([]),
  /** Lines of the older “Saved links.md” that were brought in, so they come only once. */
  brought: z.array(z.string()).default([]),
});
export type SavedFile = z.infer<typeof savedSchema>;
export type PlayList = SavedFile["lists"][number];

/** The video's id in any YouTube address, and the moment it points to. */
export function youtube(url: string): { id: string; at: number } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(?:www|m|music)\./, "");
  const id = host === "youtu.be" ? u.pathname.slice(1).split("/")[0] : /^youtube(?:-nocookie)?\.com$/.test(host) ? (u.searchParams.get("v") ?? /^\/(?:shorts|embed|live|v)\/([^/?]+)/.exec(u.pathname)?.[1]) : null;
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get("t") ?? u.searchParams.get("start") ?? "";
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  return { id, at: m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0 };
}
export const kindOf = (url: string): SavedKind => (youtube(url) ? "video" : /\.(?:mp3|m4a|ogg|aac|opus)(?:$|\?)/i.test(url) || /(?:podcasts\.apple|open\.spotify)\.com.*episode/i.test(url) ? "podcast" : /\.pdf(?:$|\?)|(?:^|\/\/)(?:www\.)?(?:arxiv|doi)\.org\//i.test(url) ? "paper" : "page");

const plain = (url: string) => {
  const y = youtube(url);
  return y ? `yt:${y.id}` : url.replace(/#.*$/, "").replace(/[?&](?:utm_\w+|fbclid|gclid|si|feature)=[^&]*/g, "").replace(/\/$/, "");
};
export const sameLink = (a: string, b: string) => plain(a) === plain(b);

export function newItem(raw: string, more: Partial<SavedItem> = {}, now = Date.now()): SavedItem {
  const url = toUrl(raw) ?? raw;
  const y = youtube(url);
  return {
    id: crypto.randomUUID(),
    kind: kindOf(url),
    title: y ? "YouTube video" : titleOf(url),
    by: y ? "YouTube" : new URL(url).hostname.replace(/^www\./, ""),
    note: "",
    addedAt: now,
    doneAt: null,
    lists: [],
    image: y ? `https://i.ytimg.com/vi/${y.id}/mqdefault.jpg` : "",
    length: 0,
    at: y?.at ?? 0,
    marks: [],
    fileId: "",
    lines: [],
    audio: /\.(?:mp3|m4a|ogg|aac|opus)(?:$|\?)/i.test(url) ? url : "",
    ...more,
    // The address decides the rest, so it always wins.
    url: y ? `https://www.youtube.com/watch?v=${y.id}` : url,
  };
}

/** Puts it on top. Saved again, it keeps its notes and lists and is to watch or read once more. */
export function withItem(s: SavedFile, it: SavedItem): SavedFile {
  const had = s.items.find((x) => sameLink(x.url, it.url));
  const next = had ? { ...had, addedAt: it.addedAt, doneAt: null, note: it.note || had.note, lists: [...new Set([...had.lists, ...it.lists])] } : it;
  return { ...s, items: [next, ...s.items.filter((x) => x !== had)] };
}
export const changeItem = (s: SavedFile, id: string, patch: Partial<SavedItem>): SavedFile => ({ ...s, items: s.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });

/** Links from the older “Saved links.md” that aren't here yet. The file itself stays as it is. */
export function bringLinks(s: SavedFile, md: string): SavedFile {
  const fresh = readLinks(md).filter((l) => !s.brought.includes(l.url) && !s.items.some((x) => sameLink(x.url, l.url)));
  if (!fresh.length) return s;
  const items = fresh.map((l) => {
    const added = Date.parse(l.day) || Date.now();
    return newItem(l.url, { title: l.title, note: l.note, addedAt: added, doneAt: l.done ? added : null });
  });
  return { ...s, items: [...s.items, ...items].sort((a, b) => b.addedAt - a.addedAt), brought: [...s.brought, ...fresh.map((l) => l.url)] };
}

/** 3725 as "1:02:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const [h, m, r] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(r).padStart(2, "0")}`;
}
/** "1:02:05", "12:30" or "90" in seconds. Null when it isn't a time. */
export function seconds(text: string): number | null {
  const m = /^\s*(?:(\d+):)?(\d{1,3}):(\d{2})\s*$/.exec(text);
  if (m) return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return /^\s*\d+\s*$/.test(text) ? Number(text) : null;
}

// ---------- playlists ----------

/** The things in a list, in the person's order. */
export function inList(s: SavedFile, listId: string): SavedItem[] {
  const order = s.lists.find((l) => l.id === listId)?.order ?? [];
  const at = (x: SavedItem) => (order.includes(x.id) ? order.indexOf(x.id) : order.length);
  return s.items.filter((x) => x.lists.includes(listId)).sort((a, b) => at(a) - at(b) || a.addedAt - b.addedAt);
}
export function putInList(s: SavedFile, itemId: string, listId: string, on: boolean): SavedFile {
  const lists = s.lists.map((l) => (l.id === listId ? { ...l, order: on ? [...l.order.filter((x) => x !== itemId), itemId] : l.order.filter((x) => x !== itemId) } : l));
  return { ...s, lists, items: s.items.map((x) => (x.id === itemId ? { ...x, lists: on ? [...new Set([...x.lists, listId])] : x.lists.filter((l) => l !== listId) } : x)) };
}
/** Moves one thing to the place another has now. */
export function moveInList(s: SavedFile, listId: string, itemId: string, to: number): SavedFile {
  const ids = inList(s, listId).map((x) => x.id).filter((x) => x !== itemId);
  ids.splice(Math.max(0, to), 0, itemId);
  return { ...s, lists: s.lists.map((l) => (l.id === listId ? { ...l, order: ids } : l)) };
}
export const addList = (s: SavedFile, name: string, id: string = crypto.randomUUID()): SavedFile => ({ ...s, lists: [...s.lists, { id, name: name.trim().slice(0, 80) || "Playlist", order: [] }] });
export const dropList = (s: SavedFile, id: string): SavedFile => ({ ...s, lists: s.lists.filter((l) => l.id !== id), items: s.items.map((x) => (x.lists.includes(id) ? { ...x, lists: x.lists.filter((l) => l !== id) } : x)) });

// ---------- moments ----------

export const inTime = (marks: readonly Mark[]): Mark[] => [...marks].sort((a, b) => a.at - b.at);
export function withMark(s: SavedFile, itemId: string, m: Omit<Mark, "id"> & { id?: string }): SavedFile {
  const whole = { ...m, id: m.id ?? crypto.randomUUID() };
  return { ...s, items: s.items.map((x) => (x.id === itemId ? { ...x, marks: inTime([...x.marks.filter((y) => y.id !== whole.id), whole]) } : x)) };
}
/** The last page linked at or before this moment. */
export const pageAt = (marks: readonly Mark[], at: number): Mark | null => inTime(marks).filter((m) => m.fileId && m.at <= at + 0.4).at(-1) ?? null;
/** Every moment that points to a file, for the file's own page. */
export const momentsFor = (s: SavedFile, fileId: string): { item: SavedItem; mark: Mark }[] =>
  s.items.flatMap((item) => item.marks.filter((m) => m.fileId === fileId).map((mark) => ({ item, mark }))).sort((a, b) => a.mark.page - b.mark.page || a.mark.at - b.mark.at);

/** Everything written while watching or reading, as a note with links back. */
export function notesOf(it: SavedItem, fileName: (id: string) => string): string {
  const head = `# ${it.title}\n\n${it.by ? `${it.by} · ` : ""}<${it.url}>\n`;
  const link = (at: number) => (youtube(it.url) ? `[${clock(at)}](https://youtu.be/${youtube(it.url)!.id}?t=${Math.floor(at)})` : `**${clock(at)}**`);
  const marks = inTime(it.marks).map((m) => `- ${link(m.at)} ${[m.text, m.fileId ? `(${fileName(m.fileId)}, page ${m.page})` : ""].filter(Boolean).join(" ")}`);
  const lines = it.lines.map((l) => `> ${l.text.replace(/\n+/g, " ")}\n${l.note ? `\n${l.note}\n` : ""}`);
  return [head, it.note ? `${it.note}\n` : "", marks.length ? `${marks.join("\n")}\n` : "", lines.join("\n")].filter(Boolean).join("\n");
}
