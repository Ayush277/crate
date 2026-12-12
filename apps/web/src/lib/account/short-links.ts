import type { SupabaseClient } from "@supabase/supabase-js";
import { accountConfig } from "./config";
import { fromBase64Url, packShare, ShareError, toBase64Url, unpackShare } from "@/lib/share";

/**
 * Short share links (decision 0073). The file is packed as for a normal link, encrypted in the
 * browser with AES-GCM under a fresh key, and the encrypted bytes go to the `shares` storage
 * bucket. The link carries the id and the key after "#", which browsers never send to a server:
 * the account service holds bytes it can't read, and anyone with the link can open the file.
 *
 * Link: <site>/app/shared/#s1.<16-char id>.<22-char key>
 */

export const SHORT_PREFIX = "s1.";
/** Short links carry files up to this size (the bucket enforces it too). */
export const SHORT_MAX_BYTES = 10 * 1024 * 1024;
const BUCKET = "shares";
const ID = /^[A-Za-z0-9_-]{16}$/;
const KEY = /^[A-Za-z0-9_-]{22}$/;

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const aesKey = (raw: Uint8Array<ArrayBuffer>, use: KeyUsage) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, [use]);

export async function createShortLink(sb: SupabaseClient, name: string, bytes: Uint8Array): Promise<{ id: string; fragment: string }> {
  const packed = packShare(name, bytes);
  if (packed.length > SHORT_MAX_BYTES) throw new ShareError("Short links carry files up to 10 MB once compressed. Send the file itself instead.");
  const id = toBase64Url(random(12));
  const keyBytes = random(16);
  const iv = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(keyBytes, "encrypt"), packed as Uint8Array<ArrayBuffer>));
  const body = new Uint8Array(12 + sealed.length);
  body.set(iv, 0);
  body.set(sealed, 12);
  const { error } = await sb.storage.from(BUCKET).upload(id, body.buffer, { contentType: "application/octet-stream", upsert: false });
  if (error) throw new ShareError("The short link couldn't be made. Try again, or use the long link.");
  return { id, fragment: `${SHORT_PREFIX}${id}.${toBase64Url(keyBytes)}` };
}

export async function openShortLink(fragment: string): Promise<{ name: string; bytes: Uint8Array }> {
  const [id, key] = fragment.slice(SHORT_PREFIX.length).split(".");
  if (!id || !key || !ID.test(id) || !KEY.test(key)) throw new ShareError("This short link is incomplete. Ask for it again.");
  if (!accountConfig) throw new ShareError("Short links open on Crate's website. Open this link in a browser.");
  const res = await fetch(`${accountConfig.url}/storage/v1/object/public/${BUCKET}/${id}`).catch(() => null);
  if (!res) throw new ShareError("Couldn't reach Crate's account service. Check the connection and try again.");
  if (res.status === 404 || res.status === 400) throw new ShareError("This short link has been deleted by the person who made it.");
  if (!res.ok) throw new ShareError("This short link couldn't be opened right now. Try again in a moment.");
  const body = new Uint8Array(await res.arrayBuffer());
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
