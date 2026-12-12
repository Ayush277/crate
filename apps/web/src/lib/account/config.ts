/**
 * Accounts are optional and only exist in builds given a Supabase project (decision 0072):
 * NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. The anon key is meant to be public;
 * what anyone can do with it is limited by the database's row-level security
 * (supabase/migrations). Without them, every account control says accounts aren't set up.
 */
export interface AccountConfig {
  url: string;
  key: string;
  /** "https://abcd.supabase.co" → "abcd.supabase.co", for checking picture addresses. */
  host: string;
}

export function readAccountConfig(url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY): AccountConfig | null {
  if (!url || !key) return null;
  try {
    const u = new URL(url);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    return { url: u.origin, key, host: u.host };
  } catch {
    return null;
  }
}

export const accountConfig = readAccountConfig();
export const accountsEnabled = accountConfig !== null;
