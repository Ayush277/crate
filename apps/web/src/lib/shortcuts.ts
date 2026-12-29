/**
 * Shortcut registry: the one source for key handling, the palette, the shortcuts dialog,
 * Settings → Shortcuts and the marketing /shortcuts page.
 *
 * Web builds cannot use ⌘T / ⌘W / ⌘, (the browser owns them), so tab shortcuts use ⌥.
 * The Tauri build (Phase 6) will add native-menu equivalents.
 */

export type ShortcutId =
  | "palette"
  | "toggleSidebar"
  | "shortcuts"
  | "newTab"
  | "closeTab"
  | "reopenTab"
  | "nextTab"
  | "prevTab"
  | "goHome"
  | "goRecent"
  | "goStarred"
  | "goLibrary"
  | "goTrash"
  | "goArchive"
  | "goTemplates"
  | "goTools"
  | "goPlanner"
  | "goGraph"
  | "goAsk"
  | "goTeam"
  | "goMoney"
  | "goSaved"
  | "goBoards"
  | "goSettings"
  | "addFiles"
  | "newFolder"
  | "newDocument"
  | "toggleInspector"
  | "readMode"
  | "askAi"
  | "quickLook";

/** A single chord: modifiers plus a KeyboardEvent.code. */
export interface Chord {
  mod?: boolean; // ⌘ on macOS, Ctrl elsewhere
  alt?: boolean;
  shift?: boolean;
  code: string;
}

export interface Shortcut {
  id: ShortcutId;
  label: string;
  group: "General" | "Files" | "Tabs" | "Go to";
  /** One chord, or a two-key sequence such as G then L. */
  chords: readonly [Chord] | readonly [Chord, Chord];
  /** Fires even while typing in a text field. */
  global?: boolean;
  /** Belongs to a list of files, which handles it itself; here so people can find it. */
  inLists?: boolean;
}

const g: Chord = { code: "KeyG" };

export const shortcuts: readonly Shortcut[] = [
  { id: "palette", label: "Open command palette", group: "General", chords: [{ mod: true, code: "KeyK" }], global: true },
  { id: "toggleSidebar", label: "Toggle sidebar", group: "General", chords: [{ mod: true, code: "Backslash" }], global: true },
  { id: "shortcuts", label: "Show keyboard shortcuts", group: "General", chords: [{ shift: true, code: "Slash" }] },
  { id: "addFiles", label: "Add files", group: "Files", chords: [{ alt: true, code: "KeyO" }] },
  { id: "newFolder", label: "New folder", group: "Files", chords: [{ alt: true, shift: true, code: "KeyN" }] },
  { id: "newDocument", label: "New document", group: "Files", chords: [{ alt: true, code: "KeyN" }] },
  { id: "toggleInspector", label: "Show or hide details", group: "Files", chords: [{ alt: true, code: "KeyI" }] },
  { id: "readMode", label: "Read in full screen", group: "Files", chords: [{ alt: true, code: "KeyR" }] },
  { id: "askAi", label: "Ask AI about the open file", group: "Files", chords: [{ alt: true, code: "KeyA" }] },
  { id: "quickLook", label: "Quick look at the chosen file", group: "Files", chords: [{ code: "Space" }], inLists: true },
  { id: "newTab", label: "New tab", group: "Tabs", chords: [{ alt: true, code: "KeyT" }] },
  { id: "closeTab", label: "Close tab", group: "Tabs", chords: [{ alt: true, code: "KeyW" }] },
  { id: "reopenTab", label: "Reopen closed tab", group: "Tabs", chords: [{ alt: true, shift: true, code: "KeyT" }] },
  { id: "nextTab", label: "Next tab", group: "Tabs", chords: [{ alt: true, code: "BracketRight" }] },
  { id: "prevTab", label: "Previous tab", group: "Tabs", chords: [{ alt: true, code: "BracketLeft" }] },
  { id: "goHome", label: "Go to Home", group: "Go to", chords: [g, { code: "KeyH" }] },
  { id: "goRecent", label: "Go to Recent", group: "Go to", chords: [g, { code: "KeyR" }] },
  { id: "goStarred", label: "Go to Starred", group: "Go to", chords: [g, { code: "KeyS" }] },
  { id: "goLibrary", label: "Go to Files", group: "Go to", chords: [g, { code: "KeyL" }] },
  { id: "goPlanner", label: "Go to Plan", group: "Go to", chords: [g, { code: "KeyD" }] },
  { id: "goMoney", label: "Go to Money", group: "Go to", chords: [g, { code: "KeyE" }] },
  { id: "goSaved", label: "Go to Saved", group: "Go to", chords: [g, { code: "KeyW" }] },
  { id: "goBoards", label: "Go to Boards", group: "Go to", chords: [g, { code: "KeyB" }] },
  { id: "goGraph", label: "Go to Graph", group: "Go to", chords: [g, { code: "KeyN" }] },
  { id: "goTemplates", label: "Go to Templates", group: "Go to", chords: [g, { code: "KeyP" }] },
  { id: "goTools", label: "Go to Tools", group: "Go to", chords: [g, { code: "KeyO" }] },
  { id: "goArchive", label: "Go to Archived", group: "Go to", chords: [g, { code: "KeyV" }] },
  { id: "goTrash", label: "Go to Trash", group: "Go to", chords: [g, { code: "KeyT" }] },
  { id: "goAsk", label: "Ask your files", group: "Go to", chords: [g, { code: "KeyA" }] },
  { id: "goTeam", label: "Go to Team", group: "Go to", chords: [g, { code: "KeyM" }] },
  { id: "goSettings", label: "Open Settings", group: "Go to", chords: [g, { code: "Comma" }] },
];

export function getShortcut(id: ShortcutId): Shortcut {
  const s = shortcuts.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown shortcut ${id}`);
  return s;
}

const codeLabels: Record<string, string> = {
  Backslash: "\\",
  Slash: "/",
  BracketRight: "]",
  BracketLeft: "[",
  Comma: ",",
  Period: ".",
  Enter: "↵",
  Escape: "Esc",
  Space: "Space",
};

function codeLabel(code: string, shift: boolean | undefined): string {
  if (code === "Slash" && shift) return "?";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return codeLabels[code] ?? code;
}

/** Display keys for one chord, e.g. ["⌘", "K"] on macOS or ["Ctrl", "K"] elsewhere. */
export function chordKeys(c: Chord, mac: boolean): string[] {
  const keys: string[] = [];
  if (c.mod) keys.push(mac ? "⌘" : "Ctrl");
  if (c.alt) keys.push(mac ? "⌥" : "Alt");
  // Shift is implied by "?" so it is not shown twice.
  if (c.shift && !(c.code === "Slash")) keys.push(mac ? "⇧" : "Shift");
  keys.push(codeLabel(c.code, c.shift));
  return keys;
}

/** Display keys for a shortcut; sequences are joined with "then". */
export function shortcutKeys(s: Shortcut, mac: boolean): string[] {
  const [first, second] = s.chords;
  const a = chordKeys(first, mac);
  return second ? [...a, "then", ...chordKeys(second, mac)] : a;
}

export interface KeyLike {
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export function chordMatches(c: Chord, e: KeyLike, mac: boolean): boolean {
  const mod = mac ? e.metaKey : e.ctrlKey;
  const otherMod = mac ? e.ctrlKey : e.metaKey;
  return e.code === c.code && mod === !!c.mod && e.altKey === !!c.alt && e.shiftKey === !!c.shift && !otherMod;
}

/**
 * Stateful matcher for single chords and two-key sequences.
 * `feed` returns the matched shortcut id, or null. A pending sequence expires after `timeoutMs`.
 */
export function createMatcher(list: readonly Shortcut[], mac: boolean, timeoutMs = 1200) {
  let pending: { shortcut: Shortcut[]; at: number } | null = null;

  return {
    feed(e: KeyLike, now: number, typing: boolean): ShortcutId | null {
      if (pending && now - pending.at <= timeoutMs) {
        const hit = pending.shortcut.find((s) => s.chords[1] && chordMatches(s.chords[1], e, mac));
        pending = null;
        if (hit) return hit.id;
      }
      pending = null;
      for (const s of list) {
        if ((typing && !s.global) || s.inLists) continue;
        if (!chordMatches(s.chords[0], e, mac)) continue;
        if (s.chords.length === 1) return s.id;
      }
      if (!typing) {
        const starts = list.filter((s) => s.chords.length === 2 && chordMatches(s.chords[0], e, mac));
        if (starts.length) pending = { shortcut: starts, at: now };
      }
      return null;
    },
    get pending() {
      return pending !== null;
    },
  };
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return true;
  const p = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform;
  return /mac|iphone|ipad/i.test(p);
}
