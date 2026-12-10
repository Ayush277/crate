/**
 * Tells drafts from closed tabs apart from drafts that another open tab is still writing.
 *
 * Each page load holds a Web Lock named after a random id for as long as it lives; the browser
 * releases it when the tab closes or crashes. A draft records the id of the tab that wrote it, so
 * the recovery prompt only offers drafts whose tab is gone.
 */
const PREFIX = "crate-tab-";
let id: string | null = null;

/** This tab's id, holding its lock from the first call on. */
export function tabId(): string {
  if (id) return id;
  id = crypto.randomUUID();
  // Never resolves: the lock is held until the page goes away.
  navigator.locks?.request(PREFIX + id, () => new Promise<never>(() => {})).catch(() => {});
  return id;
}

/** Whether the tab that wrote a draft is still open. Without Web Locks, assume it isn't (the old behaviour). */
export async function tabOpen(other: string | undefined): Promise<boolean> {
  if (!other || other === id || !navigator.locks?.query) return false;
  try {
    const { held = [] } = await navigator.locks.query();
    return held.some((l) => l.name === PREFIX + other);
  } catch {
    return false;
  }
}
