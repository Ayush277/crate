import { openDB, type IDBPDatabase } from "idb";
import { macBackups, newerApp, onDesktop } from "@/lib/desktop/native";
import { downloadBlob } from "@/lib/download";

/**
 * Backups that make themselves. The person says how often and picks a folder once; Crate then adds a
 * full backup there when something has changed, and clears out its own old ones. Where a browser can't
 * write to a folder (Safari, Firefox, phones) the backup is an ordinary download instead.
 */

export type Every = "off" | "day" | "week";
/** How many automatic backups stay in the folder. */
export const KEEP_BACKUPS = 5;
const DAY = 24 * 60 * 60 * 1000;
export const PERIOD: Record<Exclude<Every, "off">, number> = { day: DAY, week: 7 * DAY };

export interface AutoBackup {
  every: Every;
  /** The folder, for showing. Null: downloads. */
  place: string | null;
  /** When it last made one, and when it last looked and found nothing new. */
  at: number | null;
  looked: number | null;
  /** The library as the last one found it. */
  mark: string | null;
  /** Automatic backups in the folder, oldest first. */
  names: string[];
  problem: string | null;
  /** When the person was last told about a problem: at most once a day. */
  said: number | null;
}

const KEY = "crate.backup.auto.v1";
const none: AutoBackup = { every: "off", place: null, at: null, looked: null, mark: null, names: [], problem: null, said: null };
export const NO_AUTO = none;
export const AUTO_KEY = KEY;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : null);
export function readAuto(): AutoBackup {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AutoBackup> | null;
    if (!v) return none;
    return {
      every: v.every === "day" || v.every === "week" ? v.every : "off",
      place: str(v.place),
      at: num(v.at),
      looked: num(v.looked),
      mark: str(v.mark),
      names: Array.isArray(v.names) ? v.names.filter((n): n is string => typeof n === "string") : [],
      problem: str(v.problem),
      said: num(v.said),
    };
  } catch {
    return none;
  }
}
export function writeAuto(a: AutoBackup) {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    /* storage blocked: it works until the page closes */
  }
}

/** Whether it's time to look at the library again. */
export function isDue(a: AutoBackup, now: number): boolean {
  if (a.every === "off") return false;
  const last = Math.max(a.at ?? 0, a.looked ?? 0);
  // A clock that was put back shouldn't stop backups until it catches up.
  return last > now || now - last >= PERIOD[a.every];
}

const two = (n: number) => String(n).padStart(2, "0");
/** The Mac app only accepts exactly this form (apps/desktop/src-tauri/src/backups.rs). */
export function autoBackupName(at: number): string {
  const d = new Date(at);
  return `Crate automatic backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.zip`;
}

/* ---------- where they go ---------- */

/** The folder needs a click before Crate may write to it again (browsers forget when they close). */
export class NeedsClick extends Error {}

type Permission = "granted" | "prompt" | "denied";
interface WritableDir {
  name: string;
  getFileHandle(name: string, o: { create: true }): Promise<{ createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }>;
  removeEntry(name: string): Promise<void>;
  queryPermission(o: { mode: "readwrite" }): Promise<Permission>;
  requestPermission(o: { mode: "readwrite" }): Promise<Permission>;
}
type Picker = (o: { id: string; mode: "readwrite"; startIn: "documents" }) => Promise<WritableDir>;

let db: Promise<IDBPDatabase> | null = null;
const database = () => (db ??= openDB("crate-backup", 1, { upgrade: (d) => void d.createObjectStore("folder") }));
const chosen = async () => ((await (await database()).get("folder", "main")) as WritableDir | undefined) ?? null;

export type PlaceKind = "mac" | "folder" | "downloads" | "none";
/** "none": a Mac app from before it could write backups by itself. */
export async function placeKind(): Promise<PlaceKind> {
  if (onDesktop()) return (await newerApp()) ? "mac" : "none";
  return "showDirectoryPicker" in window ? "folder" : "downloads";
}

/** Asks for the folder; call it from a click. Null if the person cancelled. */
export async function choosePlace(kind: PlaceKind): Promise<string | null> {
  if (kind === "mac") return (await macBackups.pick())?.shown ?? null;
  try {
    const dir = await (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ id: "crate-backup", mode: "readwrite", startIn: "documents" });
    await (await database()).put("folder", dir, "main");
    return dir.name;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return null;
    throw e;
  }
}

/** Asks the browser to let Crate write to the folder again; call it from a click. */
export async function allowPlace(): Promise<boolean> {
  const dir = await chosen();
  return !!dir && (await dir.requestPermission({ mode: "readwrite" })) === "granted";
}

/** Throws before any work is done when the folder can't be written to. */
export async function checkPlace(kind: PlaceKind): Promise<void> {
  if (kind === "mac" && !(await macBackups.folder())) throw new Error("Choose a folder for backups first.");
  if (kind !== "folder") return;
  const dir = await chosen();
  if (!dir) throw new Error("Choose a folder for backups first.");
  if ((await dir.queryPermission({ mode: "readwrite" })) !== "granted") throw new NeedsClick("Your browser needs your OK before Crate can write to the backup folder again.");
}

export async function putBackup(kind: PlaceKind, name: string, zip: Blob): Promise<void> {
  if (kind === "mac") return macBackups.write(name, zip);
  if (kind === "downloads") return downloadBlob(name, zip);
  const dir = await chosen();
  if (!dir) throw new Error("Choose a folder for backups first.");
  try {
    const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    try {
      await out.write(zip);
      await out.close();
    } catch (e) {
      // The name was made before its contents: an empty file must not pass for a backup.
      await out.abort().catch(() => undefined);
      await dir.removeEntry(name).catch(() => undefined);
      throw e;
    }
  } catch (e) {
    const why = e instanceof DOMException ? e.name : "";
    if (why === "NotFoundError") throw new Error("The backup folder can't be found. It may have been moved, renamed, or its drive disconnected.", { cause: e });
    if (why === "QuotaExceededError") throw new Error("There isn't enough room on the disk for a backup.", { cause: e });
    throw e;
  }
}

/** Clears out automatic backups past the newest few. Returns the ones that remain. */
export async function clearOld(kind: PlaceKind, names: string[]): Promise<string[]> {
  if (kind === "downloads" || names.length <= KEEP_BACKUPS) return names.slice(-KEEP_BACKUPS);
  const dir = kind === "folder" ? await chosen() : null;
  // One that can't be removed, or was already, isn't worth failing a good backup over.
  for (const n of names.slice(0, -KEEP_BACKUPS)) await (kind === "mac" ? macBackups.remove(n) : dir?.removeEntry(n))?.catch(() => undefined);
  return names.slice(-KEEP_BACKUPS);
}
