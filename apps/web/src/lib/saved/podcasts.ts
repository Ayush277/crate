import type { SavedItem } from "./model";
import { newItem } from "./model";

/** Podcasts, through Apple's public directory. It gets the name searched for; the sound comes from the podcast's own server. */
export interface Show {
  id: string;
  name: string;
  by: string;
  image: string;
}
export interface Episode {
  id: string;
  title: string;
  about: string;
  day: string;
  length: number;
  audio: string;
  page: string;
  image: string;
  show: string;
}
interface Row {
  wrapperType?: string;
  kind?: string;
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  artworkUrl160?: string;
  trackId?: number;
  trackName?: string;
  description?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  episodeUrl?: string;
  trackViewUrl?: string;
}
async function apple(path: string, signal?: AbortSignal): Promise<Row[]> {
  let r: Response;
  try {
    r = await fetch(`https://itunes.apple.com/${path}`, { signal: signal ?? AbortSignal.timeout(12_000), referrerPolicy: "no-referrer" });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("The podcast list couldn't be reached. Check your internet.", { cause: e });
  }
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? "Too many searches at once. Wait a minute and try again." : `The podcast list answered with an error (${r.status}).`);
  const j = (await r.json()) as { results?: Row[] };
  return j.results ?? [];
}
const country = () => (/-([A-Z]{2})\b/.exec(typeof navigator === "undefined" ? "" : navigator.language)?.[1] ?? "IN").toLowerCase();

export async function searchShows(words: string, signal?: AbortSignal): Promise<Show[]> {
  const rows = await apple(`search?media=podcast&limit=18&country=${country()}&term=${encodeURIComponent(words.trim())}`, signal);
  return rows.flatMap((r) => (r.collectionId && r.collectionName ? [{ id: String(r.collectionId), name: r.collectionName, by: r.artistName ?? "", image: r.artworkUrl100 ?? "" }] : []));
}
export const readEpisodes = (rows: readonly Row[]): Episode[] =>
  rows.flatMap((r) =>
    r.kind === "podcast-episode" && r.trackId && r.trackName && r.episodeUrl
      ? [{ id: String(r.trackId), title: r.trackName, about: (r.description ?? "").replace(/\s+/g, " ").slice(0, 600), day: (r.releaseDate ?? "").slice(0, 10), length: Math.round((r.trackTimeMillis ?? 0) / 1000), audio: r.episodeUrl.replace(/^http:/, "https:"), page: r.trackViewUrl ?? "", image: r.artworkUrl160 ?? "", show: r.collectionName ?? "" }]
      : [],
  );
export async function episodesOf(showId: string, signal?: AbortSignal): Promise<Episode[]> {
  return readEpisodes(await apple(`lookup?id=${encodeURIComponent(showId)}&entity=podcastEpisode&limit=100&country=${country()}`, signal));
}
/** The show, and the episode if there is one, in an Apple Podcasts address. */
export function appleLink(url: string): { show: string; episode: string | null } | null {
  try {
    const u = new URL(url);
    const show = u.hostname === "podcasts.apple.com" ? /\/id(\d+)/.exec(u.pathname)?.[1] : undefined;
    return show ? { show, episode: u.searchParams.get("i") } : null;
  } catch {
    return null;
  }
}
export const itemOf = (e: Episode): SavedItem => newItem(e.page || e.audio, { kind: "podcast", title: e.title, by: e.show, image: e.image, audio: e.audio, length: e.length, note: "" });
