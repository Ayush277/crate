import { SITE_URL } from "@/lib/seo";

/**
 * Signing in to the Mac app happens in the person's own browser. Google returns to this page on
 * Crate's website, which hands the one-time code to the app through its own link type. Only the app
 * window that started can use the code: it holds the matching secret (PKCE).
 */
export const MAC_RETURN = `${SITE_URL}/mac-sign-in/`;
const SCHEME = "io.github.ayush277.crate"; // also in apps/desktop/src-tauri (Info.plist, signin.rs)

/** The link that opens the Mac app, from the address Google came back to. Null: there's nothing to hand over. */
export function macAppLink(search: string, hash = ""): { link: string; ok: boolean } | null {
  const q = new URLSearchParams(search);
  const code = q.get("code");
  if (code && /^[A-Za-z0-9_-]{8,200}$/.test(code)) return { link: `${SCHEME}://auth?code=${code}`, ok: true };
  if (q.has("error") || new URLSearchParams(hash.replace(/^#/, "")).has("error")) return { link: `${SCHEME}://auth?error=1`, ok: false };
  return null;
}
