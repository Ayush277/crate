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
  { id: "about", label: "About & licences" },
] as const;

export type SettingsSectionId = (typeof settingsSections)[number]["id"];

/** Normalises a path to the trailing-slash form used by the static export. */
export function normalizePath(path: string): string {
  const p = path.split(/[?#]/)[0] ?? "/";
  return p.endsWith("/") ? p : `${p}/`;
}

/** Human title for any app path, used by tabs and the breadcrumb. */
export function titleForPath(path: string): string {
  const p = normalizePath(path);
  if (p.startsWith("/app/settings/")) {
    const section = p.split("/")[3];
    const s = settingsSections.find((x) => x.id === section);
    return s ? `Settings · ${s.label}` : "Settings";
  }
  return places.find((x) => x.href === p)?.label ?? "Crate";
}

export function placeForPath(path: string): PlaceId | null {
  const p = normalizePath(path);
  if (p.startsWith("/app/settings/")) return "settings";
  return places.find((x) => x.href === p)?.id ?? null;
}
