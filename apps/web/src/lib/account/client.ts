import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { accountConfig } from "./config";

let client: SupabaseClient | null = null;

/** The Supabase client, made on first use; null when this build has no accounts. */
export function supabase(): SupabaseClient | null {
  if (!accountConfig || typeof window === "undefined") return null;
  client ??= createClient(accountConfig.url, accountConfig.key, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "crate.account" },
  });
  return client;
}
