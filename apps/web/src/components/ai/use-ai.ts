"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useShell } from "@/components/shell/shell-context";
import { aiReady, type AiSettings } from "@/lib/ai/ai";
import { useKeyed } from "@/lib/ai/keys";

/** The box that asks which AI to use (connect-ai.tsx), open for whoever asked. */
type Asked = { done: (s: AiSettings | null) => void } | null;
let asked: Asked = null;
const hearing = new Set<() => void>();
const set = (a: Asked) => {
  asked = a;
  hearing.forEach((f) => f());
};
export const useAsked = () =>
  useSyncExternalStore(
    (f) => {
      hearing.add(f);
      return () => hearing.delete(f);
    },
    () => asked,
    () => null,
  );
/** Opens the box. Resolves with the settings to use, or null if they closed it. */
export function chooseAi(): Promise<AiSettings | null> {
  asked?.done(null);
  return new Promise((done) => set({ done: (s) => (set(null), done(s)) }));
}

/** The person's AI: is one ready, and a way to get one the first time it's needed. */
export function useAi() {
  const { prefs } = useShell();
  const keyed = useKeyed();
  const ready = aiReady(prefs).ok;
  const start = useCallback(async (): Promise<AiSettings | null> => (aiReady(prefs).ok ? prefs : chooseAi()), [prefs]);
  return { settings: prefs as AiSettings, ready, keyed, start };
}
