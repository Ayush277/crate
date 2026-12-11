import { z } from "zod";

export const PREFS_KEY = "crate.prefs.v1";

export const prefsSchema = z.object({
  theme: z.enum(["system", "light", "dark"]).catch("system"),
  density: z.enum(["compact", "default", "comfortable"]).catch("default"),
  sidebarCollapsed: z.boolean().catch(false),
  libraryView: z.enum(["list", "compact", "grid", "gallery"]).catch("list"),
  sortKey: z.enum(["name", "modified", "size", "kind"]).catch("name"),
  sortDir: z.enum(["asc", "desc"]).catch("asc"),
  inspector: z.boolean().catch(false),
  assistant: z.boolean().catch(false),
  /** The file page's top section (location, name and actions); hidden gives the file more room. */
  fileHeader: z.boolean().catch(true),
  /** Grey notes above files (what saving keeps, how formulas work). Warnings always show. */
  fileTips: z.boolean().catch(true),
  assistantWidth: z.number().int().min(300).max(900).catch(400),
  /** Files and folders pinned to the sidebar, by id, in order. */
  pinned: z.array(z.string().min(1).max(64)).max(20).catch([]),
  /** Folder id → colour id (see lib/pins.ts). */
  folderColours: z.record(z.string(), z.string().max(16)).catch({}),
});

export type Prefs = z.infer<typeof prefsSchema>;
export type ThemePref = Prefs["theme"];
export type DensityPref = Prefs["density"];

export const defaultPrefs: Prefs = {
  theme: "system",
  density: "default",
  sidebarCollapsed: false,
  libraryView: "list",
  sortKey: "name",
  sortDir: "asc",
  inspector: false,
  assistant: false,
  fileHeader: true,
  fileTips: true,
  assistantWidth: 400,
  pinned: [],
  folderColours: {},
};

/** Parses stored JSON. Unknown or corrupt values fall back field by field, never throw. */
export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return defaultPrefs;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return defaultPrefs;
    return prefsSchema.parse({ ...defaultPrefs, ...parsed });
  } catch {
    return defaultPrefs;
  }
}

export function loadPrefs(): Prefs {
  try {
    return parsePrefs(window.localStorage.getItem(PREFS_KEY));
  } catch {
    return defaultPrefs;
  }
}

/** Returns false when storage is unavailable (private mode, blocked site data). */
export function savePrefs(p: Prefs): boolean {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

/**
 * Inline script run before first paint so the page never flashes the wrong theme.
 * Kept dependency-free; mirrors parsePrefs + resolveTheme.
 */
export const themeBootScript = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  PREFS_KEY,
)})||"{}");var t=p.theme==="light"||p.theme==="dark"?p.theme:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var d=p.density==="compact"||p.density==="comfortable"?p.density:"default";document.documentElement.dataset.theme=t;document.documentElement.dataset.density=d;}catch(e){}})();`;
