import type { SupabaseClient } from "@supabase/supabase-js";
import { accountConfig } from "./config";

/** The one-time code Google sign-in came back with, read before the app tidies the page's address. */
let returned = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("code");
let finishing: Promise<unknown> | null = null;

/** The account service, fetched when first needed so it doesn't hold up the first screen; null when this build has no accounts. */
export async function loadSupabase(): Promise<SupabaseClient | null> {
  if (!accountConfig || typeof window === "undefined") return null;
  const code = returned;
  returned = null;
  // The service reads the code from the address itself, unless the address changed while it was loading.
  const sb = (await import("./client")).supabase();
  if (sb && code && !new URLSearchParams(window.location.search).has("code")) finishing = sb.auth.exchangeCodeForSession(code).catch(() => null);
  if (finishing) await finishing;
  return sb;
}
