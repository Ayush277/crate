import type { FileRecord } from "@crate/file-core";

/**
 * What the bell says, kept on this device only. Its colour says how it stands: green is news (a file
 * came in or changed, a new version), yellow is coming up (a reminder, a date), and red needs you
 * (late tasks, a sync that stopped). `about` says what each one is about.
 */
export type Tone = "bad" | "soon" | "good";
export type About = "files" | "sync" | "backup" | "reminder" | "date" | "tasks" | "money" | "work" | "update" | "crate";

export interface Notice {
  /** The same thing said again takes the place of the last time. */
  id: string;
  tone: Tone;
  about: About;
  title: string;
  note?: string;
  /** Where it's dealt with. */
  href?: string;
  /** When it was said. Missing for something that's simply so until it's put right, like a late task. */
  at?: number;
  /** Which time round this is: a higher one counts as new again. */
  since?: number;
  /** Already said in another way (a message, or by the person doing it), so it only colours the bell. */
  quiet?: boolean;
}

export interface Kept {
  list: Notice[];
  /** Read in the list. */
  seen: string[];
  /** Its label has slid out beside the bell. */
  told: string[];
  /** When something that was read stopped being there, by its id. */
  away?: Readonly<Record<string, number>>;
}

const KEY = "crate.notices.v1";
const MOST = 60;
const KEEP_MS = 30 * 86_400_000;
/** The same thing within this long is still the same news, and so is a problem that comes back. */
export const SAME_MS = 24 * 3_600_000;
const NOTHING: Kept = { list: [], seen: [], told: [] };
const ORDER: Record<Tone, number> = { bad: 0, soon: 1, good: 2 };

export const newsKey = (n: Notice) => `${n.id}@${n.since ?? 0}`;
const splitKey = (key: string): [string, number] => [key.slice(0, key.lastIndexOf("@")), Number(key.slice(key.lastIndexOf("@") + 1)) || 0];
/** Whether one is among these keys, or an earlier time round of one that is. */
export function among(keys: readonly string[]): (n: Notice) => boolean {
  const last = new Map<string, number>();
  for (const key of keys) {
    const [id, since] = splitKey(key);
    last.set(id, Math.max(last.get(id) ?? 0, since));
  }
  return (n) => (last.get(n.id) ?? -1) >= (n.since ?? 0);
}
/** Red first, then yellow, then green; newest first within each. What has no time was there before any of it. */
export const byTone = (a: Notice, b: Notice) => ORDER[a.tone] - ORDER[b.tone] || (b.at ?? Infinity) - (a.at ?? Infinity) || 0;
/** The most serious of these, or null when there are none. */
export const worst = (list: readonly Notice[]): Tone | null => list.reduce<Tone | null>((w, n) => (w === null || ORDER[n.tone] < ORDER[w] ? n.tone : w), null);

const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const isNotice = (v: unknown): v is Notice => {
  const n = v as Partial<Notice> | null;
  return !!n && typeof n.id === "string" && typeof n.title === "string" && typeof n.about === "string" && typeof n.at === "number" && n.tone !== undefined && n.tone in ORDER;
};
export function parseKept(raw: string | null): Kept {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Kept> | null;
    if (!v) return NOTHING;
    const away = Object.entries(v.away && typeof v.away === "object" ? v.away : {}).filter((e): e is [string, number] => typeof e[1] === "number");
    return { list: Array.isArray(v.list) ? v.list.filter(isNotice) : [], seen: texts(v.seen), told: texts(v.told), ...(away.length ? { away: Object.fromEntries(away) } : {}) };
  } catch {
    return NOTHING;
  }
}

/** Adds one, in place of the last time the same thing was said. Said again soon after, it keeps its place as read. */
export function withNotice(k: Kept, n: Notice, now: number): Kept {
  const was = k.list.find((x) => x.id === n.id);
  const since = was?.at !== undefined && was.title === n.title && now - was.at < SAME_MS ? was.since : now;
  return { ...k, list: [{ ...n, at: now, since }, ...k.list.filter((x) => x.id !== n.id && now - (x.at ?? 0) < KEEP_MS)].slice(0, MOST) };
}

const LAST = 300;
/** Everything `shown` has been read. */
export function withRead(k: Kept, shown: readonly Notice[]): Kept {
  const join = (had: string[]) => [...new Set([...had, ...shown.map(newsKey)])].slice(-LAST);
  return { ...k, seen: join(k.seen), told: join(k.told) };
}
/**
 * Forgets having read what has been gone for a day, so it's news if it ever comes back. Not sooner: on
 * opening Crate some things take a moment to be looked up, and a problem can come and go. The same object
 * when there's nothing to change.
 */
export function withoutGone(k: Kept, present: readonly Notice[], now = Date.now()): Kept {
  const here = new Set(present.map((n) => n.id));
  const was = k.away ?? {};
  const away: Record<string, number> = {};
  const gone = new Set<string>();
  for (const id of new Set([...k.seen, ...k.told].map((key) => splitKey(key)[0]))) {
    if (here.has(id)) continue;
    const at = was[id] ?? now;
    if (now - at > SAME_MS) gone.add(id);
    else away[id] = at;
  }
  const ids = Object.keys(away);
  if (!gone.size && ids.length === Object.keys(was).length && ids.every((id) => was[id] === away[id])) return k;
  const stay = (key: string) => !gone.has(splitKey(key)[0]);
  const { away: _old, ...rest } = k;
  void _old;
  return { ...rest, seen: k.seen.filter(stay), told: k.told.filter(stay), ...(ids.length ? { away } : {}) };
}

let kept: Kept | null = null;
const hearers = new Set<() => void>();
const load = () => {
  try {
    return parseKept(localStorage.getItem(KEY));
  } catch {
    return NOTHING; // storage blocked: this session only
  }
};

function change(fn: (k: Kept) => Kept) {
  // Read again: another tab may have added to it.
  const was = load();
  const next = fn(was === NOTHING && kept ? kept : was);
  kept = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: this session only */
  }
  hearers.forEach((f) => f());
}

export function onNotices(fn: () => void): () => void {
  const other = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    kept = null;
    fn();
  };
  hearers.add(fn);
  window.addEventListener("storage", other);
  return () => {
    hearers.delete(fn);
    window.removeEventListener("storage", other);
  };
}
export const noticesNow = (): Kept => (kept ??= load());
export const noNotices = (): Kept => NOTHING;

/**
 * Puts something in the bell. `files` are the ones it's about, so they aren't also reported as added or
 * changed. `seen` is for what happened in front of the person: it's in the list, and the bell stays quiet.
 */
export function say(n: Omit<Notice, "at" | "since">, files?: readonly string[], seen = false): void {
  if (typeof window === "undefined") return;
  if (files) spokenFor(files);
  change((k) => {
    const next = withNotice(k, n, Date.now());
    return seen ? withRead(next, next.list.slice(0, 1)) : next;
  });
}
export const readNotices = (shown: readonly Notice[]) => change((k) => withRead(k, shown));
export const forgetGone = (present: readonly Notice[]) => {
  const now = Date.now();
  if (withoutGone(noticesNow(), present, now) !== noticesNow()) change((k) => withoutGone(k, present, now));
};
export const labelShown = (list: readonly Notice[]) => change((k) => ({ ...k, told: [...new Set([...k.told, ...list.map(newsKey)])].slice(-LAST) }));
/** Takes what has been said in one colour off the list. What still needs doing stays until it's done. */
export const clearNotices = (tone: Tone) => change((k) => ({ ...k, list: k.list.filter((n) => n.tone !== tone) }));

// ---- Files that came in or changed ------------------------------------------------------------

/** Files something else has already spoken for (they came by sync, or from your phone), and when. */
const spoken = new Map<string, number>();
const SPOKEN_MS = 60_000;
export function spokenFor(ids: readonly string[], now = Date.now()) {
  for (const [id, at] of spoken) if (now - at > SPOKEN_MS) spoken.delete(id);
  for (const id of ids) spoken.set(id, now);
}
export const isSpokenFor = (id: string, now = Date.now()) => now - (spoken.get(id) ?? -Infinity) < SPOKEN_MS;

export type Marks = ReadonlyMap<string, { at: number; sha: string | null }>;
export const marksOf = (files: readonly FileRecord[]): Marks => new Map(files.map((f) => [f.id, { at: f.modifiedAt, sha: f.sha256 }]));

/** Files that weren't there before, and ones whose contents have changed since. */
export function fileNews(before: Marks, files: readonly FileRecord[]): { added: FileRecord[]; changed: FileRecord[] } {
  const added: FileRecord[] = [];
  const changed: FileRecord[] = [];
  for (const f of files) {
    if (f.trashedAt !== null) continue;
    const was = before.get(f.id);
    if (!was) added.push(f);
    else if (was.at !== f.modifiedAt && !(was.sha !== null && was.sha === f.sha256)) changed.push(f);
  }
  return { added, changed };
}

/** “A”, “A and B”, “A, B and 3 more”. */
export function someNames(names: readonly string[], more: (n: number) => string, and: string, most = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  const shown = names.length > most ? [...names.slice(0, most), more(names.length - most)] : [...names];
  return `${shown.slice(0, -1).join(", ")} ${and} ${shown[shown.length - 1]!}`;
}
