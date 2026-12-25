/**
 * Lasting Google Drive access. Google gives a web page an hour at a time; a small function beside
 * Crate's accounts (supabase/functions/drive) can renew it without asking anyone. What this device
 * keeps is locked: only that function can use it, and only for the Crate account it was made for.
 * Until the function is set up, `lastingReady` says no and Drive connects an hour at a time.
 */
import { accountConfig } from "@/lib/account/config";

const KEEP_KEY = "crate.drive.keep.v1";
const READY_KEY = "crate.drive.lasting";
const ASK_AGAIN = 10 * 60_000;

/** The access has ended at Google's side: only the person can give it again. */
export class KeepEnded extends Error {}

export interface Granted {
  access: string;
  expiresIn: number;
  keep?: string | null;
}

async function send(init: { method: "GET" } | { method: "POST"; body: unknown }): Promise<Response> {
  if (!accountConfig) throw new Error("No accounts here.");
  // Loaded when it's needed: most people never turn sync on.
  const { supabase } = await import("@/lib/account/client");
  const session = (await supabase()?.auth.getSession())?.data.session;
  if (!session) throw new Error("Sign in to Crate first.");
  return fetch(`${accountConfig.url}/functions/v1/drive`, {
    method: init.method,
    headers: { Authorization: `Bearer ${session.access_token}`, apikey: accountConfig.key, ...(init.method === "POST" ? { "Content-Type": "application/json" } : {}) },
    ...(init.method === "POST" ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(20_000),
  });
}

let ready = false;
let prepared: { verifier: string; challenge: string } | null = null;
/** Known by the time someone clicks, because a window can only be opened straight from the click. */
export const lastingReady = () => ready;

export async function checkLasting(): Promise<void> {
  prepared ??= await makeVerifier();
  if (!accountConfig || ready) return;
  try {
    const was = JSON.parse(sessionStorage.getItem(READY_KEY) ?? "null") as { at: number; ready: boolean } | null;
    if (was && (was.ready || Date.now() - was.at < ASK_AGAIN)) {
      ready = was.ready;
      return;
    }
  } catch {
    // Unreadable: ask.
  }
  try {
    const res = await send({ method: "GET" });
    ready = res.ok && ((await res.json()) as { ready?: boolean }).ready === true;
  } catch {
    ready = false;
  }
  try {
    sessionStorage.setItem(READY_KEY, JSON.stringify({ at: Date.now(), ready }));
  } catch {
    // Asked again next time.
  }
}

export function keptFor(owner: string | null): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP_KEY) ?? "null") as { owner: string; keep: string } | null;
    return owner && v?.owner === owner && typeof v.keep === "string" ? v.keep : null;
  } catch {
    return null;
  }
}
export function setKept(owner: string | null, keep: string | null) {
  try {
    if (owner && keep) localStorage.setItem(KEEP_KEY, JSON.stringify({ owner, keep }));
    else localStorage.removeItem(KEEP_KEY);
  } catch {
    // Storage blocked: Google is asked again next time.
  }
}

/** A secret of our own that goes with Google's code, so the code is no use to anyone else. */
async function makeVerifier(): Promise<{ verifier: string; challenge: string }> {
  const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
  return { verifier, challenge: b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))) };
}

/** The one made ahead of the click, once each. Null when Drive should connect the older way. */
export function takeVerifier(): { verifier: string; challenge: string } | null {
  if (!ready || !prepared) return null;
  const v = prepared;
  prepared = null;
  void makeVerifier().then((next) => (prepared = next));
  return v;
}

/** Google's sign-in code for access that lasts. */
export async function tradeCode(code: string, verifier: string, redirect: string): Promise<Granted> {
  const res = await send({ method: "POST", body: { code, verifier, redirect } });
  if (res.status === 403) throw new KeepEnded("access_denied");
  if (!res.ok) throw new Error(`Couldn't finish connecting Google Drive (${res.status}).`);
  return (await res.json()) as Granted;
}

export async function renewKept(keep: string): Promise<Granted> {
  const res = await send({ method: "POST", body: { keep } });
  if (res.status === 410) throw new KeepEnded("ended");
  if (!res.ok) throw new Error("Google Drive couldn't be reached. Sync will try again shortly.");
  return (await res.json()) as Granted;
}
