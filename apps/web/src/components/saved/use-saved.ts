"use client";

import { useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useDataFile } from "@/components/library/use-data-file";
import { bringLinks, savedSchema } from "@/lib/saved/model";

/** The saved videos, pages, podcasts and playlists, kept in one file that syncs with the rest. */
export function useSaved() {
  const { value, problem, change } = useDataFile("saved", "Saved.json", savedSchema);
  return { saved: value, problem, change };
}

/** Links kept by the older Read later tool move in here once. Its file stays where it is. */
export function useOldLinks({ saved, change }: Pick<ReturnType<typeof useSaved>, "saved" | "change">) {
  const { snapshot, getBytes } = useLibrary();
  const old = snapshot.files.find((f) => f.trashedAt === null && f.name === "Saved links.md");
  const looked = useRef("");
  useEffect(() => {
    if (!saved || !old || looked.current === old.id) return;
    looked.current = old.id;
    void getBytes(old)
      .then((b) => b?.text())
      .then((md) => (md && bringLinks(saved, md) !== saved ? change((s) => bringLinks(s, md)) : undefined))
      .catch(() => undefined);
  }, [saved, old, getBytes, change]);
}

/** A video's own title and channel, from YouTube's public card. Null when it can't be had; the link is saved either way. */
export async function videoCard(url: string): Promise<{ title: string; by: string } | null> {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(6000), referrerPolicy: "no-referrer" });
    if (!r.ok) return null;
    const j = (await r.json()) as { title?: unknown; author_name?: unknown };
    return typeof j.title === "string" && j.title ? { title: j.title.slice(0, 300), by: typeof j.author_name === "string" ? j.author_name.slice(0, 120) : "YouTube" } : null;
  } catch {
    return null;
  }
}

/** Where each one was stopped, on this device. Kept out of the synced file, which would change every few seconds. */
const PLACES = "crate:saved-at";
const places = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(PLACES) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
};
export const stoppedAt = (id: string): number => places()[id] ?? 0;
export function rememberStop(id: string, at: number, length: number): void {
  const all = places();
  // Near the end, it starts over next time.
  if (at < 5 || (length > 0 && at > length - 15)) delete all[id];
  else all[id] = Math.floor(at);
  try {
    localStorage.setItem(PLACES, JSON.stringify(all));
  } catch {
    /* It starts from the beginning next time. */
  }
}
