"use client";

import { useDataFile } from "@/components/library/use-data-file";
import { savedSchema } from "@/lib/saved/model";

/** The saved videos, pages, podcasts and playlists, kept in one file that syncs with the rest. */
export function useSaved() {
  const { value, problem, change } = useDataFile("saved", "Saved.json", savedSchema);
  return { saved: value, problem, change };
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
