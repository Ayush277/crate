"use client";

import { useSyncExternalStore } from "react";
import { GRADIENTS } from "@/lib/docs/cover";

/**
 * Banners for things that have no room for one inside them: your profile, and text files (a banner
 * written into a .txt would change the file). Kept on this device, in their own storage key so the
 * pictures don't weigh down preferences. Pictures are shrunk to a wide JPEG before they're saved.
 */
export type Banner = { kind: "gradient"; id: string; y?: number } | { kind: "image"; src: string; y?: number };

const KEY = "crate.banners.v1";
const MAX_ENTRIES = 60;
const listeners = new Set<() => void>();
let memo: Record<string, Banner> | null = null;

function valid(raw: unknown): Banner | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as { kind?: unknown; id?: unknown; src?: unknown; y?: unknown };
  const y = typeof b.y === "number" && b.y >= 0 && b.y <= 100 ? b.y : 50;
  if (b.kind === "gradient" && typeof b.id === "string" && GRADIENTS.some((g) => g.id === b.id)) return { kind: "gradient", id: b.id, y };
  if (b.kind === "image" && typeof b.src === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(b.src)) return { kind: "image", src: b.src, y };
  return null;
}

function load(): Record<string, Banner> {
  if (memo) return memo;
  const out: Record<string, Banner> = {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      const b = valid(v);
      if (b && k.length <= 80) out[k] = b;
    }
  } catch {
    // Unreadable: start empty.
  }
  memo = out;
  return out;
}

export function setBanner(key: string, banner: Banner | null): boolean {
  const next = { ...load() };
  delete next[key];
  if (banner) next[key] = banner;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) if (k !== "profile") delete next[k];
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false; // Storage full: keep what was there.
  }
  memo = next;
  listeners.forEach((l) => l());
  return true;
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    memo = null;
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useBanner(key: string): Banner | null {
  return useSyncExternalStore(
    subscribe,
    () => load()[key] ?? null,
    () => null,
  );
}

export function bannerCss(b: Banner): string {
  return b.kind === "gradient" ? (GRADIENTS.find((g) => g.id === b.id)?.css ?? GRADIENTS[0]!.css) : `url("${b.src}") center ${b.y ?? 50}% / cover no-repeat`;
}

/** Reads a picture and redraws it at most 1400 px wide as a JPEG, so a banner stays small. */
export async function shrinkPicture(file: File, width = 1400): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, width / bmp.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** Page icons for text files, kept on this device beside the banners. */
const ICON_KEY = "crate.pageicons.v1";
const iconListeners = new Set<() => void>();
let iconMemo: Record<string, string> | null = null;

function loadIcons(): Record<string, string> {
  if (iconMemo) return iconMemo;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ICON_KEY) ?? "{}") as Record<string, unknown>;
    iconMemo = Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].length <= 16));
  } catch {
    iconMemo = {};
  }
  return iconMemo;
}

export function setPageIcon(key: string, icon: string | null) {
  const next = { ...loadIcons() };
  delete next[key];
  if (icon) next[key] = icon;
  try {
    window.localStorage.setItem(ICON_KEY, JSON.stringify(next));
  } catch {
    return;
  }
  iconMemo = next;
  iconListeners.forEach((l) => l());
}

export function usePageIcon(key: string): string | null {
  return useSyncExternalStore(
    (l) => (iconListeners.add(l), () => iconListeners.delete(l)),
    () => loadIcons()[key] ?? null,
    () => null,
  );
}
