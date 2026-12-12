import { normaliseRelay } from "./keys";

/**
 * The relay this build offers by default (NEXT_PUBLIC_RELAY_URL), so Live works without anyone
 * running their own. People can still set another one on the Team page. Empty when not set.
 */
export const defaultRelay = normaliseRelay(process.env.NEXT_PUBLIC_RELAY_URL ?? "") ?? "";

/** The relay to use: the person's own choice, else this build's default. */
export const relayOrDefault = (saved: string) => saved || defaultRelay;

/**
 * Free hosts put an idle relay to sleep; a plain web request wakes it (up to about a minute)
 * before Crate opens the WebSocket. Relays on this computer answer at once, so they're skipped.
 */
export async function wakeRelay(url: string, ms = 60_000): Promise<void> {
  let health: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "wss:") return;
    u.protocol = "https:";
    u.pathname = "/health";
    health = u.toString();
  } catch {
    return;
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    await fetch(health, { signal: ctl.signal, cache: "no-store", credentials: "omit" });
  } catch {
    /* the WebSocket check that follows reports the problem */
  } finally {
    clearTimeout(t);
  }
}
