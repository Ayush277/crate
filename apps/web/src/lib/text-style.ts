import { useSyncExternalStore } from "react";

/** How plain text looks on this device. Display only: the file stays plain text. */
export interface TextStyle {
  font: "mono" | "sans" | "serif" | "rounded" | "hand";
  size: number;
  paper: "plain" | "lined" | "grid";
}
export const FONTS: Record<TextStyle["font"], { label: string; css: string }> = {
  mono: { label: "Mono", css: "var(--app-mono, var(--font-geist-mono)), ui-monospace, Menlo, monospace" },
  sans: { label: "Sans", css: "var(--app-font, var(--font-geist-sans)), ui-sans-serif, system-ui, sans-serif" },
  serif: { label: "Serif", css: "ui-serif, 'Iowan Old Style', Georgia, 'Times New Roman', serif" },
  rounded: { label: "Rounded", css: "ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif" },
  hand: { label: "Handwritten", css: "'Bradley Hand', 'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', cursive" },
};
export const SIZES = [12, 13, 15, 17, 20, 24];
const KEY = "crate.textStyle.v1";
const DEFAULT: TextStyle = { font: "mono", size: 13, paper: "plain" };
const subs = new Set<() => void>();
let cache: { raw: string | null; v: TextStyle } | null = null;

function read(): TextStyle {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* private mode */
  }
  if (cache?.raw === raw) return cache.v;
  let v = DEFAULT;
  try {
    const p = raw ? (JSON.parse(raw) as Partial<TextStyle>) : {};
    v = {
      font: p.font && p.font in FONTS ? p.font : DEFAULT.font,
      size: typeof p.size === "number" && SIZES.includes(p.size) ? p.size : DEFAULT.size,
      paper: p.paper === "lined" || p.paper === "grid" ? p.paper : "plain",
    };
  } catch {
    /* keep default */
  }
  cache = { raw, v };
  return v;
}

export function setTextStyle(patch: Partial<TextStyle>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }));
  } catch {
    /* ignore */
  }
  subs.forEach((f) => f());
}

export function useTextStyle(): TextStyle {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    read,
    () => DEFAULT,
  );
}
