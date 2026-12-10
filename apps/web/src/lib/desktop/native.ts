import { useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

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
}

/** Subscribes to the Mac app's menu, drag and drop events. Returns an unsubscribe function. */
export function listenDesktop(events: DesktopEvents): () => void {
  if (!onDesktop()) return () => {};
  const offs: Promise<UnlistenFn>[] = [];
  if (events.menu) offs.push(listen<string>("crate:menu", (e) => events.menu!(e.payload)));
  if (events.drag) offs.push(listen<boolean>("crate:drag", (e) => events.drag!(e.payload)));
  if (events.drop) offs.push(listen<NativeSelection>("crate:drop", (e) => events.drop!(e.payload)));
  return () => offs.forEach((p) => void p.then((off) => off()));
}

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
