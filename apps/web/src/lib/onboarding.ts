/** What the first-steps checklist on Home remembers. The other two steps are read from the library itself. */

const KEY = "crate.checklist.v1";
const EVENT = "crate:checklist";

export interface Checklist {
  /** A search has found something inside a file. */
  searched: boolean;
  hidden: boolean;
}

export function readChecklist(): Checklist {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Checklist> | null;
    return { searched: v?.searched === true, hidden: v?.hidden === true };
  } catch {
    return { searched: false, hidden: false };
  }
}

export function updateChecklist(patch: Partial<Checklist>): void {
  const now = readChecklist();
  const next = { ...now, ...patch };
  if (next.searched === now.searched && next.hidden === now.hidden) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: shown again next time */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onChecklist(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
