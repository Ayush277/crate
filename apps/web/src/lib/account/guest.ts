/**
 * Guest mode (decision 0073): on a copy of Crate with accounts, people who haven't signed up can
 * open two files. Everything else (more files, live editing, sharing, converting, PDF tools, Ask,
 * Extract, Team) asks them to sign up, which is free. The two files are remembered in this
 * browser. It's a nudge, not a lock: the files are on the person's own device either way.
 */

export const GUEST_FILE_LIMIT = 2;
const KEY = "crate.guest.opened";

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, GUEST_FILE_LIMIT) : [];
  } catch {
    return [];
  }
}

/** The files a guest has opened so far, oldest first. */
export const guestFiles = (): string[] => read();

/** Files Crate made for the sample workspace; trying them doesn't use up a guest's two files. */
export const SAMPLE_KEY = "crate.sample.v1";
export function sampleFileIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAMPLE_KEY) ?? "null") as { files?: unknown } | null;
    return Array.isArray(v?.files) ? v.files.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Whether a guest may open this file; the first two files they open are theirs to keep opening. */
export function guestMayOpen(fileId: string): boolean {
  const opened = read();
  if (opened.includes(fileId) || sampleFileIds().includes(fileId)) return true;
  if (opened.length >= GUEST_FILE_LIMIT) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify([...opened, fileId]));
  } catch {
    /* storage blocked: allowed this time */
  }
  return true;
}

/** What each locked feature is called in the sign-up prompt. */
export const LOCKED = {
  files: "Open more than two files",
  live: "Live editing",
  share: "Share links",
  convert: "Convert files",
  pdf: "PDF tools",
  merge: "Merge PDFs",
  ask: "Ask your files",
  extract: "Extract to spreadsheet",
  team: "Team",
} as const;
export type LockedFeature = keyof typeof LOCKED;
