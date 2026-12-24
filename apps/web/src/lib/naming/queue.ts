import { isShortNumber, saysNothing } from "./names";

/** Files just added under a name that says nothing, waiting for their words to be read. Each gets one try. */
let waiting: ReadonlyMap<string, string> = new Map();
const listeners = new Set<() => void>();
const set = (next: ReadonlyMap<string, string>) => {
  waiting = next;
  listeners.forEach((l) => l());
};

export function queueNaming(files: { id: string; name: string }[]) {
  const poor = files.filter((f) => saysNothing(f.name) && !isShortNumber(f.name));
  if (poor.length) set(new Map([...waiting, ...poor.map((f) => [f.id, f.name] as const)]));
}
export function doneNaming(ids: string[]) {
  if (ids.length) set(new Map([...waiting].filter(([id]) => !ids.includes(id))));
}
export const waitingNames = () => waiting;
export function onNaming(run: () => void): () => void {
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
