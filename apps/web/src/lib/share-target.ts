import { onDesktop } from "@/lib/desktop/native";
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
    if (navigator.onLine) void navigator.serviceWorker.ready.then((r) => r.active?.postMessage("keep"));
  }, 6000);
}

export interface Shared {
  files: File[];
  link: { url: string; title: string } | null;
}

/** Takes what was shared to Crate since last time. */
export async function takeShared(): Promise<Shared> {
  const box = await caches.open(BOX);
  const out: Shared = { files: [], link: null };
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
