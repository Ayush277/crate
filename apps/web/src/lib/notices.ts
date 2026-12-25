import type { FileRecord } from "@crate/file-core";

/**
 * What the bell says, kept on this device only. Its colour says how it stands: green is news (a file
 * came in or changed, a new version), yellow is coming up (a reminder, a date), and red needs you
 * (late tasks, a sync that stopped). `about` says what each one is about.
 */
export type Tone = "bad" | "soon" | "good";
export type About = "files" | "sync" | "backup" | "reminder" | "date" | "tasks" | "update" | "crate";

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
  /** Keeps a dot on the bell until it's put right, even once it's been read. */
  stays?: boolean;
}

export interface Kept {
  list: Notice[];
  /** Read in the list. */
  seen: string[];
  /** Its label has slid out beside the bell. */
  told: string[];
}

const KEY = "crate.notices.v1";
const MOST = 60;
const KEEP_MS = 30 * 86_400_000;
/** The same thing within this long is still the same news. */
export const SAME_MS = 30 * 60_000;
const NOTHING: Kept = { list: [], seen: [], told: [] };
const ORDER: Record<Tone, number> = { bad: 0, soon: 1, good: 2 };

export const newsKey = (n: Notice) => `${n.id}@${n.since ?? 0}`;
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
    return v ? { list: Array.isArray(v.list) ? v.list.filter(isNotice) : [], seen: texts(v.seen), told: texts(v.told) } : NOTHING;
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
/** Forgets having read what's no longer there, so it's news if it ever comes back. The same object when there's nothing to forget. */
export function withoutGone(k: Kept, present: readonly Notice[]): Kept {
  const keys = new Set(present.map(newsKey));
  const seen = k.seen.filter((x) => keys.has(x));
  const told = k.told.filter((x) => keys.has(x));
  return seen.length === k.seen.length && told.length === k.told.length ? k : { ...k, seen, told };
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

/** Puts something in the bell. `files` are the ones it's about, so they aren't also reported as added or changed. */
export function say(n: Omit<Notice, "at" | "since">, files?: readonly string[]): void {
  if (typeof window === "undefined") return;
  if (files) spokenFor(files);
  change((k) => withNotice(k, n, Date.now()));
}
export const readNotices = (shown: readonly Notice[]) => change((k) => withRead(k, shown));
export const forgetGone = (present: readonly Notice[]) => {
  if (withoutGone(noticesNow(), present) !== noticesNow()) change((k) => withoutGone(k, present));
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
