import { useEffect, useState, useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { FileRecord } from "@crate/file-core";

/**
 * The Mac app's native services. The page never names a path on disk: files come from an Open
 * dialog or a Finder drop as one-time tokens, and saves go through a Save dialog.
 */

/** True inside the Crate Mac app (Tauri), false in a browser. */
export function onDesktop(): boolean {
  return typeof window !== "undefined" && isTauri();
}

/** Errors from Crate's commands arrive as `{ kind, message }`; this turns them into Errors. */
export function commandError(e: unknown): Error {
  if (e instanceof Error) return e;
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string") return new Error(e.message);
  return new Error(typeof e === "string" ? e : "The Mac app couldn't do that.");
}

export async function call<T>(cmd: string, args?: Parameters<typeof invoke>[1], options?: Parameters<typeof invoke>[2]): Promise<T> {
  try {
    return await invoke<T>(cmd, args, options);
  } catch (e) {
    throw commandError(e);
  }
}

export async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

interface Granted {
  token: string;
  name: string;
  size: number;
  modifiedMs: number;
}

export interface NativeSelection {
  files: Granted[];
  /** Folders, links and unreadable items that were left out. */
  skipped: string[];
}

/** Reads granted files into File objects, the same shape a browser's file picker gives. */
export async function readSelection(sel: NativeSelection): Promise<File[]> {
  const out: File[] = [];
  for (const f of sel.files) {
    const buf = await call<ArrayBuffer>("read_granted", { token: f.token });
    out.push(new File([buf], f.name, { lastModified: f.modifiedMs || Date.now() }));
  }
  return out;
}

export function pickFiles(): Promise<NativeSelection> {
  return call<NativeSelection>("pick_files");
}

/** Saves through the Save dialog. Resolves false if the person cancelled. */
export async function saveFile(name: string, blob: Blob): Promise<boolean> {
  const token = await call<string | null>("save_dialog", { name });
  if (!token) return false;
  await call("write_granted", await bytesOf(blob), { headers: { "x-crate-token": token } });
  return true;
}

export interface DesktopEvents {
  /** A menu item was chosen; the id is a shortcut id. */
  menu?: (id: string) => void;
  /** Files are being dragged over the window (true) or left it (false). */
  drag?: (over: boolean) => void;
  drop?: (sel: NativeSelection) => void;
  /** Files were opened from Finder; collect them with takeOpened(). */
  opened?: () => void;
  /** The browser came back from signing in; collect it with takeSignIn(). */
  signIn?: () => void;
  /** The browser came back from connecting Google Drive; collect it with takeDrive(). */
  drive?: () => void;
}

/** Subscribes to the Mac app's menu, drag and drop events. Returns an unsubscribe function. */
export function listenDesktop(events: DesktopEvents): () => void {
  if (!onDesktop()) return () => {};
  const offs: Promise<UnlistenFn>[] = [];
  if (events.menu) offs.push(listen<string>("crate:menu", (e) => events.menu!(e.payload)));
  if (events.drag) offs.push(listen<boolean>("crate:drag", (e) => events.drag!(e.payload)));
  if (events.drop) offs.push(listen<NativeSelection>("crate:drop", (e) => events.drop!(e.payload)));
  if (events.opened) offs.push(listen("crate:opened", () => events.opened!()));
  if (events.signIn) offs.push(listen("crate:sign-in", () => events.signIn!()));
  if (events.drive) offs.push(listen("crate:drive", () => events.drive!()));
  return () => offs.forEach((p) => void p.then((off) => off()));
}

export interface OpenedFile {
  file: File;
  token: string;
  /** The library file already made from this original, when the original hasn't changed since. */
  knownId: string | null;
}

/** Files double-clicked in Finder (or opened with Crate) since the last call. */
export async function takeOpened(): Promise<{ files: OpenedFile[]; problems: string[] }> {
  const sel = await call<NativeSelection & { known: Record<string, string> }>("take_opened");
  const problems = sel.skipped.map((name) => `Couldn't open “${name}”.`);
  const files: OpenedFile[] = [];
  for (const g of sel.files) {
    try {
      const [file] = await readSelection({ files: [g], skipped: [] });
      files.push({ file: file!, token: g.token, knownId: sel.known[g.token] ?? null });
    } catch (e) {
      problems.push(commandError(e).message);
    }
  }
  return { files, problems };
}

/** Names one state of a library file's contents, to tell whether the original has them yet. */
export const originVersion = (f: Pick<FileRecord, "sha256" | "modifiedAt">) => f.sha256 ?? `t${f.modifiedAt}`;

export interface Origin {
  name: string;
  /** The original's place, for showing: "~/Downloads/budget.xlsx". */
  shown: string;
  state: "same" | "changed" | "missing";
  version: string;
}

/** Remembers which original a library file was opened from. */
export async function linkOrigin(file: Pick<FileRecord, "id" | "sha256" | "modifiedAt">, token: string): Promise<void> {
  await call("origin_link", { id: file.id, token, version: originVersion(file) });
  window.dispatchEvent(new Event("crate:origin"));
}

export function originOf(id: string): Promise<Origin | null> {
  return call("origin_status", { id });
}

/** Replaces the original on disk. Without `force`, refuses when another app has changed it. */
export async function saveToOrigin(file: FileRecord, blob: Blob, force: boolean): Promise<void> {
  await call("origin_write", await bytesOf(blob), { headers: { "x-crate-id": file.id, "x-crate-version": originVersion(file), "x-crate-force": force ? "1" : "0" } });
}

export function revealOrigin(id: string): Promise<void> {
  return call("origin_reveal", { id });
}

export interface DefaultKind {
  id: string;
  extensions: string[];
  crateOpens: boolean;
  /** Another app that opens some of these now. */
  current: string | null;
}

export function defaultApps(): Promise<DefaultKind[]> {
  return call("defaults_status");
}

/** Makes Crate the app that opens these kinds, or gives them back to the app used before. */
export function setDefaultApps(kinds: string[], on: boolean): Promise<DefaultKind[]> {
  return call("defaults_set", { kinds, on });
}

/** How the last sign-in in the browser came back, once. `code` is null when it was cancelled. */
export function takeSignIn(): Promise<{ code: string | null } | null> {
  return call("take_sign_in");
}

/** Google Drive's sealed answer from the browser, once (see sync/handover.ts). */
export function takeDrive(): Promise<string | null> {
  return call("take_drive");
}

/**
 * Whether this copy of the Mac app has the parts for Drive sync and automatic backups, which came after
 * 0.1. The pages inside the app update by themselves; those parts only come with a new download.
 */
let newer: Promise<boolean> | null = null;
export function newerApp(): Promise<boolean> {
  return (newer ??= onDesktop() ? invoke("backup_folder").then(() => true, () => false) : Promise.resolve(false));
}
/** newerApp() for rendering: null while it's being checked. */
export function useNewerApp(): boolean | null {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    void newerApp().then((v) => !gone && setHas(v));
    return () => {
      gone = true;
    };
  }, []);
  return has;
}

export interface BackupFolder {
  name: string;
  /** Its place, for showing: "~/Documents/Crate backups". */
  shown: string;
}

/** Where the Mac app puts automatic backups, chosen once in a dialog. */
export const macBackups = {
  folder: () => call<BackupFolder | null>("backup_folder"),
  pick: () => call<BackupFolder | null>("backup_pick"),
  write: async (name: string, blob: Blob) => call<void>("backup_write", await bytesOf(blob), { headers: { "x-crate-name": name } }),
  remove: (name: string) => call<void>("backup_remove", { name }),
  reveal: () => call<void>("backup_reveal"),
};

/** Where the Mac app keeps the library, and how much it uses. */
export function libraryUsage(): Promise<{ bytes: number; path: string }> {
  return call("lib_usage");
}

export function revealLibrary(): Promise<void> {
  return call("reveal_library");
}

const noSubscribe = () => () => {};

/** onDesktop() for rendering: false during the static build, so hydration matches, then the truth. */
export function useOnDesktop(): boolean {
  return useSyncExternalStore(noSubscribe, onDesktop, () => false);
}

/** How the UI names where files are kept: "this browser" on the web, "this Mac" in the app. */
export function placeWords(desktop: boolean) {
  return desktop ? { place: "this Mac", storage: "the library on this Mac" } : { place: "this browser", storage: "this browser's storage" };
}
