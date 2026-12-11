import type { ShortcutId } from "./shortcuts.ts";

export type PlaceId = "home" | "recent" | "starred" | "library" | "trash" | "settings";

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
  { id: "trash", label: "Trash", href: "/app/trash/", shortcut: "goTrash" },
  { id: "settings", label: "Settings", href: "/app/settings/", shortcut: "goSettings" },
];

export const settingsSections = [
  { id: "appearance", label: "Appearance" },
  { id: "storage", label: "Storage" },
  { id: "shortcuts", label: "Shortcuts" },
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
