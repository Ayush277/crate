/**
 * Where you were working in each file: the cursor in text and documents, the cell in a spreadsheet, the
 * slide in a presentation, and whether it was open in Edit. Kept in this browser only. How far you had
 * read is kept separately (lib/reading.ts).
 */
export interface LeftAt {
  edit?: boolean;
  /** Word and PowerPoint: their own editor was open. */
  editor?: boolean;
  /** Cursor position in text and documents, and the first character in view (text). */
  pos?: number;
  top?: number;
  sheet?: number;
  row?: number;
  col?: number;
  slide?: number;
  /** When it was saved. */
  t?: number;
}

const KEY = "crate.leftAt.v1";
const LIMIT = 300;

export function parseLeft(raw: string | null): Record<string, LeftAt> {
  try {
    const all = JSON.parse(raw ?? "{}") as unknown;
    if (!all || typeof all !== "object" || Array.isArray(all)) return {};
    const out: Record<string, LeftAt> = {};
    for (const [id, v] of Object.entries(all as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      const x = v as Record<string, unknown>;
      const at: LeftAt = {};
      if (typeof x.edit === "boolean") at.edit = x.edit;
      if (typeof x.editor === "boolean") at.editor = x.editor;
      for (const k of ["pos", "top", "sheet", "row", "col", "slide", "t"] as const) if (Number.isInteger(x[k]) && (x[k] as number) >= 0) at[k] = x[k] as number;
      out[id] = at;
    }
    return out;
  } catch {
    return {};
  }
}

const readAll = () => {
  try {
    return parseLeft(localStorage.getItem(KEY));
  } catch {
    return {};
  }
};

export const readLeft = (id: string): LeftAt => readAll()[id] ?? {};

/** Adds to what's known about a file, keeping the newest files only. */
export function withLeft(all: Record<string, LeftAt>, id: string, patch: LeftAt, now: number): Record<string, LeftAt> {
  const next = { ...all, [id]: { ...all[id], ...patch, t: now } };
  const ids = Object.keys(next);
  return ids.length <= LIMIT ? next : Object.fromEntries(Object.entries(next).sort((a, b) => (b[1].t ?? 0) - (a[1].t ?? 0)).slice(0, LIMIT));
}

export function saveLeft(id: string, patch: LeftAt): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(withLeft(readAll(), id, patch, Date.now())));
  } catch {
    /* storage blocked: the file opens at its start next time */
  }
}

/** Saves a little after the last change, and at once when the page or the editor closes. */
export function leftSaver(id: string, wait = 400) {
  let patch: LeftAt | null = null;
  let timer = 0;
  const flush = () => {
    window.clearTimeout(timer);
    timer = 0;
    if (patch) saveLeft(id, patch);
    patch = null;
  };
  window.addEventListener("pagehide", flush);
  return {
    note(p: LeftAt) {
      patch = { ...patch, ...p };
      if (!timer) timer = window.setTimeout(flush, wait);
    },
    stop() {
      flush();
      window.removeEventListener("pagehide", flush);
    },
  };
}

/** Putting the cursor back opens the on-screen keyboard on phones, so there it's placed but not focused. */
export const mayFocus = () => window.matchMedia("(pointer: fine)").matches;
