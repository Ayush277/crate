import type { FileRecord } from "@crate/file-core";

/**
 * Guest mode (decision 0073): on a copy of Crate with accounts, people who haven't signed up can add
 * three files and have three tabs open, to read. Everything else (more of either, editing, new files and
 * folders, Tools, Templates, the Planner, the Graph, connected folders, live editing, sharing, converting,
 * PDF tools, Ask, Extract, Team) asks them to sign up, which is free. Every tab counts, Home and the sample
 * files included. Money, Saved and Boards need an account too. Whatever is locked, the files stay on the person's own device, and downloading, deleting
 * and backing them up never needs an account.
 */

export const GUEST_TABS = 3;
export const GUEST_UPLOADS = 3;

/** Files Crate made for the sample workspace. */
export const SAMPLE_KEY = "crate.sample.v1";
export function sampleFileIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAMPLE_KEY) ?? "null") as { files?: unknown } | null;
    return Array.isArray(v?.files) ? v.files.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** What each locked feature is called in the sign-up prompt: "A free account unlocks …". */
export const LOCKED = {
  tabs: "More tabs",
  uploads: "More files",
  edit: "Editing",
  create: "New files",
  folders: "New folders",
  beside: "Files side by side",
  restore: "Restoring a backup",
  tools: "Tools",
  templates: "Templates",
  planner: "Plan",
  money: "Money",
  saved: "Saved",
  boards: "Boards",
  graph: "Graph",
  connected: "Connected folders",
  lock: "Password locks",
  live: "Live editing",
  share: "Share links",
  convert: "Converting files",
  pdf: "PDF tools",
  merge: "Merging PDFs",
  ask: "Ask",
  extract: "Extracting to a spreadsheet",
  team: "Team",
} as const;
export type LockedFeature = keyof typeof LOCKED;

/** Places in the sidebar a guest can't use yet, by the feature that locks them. */
export const LOCKED_PLACES: Readonly<Partial<Record<string, LockedFeature>>> = {
  templates: "templates",
  tools: "tools",
  ask: "ask",
  planner: "planner",
  graph: "graph",
  team: "team",
  money: "money",
  saved: "saved",
  boards: "boards",
};

/** The name as it reads inside a sentence: places keep their capital, the rest is lower case. */
export const lockedPhrase = (feature: LockedFeature) =>
  Object.values(LOCKED_PLACES).includes(feature) || feature === "pdf" ? LOCKED[feature] : LOCKED[feature][0]!.toLowerCase() + LOCKED[feature].slice(1);

/** How many more files a guest may add. What Crate made itself, like the samples, isn't an upload; one in the Trash gives its place back. */
export const uploadsLeft = (files: readonly Pick<FileRecord, "origin" | "trashedAt">[]) =>
  Math.max(0, GUEST_UPLOADS - files.filter((f) => f.origin !== "crate" && f.trashedAt === null).length);

// ---- For the library, which sits outside the account in the page ------------------------------

let ask: ((feature: LockedFeature) => void) | null = null;
let letting = 0;

/** The account says who's here: how to ask a guest to sign up, or null when nobody needs to. */
export const setGuestGate = (fn: ((feature: LockedFeature) => void) | null) => {
  ask = fn;
};
export const guestNow = () => ask !== null && letting === 0;
/** True, after asking them to sign up, when it's a guest who may not do this. */
export function stopGuest(feature: LockedFeature): boolean {
  if (!guestNow()) return false;
  ask?.(feature);
  return true;
}
/** For what Crate makes on a guest's behalf: the sample files, and the copy of a live file they were invited to. */
export async function letGuest<T>(work: () => Promise<T>): Promise<T> {
  letting++;
  try {
    return await work();
  } finally {
    letting--;
  }
}
