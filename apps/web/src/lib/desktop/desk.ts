import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { call, onDesktop, type NativeSelection } from "./native";

/**
 * Crate outside its own window, in the Mac app: the menu bar icon, search from anywhere, the drop shelf,
 * Snip and Finder's right-click menu (apps/desktop/src-tauri/src/desk.rs).
 *
 * They share one small window that shows /mini/. That page only looks at the library; whatever changes it
 * is an Ask, which the main window's page carries out (components/desktop/desk-asks.tsx).
 */

export interface DeskChoices {
  menuBar: boolean;
  search: boolean;
  /** The keys for search, as "Alt+Space" or "Super+Shift+KeyK". */
  keys: string;
  shelf: boolean;
  /** These came with 0.3: they're missing from what an older copy of the app answers. */
  copies?: boolean;
  copyKeys?: string;
  widgets?: boolean;
  widgetToday?: boolean;
  widgetNote?: boolean;
  widgetRecent?: boolean;
}

export interface DeskStatus extends DeskChoices {
  atLogin: boolean;
  keysProblem: string | null;
  /** macOS already lets Crate take pictures of the screen. */
  canSnip: boolean;
  copyKeysProblem?: string | null;
  /** macOS lets Crate see what's copied in other apps. */
  canCopy?: boolean;
}

export type Ask =
  | { kind: "add"; files: NativeSelection; from: "shelf" | "finder" | "snip" }
  | { kind: "join"; files: NativeSelection }
  | { kind: "pdf"; files: NativeSelection }
  | { kind: "open"; id: string }
  | { kind: "folder"; id: string }
  | { kind: "note"; text: string }
  | { kind: "new"; what: string }
  | { kind: "go"; place: string }
  | { kind: "planner" };

/** The small window never names files on the Mac; those only come from macOS itself. */
export type MiniAsk = Exclude<Ask, { kind: "add" | "join" | "pdf" }>;

export interface Said {
  ok: boolean;
  text: string;
}

export interface MiniView {
  mode: "panel" | "find" | "shelf" | "copies";
  /** Goes up each time the window is opened. */
  turn: number;
  /** Words to show on the shelf instead of its invitation. */
  said: Said | null;
}

/** Something copied lately. `text` is its start, or null for a picture. */
export interface Copied {
  id: number;
  at: number;
  text: string | null;
}
/** What the widgets on the desktop show. */
export interface Parts {
  today: boolean;
  note: boolean;
  recent: boolean;
}

/** The note on the desktop, as the main window last read it. The widgets only see this copy of it. */
const NOTE = "crate.widget-note";
export interface DeskNote {
  id: string;
  name: string;
  text: string;
}
export function deskNote(): DeskNote | null {
  try {
    const n = JSON.parse(localStorage.getItem(NOTE) ?? "null") as Partial<DeskNote> | null;
    return n && typeof n.id === "string" && typeof n.name === "string" && typeof n.text === "string" ? (n as DeskNote) : null;
  } catch {
    return null;
  }
}
export function setDeskNote(n: DeskNote | null): void {
  if (n) localStorage.setItem(NOTE, JSON.stringify({ ...n, text: n.text.slice(0, 1500) }));
  else localStorage.removeItem(NOTE);
}

export const desk = {
  status: () => call<DeskStatus>("desk_status"),
  set: ({ menuBar, search, keys, shelf, copies, copyKeys, widgets, widgetToday, widgetNote, widgetRecent, atLogin }: DeskStatus) =>
    call<DeskStatus>("desk_set", { choices: { menuBar, search, keys, shelf, copies, copyKeys, widgets, widgetToday, widgetNote, widgetRecent }, atLogin }),
  /** The widgets on the desktop read their contents again. */
  widgetsChanged: () => call<void>("widgets_changed"),
  /** Opens System Settings where macOS keeps the Finder menu, or the permission for Snip or for what's copied. */
  system: (page: "services" | "screen" | "paste") => call<void>("desk_system", { page }),
  takeAsks: () => call<Ask[]>("take_asks"),
  tell: (said: Said) => call<void>("mini_tell", { said }),
};

/** For the small window's own page. */
export const mini = {
  state: () => call<MiniView | null>("mini_state"),
  /** Puts the window on screen at this size. `dark` is null to follow the Mac. */
  show: (turn: number, width: number, height: number, dark: boolean | null) => call<void>("mini_show", { turn, width, height, dark }),
  hide: () => call<void>("mini_hide"),
  ask: (ask: MiniAsk) => call<void>("mini_ask", { ask }),
  /** Resolves false when the person pressed Escape. Fails with "permission" if macOS doesn't allow it yet. */
  snip: (name: string) => call<boolean>("mini_snip", { name }),
  copies: () => call<Copied[]>("copies_list"),
  /** PNG. */
  picture: (id: number) => call<ArrayBuffer>("copies_picture", { id }),
  /** Puts it on the clipboard and closes the window. */
  useCopy: (id: number) => call<void>("copies_use", { id }),
  clearCopies: () => call<void>("copies_clear"),
};

/** For the page on the desktop itself. */
export const widgets = {
  parts: () => call<Parts>("widgets_parts"),
  fit: (height: number, dark: boolean | null) => call<void>("widgets_fit", { height, dark }),
  onChange: (fn: () => void) => on({ "crate:widgets": fn }),
};

function on<T>(events: Record<string, ((payload: T) => void) | undefined>): () => void {
  const offs: Promise<UnlistenFn>[] = Object.entries(events).flatMap(([name, fn]) => (fn ? [listen<T>(name, (e) => fn(e.payload))] : []));
  return () => offs.forEach((p) => void p.then((off) => off()));
}

export const onAsk = (fn: () => void) => on({ "crate:ask": fn });

export function listenMini(fns: { view: (v: MiniView | null) => void; said: (s: Said) => void; over: (over: boolean) => void; adding: () => void }): () => void {
  const offs = [on<MiniView | null>({ "crate:mini": fns.view }), on<Said>({ "crate:mini-said": fns.said }), on<boolean>({ "crate:mini-over": fns.over }), on({ "crate:mini-adding": fns.adding })];
  return () => offs.forEach((off) => off());
}

/** Whether this copy of the Mac app has all this. It came after 0.1, and only with a new download. */
let has: Promise<boolean> | null = null;
export function hasDesk(): Promise<boolean> {
  return (has ??= onDesktop() ? invoke("desk_status").then(() => true, () => false) : Promise.resolve(false));
}
/** hasDesk() for rendering: null while it's being checked. */
export function useHasDesk(): boolean | null {
  const [known, setKnown] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    void hasDesk().then((v) => !gone && setKnown(v));
    return () => {
      gone = true;
    };
  }, []);
  return known;
}

// ---- Key combinations ------------------------------------------------------------------------

const NAMES: Record<string, string> = { Super: "⌘", Alt: "⌥", Control: "⌃", Shift: "⇧", Space: "Space", Enter: "↩", Tab: "⇥", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Period: ".", Comma: ",", Slash: "/", Backslash: "\\", Semicolon: ";", Quote: "'", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backquote: "`" };

/** "Alt+Space" → ["⌥", "Space"]. */
export const keyNames = (keys: string) => keys.split("+").map((k) => NAMES[k] ?? k.replace(/^(Key|Digit)/, ""));

type Pressed = Pick<KeyboardEvent, "code" | "metaKey" | "altKey" | "ctrlKey" | "shiftKey">;

/** The combination just pressed, or null while it's only ⌘, ⌥ and so on, or isn't one Crate can take from every app. */
export function keysPressed(e: Pressed): string | null {
  const plain = /^(Key[A-Z]|Digit\d)$/.test(e.code) || (e.code in NAMES && !["Super", "Alt", "Control", "Shift"].includes(e.code));
  const special = /^F([1-9]|1\d|20)$/.test(e.code);
  // Shift alone would take ordinary capital letters away from every app.
  if (!special && !(plain && (e.metaKey || e.altKey || e.ctrlKey))) return null;
  return [e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super", e.code].filter(Boolean).join("+");
}
