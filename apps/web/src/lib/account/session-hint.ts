import type { User } from "@supabase/supabase-js";
import type { Profile } from "./profile";

/**
 * What this device remembers about the last sign-in, read without a network round trip, so a
 * signed-in person goes straight into Crate and sees their profile at once. Supabase checks the
 * session in the background and corrects anything stale.
 */

const SESSION_KEY = "crate.account";
const PROFILE_KEY = "crate.account.profile";

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** The user from the saved session, if there is one that can still be refreshed. */
export function savedUser(): User | null {
  if (typeof window === "undefined") return null;
  const s = read<{ refresh_token?: string; user?: User }>(SESSION_KEY);
  return s?.refresh_token && s.user?.id ? s.user : null;
}

export function isSignedInHere(): boolean {
  return savedUser() !== null;
}

export function savedProfile(userId: string): { profile: Profile; admin: boolean } | null {
  const p = read<{ userId: string; profile: Profile; admin: boolean }>(PROFILE_KEY);
  return p && p.userId === userId ? { profile: p.profile, admin: p.admin } : null;
}

export function saveProfile(userId: string, profile: Profile | null, admin: boolean) {
  try {
    if (profile) window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ userId, profile, admin }));
    else window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    // Storage full or blocked: the profile simply loads from the network next time.
  }
}

export function forgetProfile() {
  try {
    window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    // Nothing to forget.
  }
}
