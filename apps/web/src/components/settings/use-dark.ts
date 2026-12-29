import { useSyncExternalStore } from "react";
import { resolveTheme, type Prefs } from "@/lib/prefs";

const DARK = "(prefers-color-scheme: dark)";
const watch = (changed: () => void) => {
  const mq = window.matchMedia(DARK);
  mq.addEventListener("change", changed);
  return () => mq.removeEventListener("change", changed);
};

/** Whether Crate is dark now, following the computer when that's the setting. */
export function useDark(theme: Prefs["theme"]): boolean {
  const system = useSyncExternalStore(watch, () => window.matchMedia(DARK).matches, () => false);
  return resolveTheme(theme, system) === "dark";
}
