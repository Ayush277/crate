import { fromBase64Url, packShare, ShareError, toBase64Url, unpackShare } from "./share";

/**
 * The lock around a shared file that has a password or an end date (and around every stored link
 * since December 2026). Everything happens in the browser with WebCrypto.
 *
 *   body = header · iv(12) · AES-GCM( packed file )
 *   header = version(1)=2 · flags(1) · expires(8, ms, 0 = never) · salt(16)
 *
 * The header is authenticated, so changing the date breaks the file. The key is in the link; with a
 * password, the key is SHA-256( link key · PBKDF2(password, salt) ), so opening needs both the link
 * and the password, and neither is ever stored.
 *
 * The end date is checked by Crate when the link opens, so it keeps honest people out; it can't make
 * someone forget a file they already saved.
 */

const HEADER = 26;
const PASSWORD = 1;
export const PBKDF2_ROUNDS = 600_000;
export const EMBED_PREFIX = "v2.";
export const STORED_PREFIX = "s2.";

export interface ShareOptions {
  /** When the link stops opening, in ms, or null for never. */
  expires: number | null;
  /** Empty for no password. */
  password: string;
}

/** The link is fine but needs its password (asked again after a wrong one). */
export class PasswordNeeded extends ShareError {
  constructor(readonly wrong: boolean) {
    super(wrong ? "That password doesn't open this file." : "This file needs a password.");
  }
}

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function keyFor(linkKey: Uint8Array, password: string, salt: Uint8Array, use: KeyUsage): Promise<CryptoKey> {
  let raw = linkKey as Uint8Array<ArrayBuffer>;
  if (password) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as Uint8Array<ArrayBuffer>, iterations: PBKDF2_ROUNDS }, base, 256));
    const both = new Uint8Array(linkKey.length + bits.length);
    both.set(linkKey);
    both.set(bits, linkKey.length);
    raw = new Uint8Array(await crypto.subtle.digest("SHA-256", both));
  }
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [use]);
}

export async function seal(name: string, bytes: Uint8Array, options: ShareOptions): Promise<{ key: string; body: Uint8Array<ArrayBuffer> }> {
  const packed = packShare(name, bytes) as Uint8Array<ArrayBuffer>;
  const header = new Uint8Array(HEADER);
  header[0] = 2;
  header[1] = options.password ? PASSWORD : 0;
  new DataView(header.buffer).setBigUint64(2, BigInt(options.expires ?? 0));
  header.set(random(16), 10);
  const linkKey = random(16);
  const iv = random(12);
  const key = await keyFor(linkKey, options.password, header.subarray(10), "encrypt");
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: header }, key, packed));
  const body = new Uint8Array(HEADER + 12 + sealed.length);
  body.set(header);
  body.set(iv, HEADER);
  body.set(sealed, HEADER + 12);
  return { key: toBase64Url(linkKey), body };
}

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export async function unseal(key: string, body: Uint8Array, password = "", now = Date.now()): Promise<{ name: string; bytes: Uint8Array; expires: number | null }> {
  if (body.length < HEADER + 12 + 16 || body[0] !== 2) throw new ShareError("This link is incomplete, or it was made by a newer version of Crate.");
  const header = body.slice(0, HEADER);
  const expires = Number(new DataView(header.buffer).getBigUint64(2)) || null;
  if (expires && now > expires) throw new ShareError(`This link expired on ${dateFmt.format(expires)}. Ask for a new one.`);
  const locked = (header[1]! & PASSWORD) !== 0;
  if (locked && !password) throw new PasswordNeeded(false);
  let packed: Uint8Array;
  try {
    const aes = await keyFor(fromBase64Url(key), locked ? password : "", header.subarray(10), "decrypt");
    packed = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: body.slice(HEADER, HEADER + 12), additionalData: header }, aes, body.slice(HEADER + 12)));
  } catch {
    if (locked) throw new PasswordNeeded(true);
    throw new ShareError("This link's key doesn't match its file. Ask for the link again.");
  }
  return { ...unpackShare(packed), expires };
}

/** The part after "#" of a link that carries the locked file inside itself. */
export async function sealIntoLink(name: string, bytes: Uint8Array, options: ShareOptions): Promise<string> {
  const { key, body } = await seal(name, bytes, options);
  return `${EMBED_PREFIX}${key}.${toBase64Url(body)}`;
}

export async function openSealedLink(fragment: string, password?: string) {
  const [key, text] = fragment.slice(EMBED_PREFIX.length).split(".");
  let body: Uint8Array;
  try {
    if (!key || !text) throw new Error();
    body = fromBase64Url(text);
  } catch {
    throw new ShareError("This link is incomplete. It may have been cut short when it was sent; ask for it again, or for the file itself.");
  }
  return unseal(key, body, password);
}
