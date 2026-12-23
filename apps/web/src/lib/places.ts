import type { ShortcutId } from "./shortcuts.ts";

export type PlaceId = "home" | "recent" | "starred" | "library" | "planner" | "graph" | "templates" | "tools" | "ask" | "team" | "archive" | "trash" | "settings";

export interface Place {
  id: PlaceId;
  label: string;
  href: string;
  shortcut: ShortcutId;
}

export const places: readonly Place[] = [
  { id: "home", label: "Home", href: "/app/", shortcut: "goHome" },
  { id: "recent", label: "Recent", href: "/app/recent/", shortcut: "goRecent" },
  { id: "starred", label: "Starred", href: "/app/starred/", shortcut: "goStarred" },
  { id: "library", label: "Library", href: "/app/library/", shortcut: "goLibrary" },
  { id: "ask", label: "Ask", href: "/app/ask/", shortcut: "goAsk" },
  { id: "team", label: "Team", href: "/app/team/", shortcut: "goTeam" },
  { id: "planner", label: "Planner", href: "/app/planner/", shortcut: "goPlanner" },
  { id: "graph", label: "Graph", href: "/app/graph/", shortcut: "goGraph" },
  { id: "templates", label: "Templates", href: "/app/templates/", shortcut: "goTemplates" },
  { id: "tools", label: "Tools", href: "/app/tools/", shortcut: "goTools" },
  { id: "archive", label: "Archived", href: "/app/archive/", shortcut: "goArchive" },
  { id: "trash", label: "Trash", href: "/app/trash/", shortcut: "goTrash" },
  { id: "settings", label: "Settings", href: "/app/settings/", shortcut: "goSettings" },
];

/** The sidebar, in groups. Archived files are a view of the Library, at the top of it. */
export const NAV_GROUPS: readonly { id: string; label: string; places: readonly PlaceId[]; /** Still being tried out. */ beta?: true }[] = [
  { id: "files", label: "Files", places: ["library", "recent", "starred"] },
  { id: "create", label: "Create", places: ["templates", "tools", "ask"] },
  { id: "plan", label: "Plan", places: ["planner", "graph", "team"], beta: true },
];
export const LIBRARY_VIEWS: readonly { id: PlaceId; label: string }[] = [
  { id: "library", label: "All files" },
  { id: "recent", label: "Recent" },
  { id: "starred", label: "Starred" },
  { id: "archive", label: "Archived" },
];

export const settingsSections = [
  { id: "appearance", label: "Appearance" },
  { id: "ai", label: "Search & AI" },
  { id: "storage", label: "Storage" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "mac", label: "Menu bar" },
  { id: "formats", label: "Formats" },
  { id: "connections", label: "Connections" },
  { id: "account", label: "Account & sync" },
  { id: "about", label: "About & licences" },
] as const;

export type SettingsSectionId = (typeof settingsSections)[number]["id"];

/** Normalises a path to the trailing-slash form used by the static export. */
export function normalizePath(path: string): string {
  const p = path.split(/[?#]/)[0] ?? "/";
  return p.endsWith("/") ? p : `${p}/`;
}

/**
 * Normalises an in-app href: trailing-slash path plus its query string (files and folders are
 * addressed by query because the static export has no dynamic routes). Hash fragments are dropped.
 */
export function normalizeHref(href: string): string {
  const [pathAndQuery = "/"] = href.split("#");
  const q = pathAndQuery.indexOf("?");
  const path = normalizePath(q < 0 ? pathAndQuery : pathAndQuery.slice(0, q));
  const query = q < 0 ? "" : pathAndQuery.slice(q + 1);
  return query ? `${path}?${query}` : path;
}

export const fileHref = (id: string) => `/app/file/?id=${encodeURIComponent(id)}`;
export const folderHref = (id: string | null) => (id ? `/app/library/?folder=${encodeURIComponent(id)}` : "/app/library/");

/** Reads one query parameter from an href. */
export function hrefParam(href: string, key: string): string | null {
  const q = href.split("#")[0]!.split("?")[1];
  return q ? new URLSearchParams(q).get(key) : null;
}

/** Human title for any app path, used by tabs and the breadcrumb. File and folder names are resolved by the caller. */
export function titleForPath(path: string): string {
  const p = normalizePath(path);
  if (p === "/app/file/") return "File";
  if (p === "/app/connected/") return "Connected folders";
  if (p === "/app/shared/") return "Shared file";
  if (p === "/app/live/") return "Join a live file";
  if (p === "/app/account/") return "Account";
  if (p.startsWith("/app/settings/")) {
    const section = p.split("/")[3];
    const s = settingsSections.find((x) => x.id === section);
    return s ? `Settings · ${s.label}` : "Settings";
  }
  return places.find((x) => x.href === p)?.label ?? "Crate";
}

export function placeForPath(path: string): PlaceId | null {
  const p = normalizePath(path);
  if (p === "/app/file/") return null;
  if (p.startsWith("/app/settings/")) return "settings";
  return places.find((x) => x.href === p)?.id ?? null;
}

/** A file just made with New: it opens straight in Edit, since there is nothing to view yet. */
let fresh: string | null = null;
export const markFresh = (id: string) => {
  fresh = id;
};
export function takeFresh(id: string): boolean {
  if (fresh !== id) return false;
  fresh = null;
  return true;
}

/** A page to show when a file opens from a search hit or an answer's source (PDF pages). */
const pages = new Map<string, number>();
export const markPage = (id: string, page: number) => {
  pages.set(id, page);
};
export function takePage(id: string): number | null {
  const p = pages.get(id) ?? null;
  pages.delete(id);
  if (p !== null) jumped = id;
  return p;
}
/** True once after a file opened at a page it was asked for, so the last reading place doesn't move it away. */
let jumped: string | null = null;
export function takeJumped(id: string): boolean {
  if (jumped !== id) return pages.has(id);
  jumped = null;
  return true;
}
