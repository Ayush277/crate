/**
 * Focus with a timer: one file, everything else hidden, and how long was worked on it. The log stays in
 * this browser and is only used for "Focus" and "Your week".
 */
import { useSyncExternalStore } from "react";

const KEY = "crate.focus";
const KEEP = 600;
/** Longer between two ticks than this, and the computer was asleep. Hidden pages tick once a minute. */
const ASLEEP = 90_000;

export interface FocusDone {
  /** When it ended. */
  at: number;
  /** Seconds worked. */
  seconds: number;
  fileId: string;
  name: string;
}
export interface FocusNow {
  fileId: string;
  name: string;
  /** Seconds to work for, or null to just count. */
  goal: number | null;
  seconds: number;
  paused: boolean;
}

let now: FocusNow | null = null;
let last = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useFocusNow = () => useSyncExternalStore(subscribe, () => now, () => null);

function tick() {
  const t = Date.now();
  const gap = t - last;
  last = t;
  if (!now || now.paused || gap <= 0 || gap > ASLEEP) return;
  now = { ...now, seconds: now.seconds + gap / 1000 };
  tell();
}

export function startFocus(file: { id: string; name: string }, minutes: number | null): void {
  endFocus();
  now = { fileId: file.id, name: file.name, goal: minutes === null ? null : minutes * 60, seconds: 0, paused: false };
  last = Date.now();
  timer = setInterval(tick, 1000);
  tell();
}
export function changeFocus(patch: Partial<Pick<FocusNow, "goal" | "paused">>): void {
  if (!now) return;
  tick();
  now = { ...now, ...patch };
  tell();
}
/** Ends it and remembers it, unless it was under a minute. */
export function endFocus(): FocusDone | null {
  if (timer) clearInterval(timer);
  timer = null;
  if (!now) return null;
  tick();
  const done: FocusDone = { at: Date.now(), seconds: Math.round(now.seconds), fileId: now.fileId, name: now.name };
  now = null;
  if (done.seconds >= 60) {
    try {
      localStorage.setItem(KEY, JSON.stringify([...focusLog(), done].slice(-KEEP)));
    } catch {
      /* storage is full or blocked: this one isn't remembered */
    }
  }
  tell();
  return done;
}

export function focusLog(): FocusDone[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Partial<FocusDone>[];
    return list.filter((x): x is FocusDone => typeof x?.at === "number" && typeof x.seconds === "number" && typeof x.fileId === "string" && typeof x.name === "string");
  } catch {
    return [];
  }
}
export const clearFocusLog = () => localStorage.removeItem(KEY);

/** "4:05", or "1:04:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
/** "25 min", or "1 h 5 min". */
export function howLong(seconds: number): string {
  const m = Math.round(seconds / 60);
  const h = Math.floor(m / 60);
  return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`;
}
