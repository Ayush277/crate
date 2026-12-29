/** What the website is serving now, from the file its build writes (scripts/build-info.mjs). */
export interface SiteBuild {
  version: string;
  /** The file to keep for opening Crate without internet. */
  offline: string | null;
}

let last: { at: number; got: Promise<SiteBuild | null> } | null = null;

async function ask(): Promise<SiteBuild | null> {
  try {
    // Not /crate-build.json: Vercel doesn't publish files added after the build (scripts/vercel-build.mjs).
    const r = await fetch("/app-update/manifest.json", { cache: "no-store" });
    if (!r.ok) return null; // a development build
    const { version, offline } = (await r.json()) as { version?: unknown; offline?: unknown };
    return typeof version === "string" ? { version, offline: typeof offline === "string" ? offline : null } : null;
  } catch {
    return null; // offline
  }
}

/** `within` accepts an answer up to that many milliseconds old, so opening Crate asks the website once. */
export function siteBuild(within = 0): Promise<SiteBuild | null> {
  if (!last || Date.now() - last.at > within) last = { at: Date.now(), got: ask() };
  return last.got;
}
