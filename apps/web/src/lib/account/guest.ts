/**
 * Guest mode (decision 0073): on a copy of Crate with accounts, people who haven't signed up can
 * open three files. Everything else (more files, new files, Tools, Templates, the Planner, the Graph,
 * connected folders, live editing, sharing, converting, PDF tools, Ask, Extract, Team) asks them to
 * sign up, which is free. The three files are remembered in this browser. Whatever is locked, the
 * files stay on the person's own device, and downloading, deleting and backing them up never needs an account.
 */

export const GUEST_FILE_LIMIT = 3;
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

/** Files Crate made for the sample workspace; trying them doesn't use up a guest's three files. */
export const SAMPLE_KEY = "crate.sample.v1";
export function sampleFileIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAMPLE_KEY) ?? "null") as { files?: unknown } | null;
    return Array.isArray(v?.files) ? v.files.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Whether a guest may open this file; the first three files they open are theirs to keep opening. */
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

/** What each locked feature is called in the sign-up prompt: "A free account unlocks …". */
export const LOCKED = {
  files: "More files",
  create: "New files",
  tools: "Tools",
  templates: "Templates",
  planner: "Planner",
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

/** The name as it reads inside a sentence: places keep their capital, the rest is lower case. */
export const lockedPhrase = (feature: LockedFeature) => (Object.values(LOCKED_PLACES).includes(feature) || feature === "pdf" ? LOCKED[feature] : LOCKED[feature][0]!.toLowerCase() + LOCKED[feature].slice(1));

/** Places in the sidebar a guest can't use yet, by the feature that locks them. */
export const LOCKED_PLACES: Readonly<Partial<Record<string, LockedFeature>>> = {
  templates: "templates",
  tools: "tools",
  ask: "ask",
  planner: "planner",
  graph: "graph",
  team: "team",
};
