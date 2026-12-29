import { onDesktop } from "@/lib/desktop/native";
import { siteBuild } from "@/lib/site-build";
import { toUrl } from "@/lib/tools/links";

const BOX = "crate-shared";

/**
 * Starts the service worker: Android's Share menu, and opening Crate without internet (see
 * public/share-target.js). The offline copy is made once Crate has settled, so it never slows the first
 * opening, and not for people saving data.
 */
export function readyServiceWorker(): void {
  if (process.env.NODE_ENV !== "production" || onDesktop() || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/share-target.js", { scope: "/app/" }).catch(() => undefined);
  const net = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (net?.saveData || net?.effectiveType?.includes("2g")) return;
  setTimeout(() => {
    if (!navigator.onLine) return;
    void Promise.all([siteBuild(60_000), navigator.serviceWorker.ready]).then(([build, worker]) => {
      if (build?.offline) worker.active?.postMessage({ keep: build.offline });
    });
  }, 6000);
}

export interface Shared {
  files: File[];
  link: { url: string; title: string } | null;
}

/** Files on their way from the website when the browser has no cache to put them in (private windows). */
let carried: File[] = [];

/**
 * Passes files chosen on the website to Crate, which opens them at /app/?shared=1. They wait in the
 * browser's own cache on this device, so they arrive even if the page reloads on the way.
 */
export async function handToCrate(files: File[]): Promise<void> {
  // Read the first byte, so something that can't be read says so here instead of inside Crate.
  await Promise.all(files.map((f) => f.slice(0, 1).arrayBuffer()));
  try {
    const box = await caches.open(BOX);
    const stamp = Date.now();
    for (const [i, f] of files.entries())
      await box.put(`/app/share-target/${stamp}-${i}`, new Response(f, { headers: { "content-type": f.type || "application/octet-stream", "x-name": encodeURIComponent(f.name) } }));
  } catch {
    carried = files;
  }
}

/** Takes what was shared to Crate since last time. */
export async function takeShared(): Promise<Shared> {
  const out: Shared = { files: carried, link: null };
  carried = [];
  // No cache here (some private windows): only what was carried over can have arrived.
  const box = typeof caches === "undefined" ? null : await caches.open(BOX).catch(() => null);
  if (!box) return out;
  for (const req of await box.keys()) {
    const res = await box.match(req);
    if (res?.headers.get("x-text")) {
      const [title = "", text = "", url = ""] = (await res.json()) as string[];
      // Most apps put the address in the text, often after the page's title.
      const words = [url, ...text.split(/\s+/)];
      const link = words.map((w) => (/^https?:\/\//i.test(w) ? toUrl(w) : null)).find(Boolean);
      if (link) out.link = { url: link, title: (title || text.replace(/https?:\/\/\S+/gi, "")).replace(/\s+/g, " ").trim().slice(0, 200) };
      else out.files.push(new File([[title, text].filter(Boolean).join("\n\n"), "\n"], `${(title || text).replace(/\s+/g, " ").replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 50) || "Shared text"}.txt`, { type: "text/plain" }));
    } else if (res) out.files.push(new File([await res.blob()], decodeURIComponent(res.headers.get("x-name") ?? "Shared file"), { type: res.headers.get("content-type") ?? "" }));
    await box.delete(req);
  }
  return out;
}
