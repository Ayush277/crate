import { onDesktop } from "@/lib/desktop/native";

/**
 * Browsers may clear a site's files when the disk runs low unless the site asks to be kept.
 * Crate asks as soon as the first file is added (imported or made here) and remembers the answer,
 * so the backup banner and Settings can say which way it went.
 */

export type Persistence = "kept" | "refused" | "unknown";
const ASKED = "crate:persistence";

export async function persistence(): Promise<Persistence> {
  if (onDesktop()) return "kept";
  try {
    return (await navigator.storage.persisted()) ? "kept" : "refused";
  } catch {
    return "unknown";
  }
}

/** Asks the browser to keep Crate's files. Safe to call after every added file: it stops at a yes. */
export async function keepStorage(): Promise<Persistence> {
  if (onDesktop()) return "kept";
  if (!navigator.storage?.persist) return "unknown";
  try {
    const kept = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    window.dispatchEvent(new Event(ASKED));
    return kept ? "kept" : "refused";
  } catch {
    return "unknown";
  }
}

export function onPersistence(cb: () => void): () => void {
  window.addEventListener(ASKED, cb);
  return () => window.removeEventListener(ASKED, cb);
}
