import type { SupabaseClient } from "@supabase/supabase-js";
import { accountConfig } from "./config";
import { fromBase64Url, ShareError, toBase64Url, unpackShare } from "@/lib/share";
import { seal, STORED_PREFIX, unseal, type ShareOptions } from "@/lib/share-seal";

/**
 * Stored share links (decision 0073). The file is packed and encrypted in the browser under a fresh
 * key (lib/share-seal.ts), and only the encrypted bytes go to the `shares` storage bucket. The link
 * carries the id and the key after "#", which browsers never send to a server: the account service
 * holds bytes it can't read.
 *
 * Link: <site>/app/shared/#s2.<16-char id>.<22-char key>   (s1. links, made before passwords and
 * end dates, still open)
 */

export const SHORT_PREFIX = "s1.";
/** Short links carry files up to this size (the bucket enforces it too). */
export const SHORT_MAX_BYTES = 10 * 1024 * 1024;
const BUCKET = "shares";
const ID = /^[A-Za-z0-9_-]{16}$/;
const KEY = /^[A-Za-z0-9_-]{22}$/;

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const aesKey = (raw: Uint8Array<ArrayBuffer>, use: KeyUsage) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, [use]);

export async function createShortLink(sb: SupabaseClient, name: string, bytes: Uint8Array, options: ShareOptions): Promise<{ id: string; fragment: string }> {
  const { key, body } = await seal(name, bytes, options);
  if (body.length > SHORT_MAX_BYTES) throw new ShareError("Links carry files up to 10 MB once compressed. Send the file itself instead.");
  const id = toBase64Url(random(12));
  const { error } = await sb.storage.from(BUCKET).upload(id, body.buffer, { contentType: "application/octet-stream", upsert: false });
  // The storage's own rule says no once someone has 100 MB or 200 files of links.
  if (error && /row-level security/i.test(error.message)) throw new ShareError("Your links have reached the most one account can keep: 100 MB, or 200 links. Delete some you no longer need, or send the file itself.");
  if (error) throw new ShareError("The link couldn't be made. Check the connection and try again.");
  return { id, fragment: `${STORED_PREFIX}${id}.${key}` };
}

export const isStoredLink = (fragment: string) => fragment.startsWith(SHORT_PREFIX) || fragment.startsWith(STORED_PREFIX);

export async function openShortLink(fragment: string, password?: string): Promise<{ name: string; bytes: Uint8Array; expires?: number | null }> {
  const [id, key] = fragment.slice(SHORT_PREFIX.length).split(".");
  if (!id || !key || !ID.test(id) || !KEY.test(key)) throw new ShareError("This short link is incomplete. Ask for it again.");
  if (!accountConfig) throw new ShareError("Short links open on Crate's website. Open this link in a browser.");
  const res = await fetch(`${accountConfig.url}/storage/v1/object/public/${BUCKET}/${id}`).catch(() => null);
  if (!res) throw new ShareError("Couldn't reach Crate's account service. Check the connection and try again.");
  if (res.status === 404 || res.status === 400) throw new ShareError("This link has been deleted by the person who made it, or it has expired.");
  if (!res.ok) throw new ShareError("This short link couldn't be opened right now. Try again in a moment.");
  const body = new Uint8Array(await res.arrayBuffer());
  if (fragment.startsWith(STORED_PREFIX)) return unseal(key, body, password);
  let packed: Uint8Array;
  try {
    packed = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: body.slice(0, 12) }, await aesKey(fromBase64Url(key) as Uint8Array<ArrayBuffer>, "decrypt"), body.slice(12)));
  } catch {
    throw new ShareError("This short link's key doesn't match its file. Ask for the link again.");
  }
  return unpackShare(packed);
}

export async function deleteShortLink(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.storage.from(BUCKET).remove([id]);
  if (error) throw new ShareError("The short link couldn't be deleted. Try again.");
}

/* Short links made in this browser, so they can be deleted later. */
const MINE = "crate.short-links";
export interface MyShortLink {
  id: string;
  fileId: string;
  link: string;
  at: number;
  expires?: number | null;
  password?: boolean;
}
/** Removes the stored copies behind links that have passed their end date. */
export async function clearExpiredLinks(sb: SupabaseClient, now = Date.now()): Promise<void> {
  for (const l of myShortLinks()) {
    if (!l.expires || l.expires > now) continue;
    await deleteShortLink(sb, l.id)
      .then(() => forgetShortLink(l.id))
      .catch(() => {});
  }
}
export function myShortLinks(): MyShortLink[] {
  try {
    const v = JSON.parse(localStorage.getItem(MINE) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as MyShortLink[]).filter((x) => typeof x?.id === "string" && typeof x.link === "string") : [];
  } catch {
    return [];
  }
}
export function rememberShortLink(l: MyShortLink): void {
  try {
    localStorage.setItem(MINE, JSON.stringify([l, ...myShortLinks().filter((x) => x.id !== l.id)].slice(0, 200)));
  } catch {
    /* not remembered */
  }
}
export function forgetShortLink(id: string): void {
  try {
    localStorage.setItem(MINE, JSON.stringify(myShortLinks().filter((x) => x.id !== id)));
  } catch {
    /* ignore */
  }
}
