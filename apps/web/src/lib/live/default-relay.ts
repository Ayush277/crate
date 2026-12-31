import { normaliseRelay } from "./keys";

/**
 * The relay this build offers by default (NEXT_PUBLIC_RELAY_URL), so Live works without anyone
 * running their own. People can still set another one on the Team page. Empty when not set.
 */
export const defaultRelay = normaliseRelay(process.env.NEXT_PUBLIC_RELAY_URL ?? "") ?? "";

/** The relay to use: the person's own choice, else this build's default. */
export const relayOrDefault = (saved: string) => saved || defaultRelay;

/** A relay's address as a website's: "wss://relay.example.com/x" → "https://relay.example.com". Empty for one on this computer. */
export function relayOrigin(relay: string): string {
  try {
    const u = new URL(relay);
    return u.protocol === "wss:" ? `https://${u.host}` : "";
  } catch {
    return "";
  }
}

const AWAKE_MS = 10 * 60_000;
const waking = new Map<string, { at: number; awake: boolean; done: Promise<void> }>();

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

/** Asks a relay's website address until it says it's up. False when it never did. */
async function knock(relay: string, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  do {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), until - Date.now());
    const ok = await fetch(`${relayOrigin(relay)}/health`, { signal: ctl.signal, cache: "no-store", credentials: "omit" }).then(
      // While it starts, a host may answer with a page of its own. Only the relay's answer counts.
      async (r) => r.ok && (relay !== defaultRelay || (await r.text()).startsWith("Crate relay")),
    ).catch(() => false);
    clearTimeout(t);
    if (ok) return true;
    // The page may only ask Crate's own relay this way. The WebSocket that follows wakes any other.
    if (relay !== defaultRelay || !navigator.onLine) return false;
    await wait(2000);
  } while (Date.now() < until);
  return false;
}

/**
 * Free hosts put an idle relay to sleep; a plain web request wakes it (up to about a minute)
 * before Crate opens the WebSocket. Relays on this computer answer at once, so they're skipped.
 * Asked twice, the second waits for the first.
 */
export function wakeRelay(url: string, ms = 90_000): Promise<void> {
  if (!relayOrigin(url)) return Promise.resolve();
  const was = waking.get(url);
  if (was && (!was.awake || Date.now() - was.at < AWAKE_MS)) return was.done;
  const now = { at: Date.now(), awake: false, done: Promise.resolve() };
  now.done = knock(url, ms).then((ok) => {
    now.awake = ok;
    now.at = Date.now();
    if (!ok) waking.delete(url);
  });
  waking.set(url, now);
  return now.done;
}

function tryOnce(url: string, ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return resolve(false);
    }
    const end = (ok: boolean) => {
      clearTimeout(t);
      signal?.removeEventListener("abort", stop);
      ws.onopen = ws.onerror = null;
      ws.close();
      resolve(ok);
    };
    const stop = () => end(false);
    const t = setTimeout(stop, ms);
    signal?.addEventListener("abort", stop);
    ws.onopen = () => end(true);
    ws.onerror = stop;
  });
}

/**
 * Whether a relay takes connections, giving one that's asleep time to get up. Somebody's own address
 * that refuses at once, time after time, isn't a sleeping relay, so that ends sooner.
 */
export async function reachRelay(url: string, signal?: AbortSignal, ms = 90_000): Promise<boolean> {
  const until = Date.now() + ms;
  if (await Promise.race([wakeRelay(url).then(() => false), wait(ms, signal).then(() => true)])) return false;
  for (let refused = 0; !signal?.aborted && Date.now() < until; ) {
    const began = Date.now();
    if (await tryOnce(url, Math.min(30_000, until - began), signal)) return true;
    // Crate's own may say "not yet" at once while it starts, so it always gets all the time.
    if (url !== defaultRelay && Date.now() - began < 3000 && ++refused >= 5) return false;
    await wait(2000, signal);
  }
  return false;
}
