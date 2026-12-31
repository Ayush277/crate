import { deflateSync, inflateSync } from "fflate";

/**
 * Share by link, with no server: the file is compressed into the link's #fragment. Browsers never
 * send the fragment to the website's server, and Crate's analytics send the path only, so the file
 * goes wherever the link goes and nowhere else. Anyone with the link can open the file.
 *
 * Link: <site>/app/shared/#v1.<base64url of deflate( u16 name length · name · bytes )>
 */

export const SITE_URL = "https://cratefiles.vercel.app";

/** Longest link Crate makes: under Chrome's 2 MB address limit. */
export const MAX_LINK_CHARS = 1_900_000;
/** Links longer than this may be cut by chat apps and email; they still work pasted into a browser. */
export const LONG_LINK_CHARS = 8_000;

export class ShareError extends Error {}

/** Links that let people change the file (lib/live/edit-links.ts). */
export const EDIT_PREFIX = "e1.";
export const isEditLink = (fragment: string) => fragment.startsWith(EDIT_PREFIX);

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The name and bytes, compressed: what a link (or a short link's stored copy) carries. */
export function packShare(name: string, bytes: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(name.slice(0, 200));
  const raw = new Uint8Array(2 + nameBytes.length + bytes.length);
  raw[0] = nameBytes.length >> 8;
  raw[1] = nameBytes.length & 255;
  raw.set(nameBytes, 2);
  raw.set(bytes, 2 + nameBytes.length);
  return deflateSync(raw, { level: 9 });
}

/** The part after "#": the name and bytes, compressed. */
export function encodeShare(name: string, bytes: Uint8Array): string {
  return `v1.${toBase64Url(packShare(name, bytes))}`;
}

export function unpackShare(packed: Uint8Array): { name: string; bytes: Uint8Array } {
  let raw: Uint8Array;
  try {
    raw = inflateSync(packed);
  } catch {
    throw new ShareError("This link is incomplete. It may have been cut short when it was sent; ask for it again, or for the file itself.");
  }
  const len = ((raw[0] ?? 0) << 8) | (raw[1] ?? 0);
  if (raw.length < 2 + len) throw new ShareError("This link is incomplete.");
  const name = new TextDecoder().decode(raw.subarray(2, 2 + len)).replace(/[/\\]/g, "_") || "Shared file";
  return { name, bytes: raw.slice(2 + len) };
}

export { toBase64Url, fromBase64Url };

export function decodeShare(fragment: string): { name: string; bytes: Uint8Array } {
  const text = fragment.replace(/^#/, "").trim();
  if (!text.startsWith("v1.")) throw new ShareError("This isn't a Crate share link, or it was made by a newer version of Crate.");
  let packed: Uint8Array;
  try {
    packed = fromBase64Url(text.slice(3));
  } catch {
    throw new ShareError("This link is incomplete. It may have been cut short when it was sent; ask for it again, or for the file itself.");
  }
  return unpackShare(packed);
}

/** The full link, on the website (the Mac app's own address can't be opened by others). */
export function shareLink(fragment: string, origin: string | null): string {
  const base = origin && /^https?:\/\//.test(origin) ? origin : SITE_URL;
  return `${base}/app/shared/#${fragment}`;
}
