import type { FileRecord } from "@crate/file-core";
import { isShortNumber, saysNothing } from "./names";

/** Files just added, waiting for their words to be read: for a name, a folder, or both. Each gets one try. */
export interface Waiting {
  name: string;
  /** Its name says nothing, so it may get one from the words inside. */
  rename: boolean;
  /** It was put nowhere in particular, so it may go into the folder it belongs in. */
  sort: boolean;
}
let waiting: ReadonlyMap<string, Waiting> = new Map();
const listeners = new Set<() => void>();
const set = (next: ReadonlyMap<string, Waiting>) => {
  waiting = next;
  listeners.forEach((l) => l());
};

export function queueTidy(files: Pick<FileRecord, "id" | "name" | "folderId">[]) {
  const list = files.map((f) => [f.id, { name: f.name, rename: saysNothing(f.name) && !isShortNumber(f.name), sort: f.folderId === null }] as const).filter(([, w]) => w.rename || w.sort);
  if (list.length) set(new Map([...waiting, ...list]));
}
export function doneTidying(ids: string[]) {
  if (ids.length) set(new Map([...waiting].filter(([id]) => !ids.includes(id))));
}
export const waitingFiles = () => waiting;
export function onTidying(run: () => void): () => void {
  listeners.add(run);
  return () => void listeners.delete(run);
}

/* ---------- the names files came with, on this device only ---------- */

export const FIRST_NAMES = "crate.first-names";
const read = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(FIRST_NAMES) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};
export const firstName = (id: string): string | null => read()[id] ?? null;
export function keepFirstNames(changes: { id: string; from: string; to: string }[]) {
  const all = read();
  for (const c of changes) {
    if (all[c.id] === c.to) delete all[c.id];
    else all[c.id] ??= c.from;
  }
  try {
    localStorage.setItem(FIRST_NAMES, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-1000))));
  } catch {
    /* storage full or blocked: the activity log still has the old name */
  }
}

/* ---------- files sent to the tool from the library ---------- */

export const NAMES_HREF = "/app/tools/?t=names";
let sent: string[] = [];
export const sendToNames = (ids: string[]) => {
  sent = ids;
};
export const sentToNames = () => sent;
