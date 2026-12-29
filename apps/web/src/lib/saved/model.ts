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
});
export type SavedItem = z.infer<typeof item>;

export const savedSchema = z.object({
  items: z.array(item).default([]),
  lists: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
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
    audio: /\.(?:mp3|m4a|ogg|aac|opus)(?:$|\?)/i.test(url) ? url : "",
    length: 0,
    at: y?.at ?? 0,
    marks: [],
    fileId: "",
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
