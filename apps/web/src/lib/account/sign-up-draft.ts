import { LIMITS, type ProfileEdit } from "./profile";

/**
 * The name and role typed on the sign-up page, kept in this browser while Google does the signing in,
 * then put on the new profile. Nothing is sent anywhere before the account exists.
 */
export type SignUpDraft = Pick<ProfileEdit, "display_name" | "role">;

const KEY = "crate.signup";
/** Signing in takes a minute; anything older belongs to an attempt that was given up. */
const KEEP_MS = 30 * 60_000;

/** What the sign-up page offers under "What you do". The profile takes any words. */
export const ROLES = ["Student", "Teacher", "Designer", "Developer", "Founder", "Freelancer", "Office work", "Accounts and finance"] as const;

export function keepDraft(draft: SignUpDraft, now = Date.now()) {
  try {
    const [display_name, role] = [draft.display_name.trim().slice(0, LIMITS.name), draft.role.trim().slice(0, LIMITS.role)];
    if (display_name || role) window.localStorage.setItem(KEY, JSON.stringify({ display_name, role, at: now }));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Not kept: the new account asks for them instead.
  }
}

export function readDraft(now = Date.now()): SignUpDraft | null {
  try {
    const d = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as (Partial<SignUpDraft> & { at?: number }) | null;
    if (!d || typeof d.at !== "number" || now - d.at > KEEP_MS || now < d.at) return null;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const draft = { display_name: text(d.display_name, LIMITS.name), role: text(d.role, LIMITS.role) };
    return draft.display_name || draft.role ? draft : null;
  } catch {
    return null;
  }
}

export function dropDraft() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}
