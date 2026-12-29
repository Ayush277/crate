"use client";

import { useSyncExternalStore } from "react";
import type { ProviderId } from "./providers";

/** The person's own keys, in this browser's storage and nowhere else. */
const NAMES: Partial<Record<ProviderId, string>> = {
  claude: "crate.ai.anthropicKey",
  openrouter: "crate.ai.openrouterKey",
  gemini: "crate.ai.geminiKey",
  openai: "crate.ai.openaiKey",
};
const CHANGED = "crate:ai-key";

export function getKey(id: ProviderId): string {
  const name = NAMES[id];
  try {
    return name ? (window.localStorage.getItem(name) ?? "") : "";
  } catch {
    return "";
  }
}

export function setKey(id: ProviderId, key: string): void {
  const name = NAMES[id];
  if (!name) return;
  try {
    if (key.trim()) window.localStorage.setItem(name, key.trim());
    else window.localStorage.removeItem(name);
  } catch {
    /* storage blocked: the key just isn't remembered */
  }
  window.dispatchEvent(new Event(CHANGED));
}

const onKeys = (fn: () => void) => {
  window.addEventListener(CHANGED, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener("storage", fn);
  };
};
/** Is there a key for this one? Follows changes made in other tabs too. */
export const useHasKey = (id: ProviderId) => useSyncExternalStore(onKeys, () => getKey(id) !== "", () => false);
/** Which of them have a key, as one string so it only changes when they do. */
export const useKeyed = () => useSyncExternalStore(onKeys, () => (Object.keys(NAMES) as ProviderId[]).filter((id) => getKey(id)).join(","), () => "");
