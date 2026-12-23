/**
 * The link behind "Phone to computer" and "Collect files", and the secrets it makes.
 *
 * The receiving side (the host) has an ECDH key pair and puts its public half in the link's #fragment,
 * which browsers never send to any server. Each sender (a guest) makes a pair of its own, and the two
 * agree on a key nobody else can work out: not the relay between them, and not other people holding the
 * same link. The relay only passes on what it's given and keeps none of the files.
 */
import { fromB64, normaliseRelay, ROOM_ID, toB64 } from "@/lib/live/keys";
import { SITE_URL } from "@/lib/seo";

export type SendMode = "pair" | "collect";

export interface SendLink {
  mode: SendMode;
  relay: string;
  room: string;
  /** The host's public key, 65 bytes. */
  host: Uint8Array<ArrayBuffer>;
}

export type Bytes = Uint8Array<ArrayBuffer>;
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
export const PUB = 65;
export const ID = 8;

export function joined(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** `origin` is this page's address; the Mac app's own can't be opened anywhere else. */
export function sendLink(l: SendLink, origin: string | null): string {
  const base = origin && /^https?:\/\//.test(origin) ? origin : SITE_URL;
  return `${base}/send/#s1.${l.mode === "pair" ? "p" : "c"}.${toB64(enc.encode(l.relay))}.${l.room}.${toB64(l.host)}`;
}

export function parseSendLink(hash: string): SendLink | null {
  const [v, mode, relay64, room, host64, ...rest] = hash.replace(/^#/, "").split(".");
  if (v !== "s1" || rest.length || (mode !== "p" && mode !== "c") || !relay64 || !room || !host64) return null;
  try {
    const relay = normaliseRelay(new TextDecoder().decode(fromB64(relay64)));
    const host = fromB64(host64);
    if (!relay || !ROOM_ID.test(room) || host.length !== PUB || host[0] !== 4) return null;
    return { mode: mode === "p" ? "pair" : "collect", relay, room, host };
  } catch {
    return null;
  }
}

export interface Keys {
  priv: CryptoKey;
  pub: Bytes;
}
export async function makeKeys(extractable = false): Promise<Keys> {
  const pair = await subtle().generateKey(CURVE, extractable, ["deriveBits"]);
  return { priv: pair.privateKey, pub: new Uint8Array(await subtle().exportKey("raw", pair.publicKey)) };
}
/** For a collecting link, which has to work again after Crate is closed and opened. */
export const packKey = (k: Keys) => subtle().exportKey("jwk", k.priv);
export const unpackKey = (jwk: JsonWebKey) => subtle().importKey("jwk", jwk, CURVE, false, ["deriveBits"]);

/** How a guest is addressed on the relay: the start of its public key's hash. */
export const guestId = async (pub: Bytes): Promise<Bytes> => new Uint8Array(await subtle().digest("SHA-256", pub)).slice(0, ID);

/** What one side uses to seal to, and open from, the other. Each direction has its own key. */
export class Seal {
  private constructor(
    private readonly out: CryptoKey,
    private readonly back: CryptoKey,
  ) {}

  static async between(mine: CryptoKey, theirs: Bytes, room: string, side: "host" | "guest"): Promise<Seal> {
    const other = await subtle().importKey("raw", theirs, CURVE, false, []);
    const shared = await subtle().importKey("raw", await subtle().deriveBits({ name: "ECDH", public: other }, mine, 256), "HKDF", false, ["deriveKey"]);
    const way = (info: string) => subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(room), info: enc.encode(`crate-send:${info}`) }, shared, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const [toHost, toGuest] = await Promise.all([way("to-host"), way("to-guest")]);
    return side === "host" ? new Seal(toGuest, toHost) : new Seal(toHost, toGuest);
  }

  async close(plain: Bytes): Promise<Bytes> {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    return joined(iv, new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, this.out, plain)));
  }
  /** Null for anything not sealed by the other side with this pair of keys. */
  async open(box: Bytes): Promise<Bytes | null> {
    try {
      return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: box.subarray(0, 12) }, this.back, box.subarray(12)));
    } catch {
      return null;
    }
  }
}
