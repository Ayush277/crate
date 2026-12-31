/**
 * Keys and invite links for live files (decision 0069).
 *
 * Each live file has a random room id, an AES-GCM key that encrypts everything sent to the relay,
 * and an ECDSA key pair: the private half signs edits, the relay checks them with the public half.
 * Edit links carry the encryption key and the signing key; view links only the encryption key.
 * Both sit in the link's #fragment, which browsers never send to any server.
 */

import { deflateSync, inflateSync } from "fflate";

export type Role = "owner" | "editor" | "viewer";

export interface Invite {
  /** ws:// or wss:// address of the relay. */
  relay: string;
  room: string;
  /** AES-GCM key, base64url. */
  key: string;
  /** ECDSA P-256 private key (PKCS #8), base64url. Only in edit links. */
  sign?: string;
  /**
   * An Edit link (lib/live/edit-links.ts): changes are kept by the account service instead of passed
   * on by a relay. Then `relay` is empty, and `sign` is the link's edit code instead of a key.
   */
  via?: "link";
}

export const LIVE_KINDS = ["doc", "md", "txt", "word", "sheet", "pdf"] as const;
export type LiveKindName = (typeof LIVE_KINDS)[number];

export interface Meta {
  name: string;
  /**
   * What the shared document holds: rich text (a Crate document, or a Word file saved back as
   * Word), Markdown, plain text or code, a spreadsheet, or a PDF with its marks.
   */
  kind: LiveKindName;
}

const subtle = () => globalThis.crypto.subtle;

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const enc = new TextEncoder();

function concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** Must match the relay's signedBytes. */
export function signedBytes(kind: "update" | "compact", data: Uint8Array, epoch = 0, upto = 0): Uint8Array<ArrayBuffer> {
  return kind === "update" ? concat(enc.encode("update:"), data) : concat(enc.encode(`compact:${epoch}:${upto}:`), data);
}

export const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;

/** A relay address people can type: ws(s)://host[:port][/path], with https:// and http:// accepted and turned into wss:// and ws://. */
export function normaliseRelay(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = (/^(localhost|127\.0\.0\.1)(:|$)/.test(s) ? "ws://" : "wss://") + s;
  s = s.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
  try {
    const u = new URL(s);
    if (u.protocol !== "ws:" && u.protocol !== "wss:") return null;
    if (u.username || u.password || u.search || u.hash) return null;
    // Plain ws:// only to this computer: anything else would travel unencrypted at the transport level.
    if (u.protocol === "ws:" && !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return null;
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function inviteLink(origin: string, inv: Invite, role: "edit" | "view"): string {
  const parts = ["v1", toB64(enc.encode(inv.relay)), inv.room, inv.key];
  if (role === "edit" && inv.sign) parts.push(inv.sign);
  return `${origin}/app/live/#${parts.join(".")}`;
}

export function parseInvite(hash: string): Invite | null {
  const parts = hash.replace(/^#/, "").split(".");
  if (parts[0] !== "v1" || parts.length < 4 || parts.length > 5) return null;
  try {
    const relay = normaliseRelay(new TextDecoder().decode(fromB64(parts[1]!)));
    const [room, key, sign] = [parts[2]!, parts[3]!, parts[4]];
    if (!relay || !ROOM_ID.test(room) || fromB64(key).length !== 32) return null;
    return sign ? { relay, room, key, sign } : { relay, room, key };
  } catch {
    return null;
  }
}

/** The public half of a room's edit key, for putting the room back on a relay that restarted. */
export async function verifyKey(inv: Pick<Invite, "sign">): Promise<JsonWebKey> {
  const k = await subtle().importKey("pkcs8", fromB64(inv.sign!), { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const j = await subtle().exportKey("jwk", k);
  return { kty: "EC", crv: "P-256", x: j.x!, y: j.y! };
}

export async function sha256(text: string): Promise<string> {
  return toB64(new Uint8Array(await subtle().digest("SHA-256", enc.encode(text))));
}

/** A new room: its invite (with the signing key), the public key the relay checks edits with, and the owner's secret for closing it. */
export async function newRoom(relay: string) {
  const pair = await subtle().generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pkcs8 = new Uint8Array(await subtle().exportKey("pkcs8", pair.privateKey));
  const pub = await subtle().exportKey("jwk", pair.publicKey);
  const ownerToken = toB64(random(32));
  return {
    invite: { relay, room: toB64(random(16)).slice(0, 22), key: toB64(random(32)), sign: toB64(pkcs8) } satisfies Invite,
    verify: { kty: "EC", crv: "P-256", x: pub.x!, y: pub.y! },
    ownerToken,
    ownerHash: await sha256(ownerToken),
  };
}

/** A first byte that says whether the rest is compressed, then the rest. */
function squeeze(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const packed = bytes.length > 300 ? deflateSync(bytes) : null;
  return packed && packed.length < bytes.length ? concat(Uint8Array.of(1), packed) : concat(Uint8Array.of(0), bytes);
}
const unsqueeze = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b[0] === 1 ? inflateSync(b.subarray(1)) : b.subarray(1));

/** Encrypts, decrypts and signs for one room. */
export class RoomCrypto {
  private constructor(
    private readonly aes: CryptoKey,
    private readonly signer: CryptoKey | null,
    /** Edit links keep what's sent, so it's made smaller first. */
    private readonly small: boolean,
  ) {}

  static async from(inv: Invite): Promise<RoomCrypto> {
    const aes = await subtle().importKey("raw", fromB64(inv.key), "AES-GCM", false, ["encrypt", "decrypt"]);
    const link = inv.via === "link";
    const signer = inv.sign && !link ? await subtle().importKey("pkcs8", fromB64(inv.sign), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]) : null;
    return new RoomCrypto(aes, signer, link);
  }

  /** IV (12 bytes) followed by the ciphertext. */
  async encrypt(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
    const plain = this.small ? squeeze(bytes) : bytes;
    const iv = random(12);
    return concat(iv, new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, this.aes, plain)));
  }

  async decrypt(box: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
    const plain = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: box.subarray(0, 12) }, this.aes, box.subarray(12)));
    return this.small ? unsqueeze(plain) : plain;
  }

  async sign(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    if (this.small) return ""; // an Edit link's code goes with each request instead
    if (!this.signer) throw new Error("This link can only view.");
    return toB64(new Uint8Array(await subtle().sign({ name: "ECDSA", hash: "SHA-256" }, this.signer, bytes)));
  }

  async sealMeta(meta: Meta): Promise<string> {
    return toB64(await this.encrypt(enc.encode(JSON.stringify(meta))));
  }

  async openMeta(sealed: string): Promise<Meta | null> {
    try {
      const m = JSON.parse(new TextDecoder().decode(await this.decrypt(fromB64(sealed)))) as Partial<Meta>;
      if (typeof m.name !== "string" || !(LIVE_KINDS as readonly string[]).includes(m.kind as string)) return null;
      return { name: m.name.slice(0, 255), kind: m.kind as Meta["kind"] };
    } catch {
      return null;
    }
  }
}
