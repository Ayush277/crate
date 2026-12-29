/** Highlights, notes and papers from Readwise and Zotero, read with the person's own key from their own browser. */
import { z } from "zod";

export type AppId = "readwise" | "zotero";
export const APPS: Record<AppId, { name: string; what: string; keyPage: string; where: string }> = {
  readwise: { name: "Readwise", what: "Highlights from books, articles, tweets and podcasts, with your notes.", keyPage: "https://readwise.io/access_token", where: "Press Get access token, and copy it." },
  zotero: { name: "Zotero", what: "Your papers, with the words you marked and your notes.", keyPage: "https://www.zotero.org/settings/keys/new", where: "Tick “Allow library access” and “Allow notes access”, save, and copy the key." },
};

const line = z.object({ id: z.string(), text: z.string(), note: z.string().default(""), /** “Page 12”, as that app says it. */ where: z.string().default("") });
const source = z.object({
  id: z.string(),
  app: z.enum(["readwise", "zotero"]),
  /** A paper or book, or something else the marks came from. */
  paper: z.boolean().default(false),
  title: z.string(),
  by: z.string().default(""),
  url: z.string().default(""),
  about: z.string().default(""),
  lines: z.array(line).default([]),
});
export type Outside = z.infer<typeof source>;
export const outsideSchema = z.object({ sources: z.array(source).default([]), brought: z.object({ readwise: z.number().default(0), zotero: z.number().default(0) }).default({ readwise: 0, zotero: 0 }) });
export type OutsideFile = z.infer<typeof outsideSchema>;

const keyName = (app: AppId) => `crate.${app}Key`;
export function outsideKey(app: AppId): string {
  try {
    return localStorage.getItem(keyName(app)) ?? "";
  } catch {
    return "";
  }
}
export function setOutsideKey(app: AppId, key: string): void {
  try {
    if (key.trim()) localStorage.setItem(keyName(app), key.trim());
    else localStorage.removeItem(keyName(app));
  } catch {
    /* Storage is blocked: it's asked for again next time. */
  }
}

const text = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const safeUrl = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v) ? v.slice(0, 2000) : "");
const MOST = 20_000;

async function get(app: AppId, url: string, headers: Record<string, string>, signal: AbortSignal): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { headers, signal, referrerPolicy: "no-referrer" });
  } catch (e) {
    signal.throwIfAborted();
    throw new Error(`${APPS[app].name} couldn't be reached. Check your internet and try again.`, { cause: e });
  }
  if (r.status === 401 || r.status === 403) throw new Error(`${APPS[app].name} didn't accept that key. Copy it again, whole.`);
  if (r.status === 429) throw new Error(`${APPS[app].name} asks to wait a little. Try again in a minute.`);
  if (!r.ok) throw new Error(`${APPS[app].name} answered with an error (${r.status}). Try again later.`);
  return r;
}

interface RwBook {
  user_book_id?: unknown;
  title?: unknown;
  readable_title?: unknown;
  author?: unknown;
  category?: unknown;
  source_url?: unknown;
  readwise_url?: unknown;
  is_deleted?: unknown;
  highlights?: { id?: unknown; text?: unknown; note?: unknown; location?: unknown; location_type?: unknown; is_deleted?: unknown }[];
}
export function readwiseSource(b: RwBook): Outside | null {
  const title = text(b.readable_title, 300) || text(b.title, 300);
  if (b.is_deleted || !title || b.user_book_id === undefined) return null;
  const lines = (b.highlights ?? []).flatMap((h) => {
    const t = text(h.text);
    if (!t || h.is_deleted) return [];
    return [{ id: `rw:${String(h.id)}`, text: t, note: text(h.note), where: typeof h.location === "number" && h.location_type === "page" ? `Page ${h.location}` : "" }];
  });
  return lines.length ? { id: `readwise:${String(b.user_book_id)}`, app: "readwise", paper: false, title, by: text(b.author, 200), url: safeUrl(b.source_url) || safeUrl(b.readwise_url), about: "", lines } : null;
}

async function fromReadwise(key: string, signal: AbortSignal, said: (n: number) => void): Promise<Outside[]> {
  const out: Outside[] = [];
  let cursor: string | null = null;
  let n = 0;
  do {
    const r = await get("readwise", `https://readwise.io/api/v2/export/${cursor ? `?pageCursor=${encodeURIComponent(cursor)}` : ""}`, { authorization: `Token ${key}` }, signal);
    const j = (await r.json()) as { results?: RwBook[]; nextPageCursor?: unknown };
    for (const b of j.results ?? []) {
      const s = readwiseSource(b);
      if (s) out.push(s);
      n += s?.lines.length ?? 0;
    }
    said(n);
    cursor = j.nextPageCursor ? String(j.nextPageCursor) : null;
  } while (cursor && n < MOST);
  return out;
}

export interface ZItem {
  key: string;
  data: { itemType?: string; parentItem?: string; title?: string; creators?: { firstName?: string; lastName?: string; name?: string }[]; date?: string; url?: string; DOI?: string; abstractNote?: string; annotationText?: string; annotationComment?: string; annotationPageLabel?: string; note?: string };
}
/** Words of a Zotero note, which is kept as a web page. */
const wordsOf = (html: string) =>
  html
    .replace(/<(?:br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Puts marks and notes under the paper they belong to: a mark hangs from a PDF, which hangs from the paper. */
export function zoteroSources(items: readonly ZItem[]): Outside[] {
  const by = new Map(items.map((i) => [i.key, i]));
  const top = (i: ZItem): ZItem => {
    let at = i;
    for (let n = 0; n < 4 && at.data.parentItem && by.has(at.data.parentItem); n++) at = by.get(at.data.parentItem)!;
    return at;
  };
  const out = new Map<string, Outside>();
  const sourceOf = (i: ZItem): Outside => {
    let s = out.get(i.key);
    if (!s) {
      const d = i.data;
      const who = (d.creators ?? []).map((c) => c.name ?? [c.firstName, c.lastName].filter(Boolean).join(" ")).filter(Boolean);
      const year = /\b(?:1[5-9]|20)\d\d\b/.exec(d.date ?? "")?.[0];
      const doi = text(d.DOI, 300);
      s = {
        id: `zotero:${i.key}`,
        app: "zotero",
        paper: !["note", "attachment", "annotation"].includes(d.itemType ?? ""),
        title: text(d.title, 300) || (d.itemType === "note" ? wordsOf(d.note ?? "").split("\n")[0]!.slice(0, 80) || "Note" : "Untitled"),
        by: [who.length > 3 ? `${who[0]} and others` : who.join(", "), year].filter(Boolean).join(" · "),
        url: safeUrl(d.url) || (doi ? `https://doi.org/${doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")}` : ""),
        about: text(d.abstractNote, 3000),
        lines: [],
      };
      out.set(i.key, s);
    }
    return s;
  };
  for (const i of items) {
    const d = i.data;
    if (d.itemType === "annotation") {
      const t = text(d.annotationText);
      const note = text(d.annotationComment);
      if (t || note) sourceOf(top(i)).lines.push({ id: `z:${i.key}`, text: t || note, note: t ? note : "", where: d.annotationPageLabel ? `Page ${text(d.annotationPageLabel, 12)}` : "" });
    } else if (d.itemType === "note") {
      const t = wordsOf(d.note ?? "").slice(0, 4000);
      if (t) sourceOf(top(i)).lines.push({ id: `z:${i.key}`, text: t, note: "", where: "Note" });
    } else if (d.itemType !== "attachment") sourceOf(i);
  }
  return [...out.values()].filter((s) => s.paper || s.lines.length);
}

async function fromZotero(key: string, signal: AbortSignal, said: (n: number) => void): Promise<Outside[]> {
  const headers = { "Zotero-API-Key": key, "Zotero-API-Version": "3" };
  const me = (await (await get("zotero", "https://api.zotero.org/keys/current", headers, signal)).json()) as { userID?: unknown };
  if (typeof me.userID !== "number") throw new Error("Zotero didn't accept that key. Copy it again, whole.");
  const items: ZItem[] = [];
  for (let start = 0; start < MOST; start += 100) {
    const page = (await (await get("zotero", `https://api.zotero.org/users/${me.userID}/items?format=json&limit=100&start=${start}`, headers, signal)).json()) as ZItem[];
    items.push(...page.filter((i) => i && typeof i.key === "string" && i.data));
    said(items.length);
    if (page.length < 100) break;
  }
  return zoteroSources(items);
}

export const bringFrom = (app: AppId, key: string, signal: AbortSignal, said: (n: number) => void = () => undefined): Promise<Outside[]> => (app === "readwise" ? fromReadwise : fromZotero)(key.trim(), signal, said);
export const withApp = (f: OutsideFile, app: AppId, sources: Outside[], at: number): OutsideFile => ({ sources: [...f.sources.filter((s) => s.app !== app), ...sources], brought: { ...f.brought, [app]: at } });
