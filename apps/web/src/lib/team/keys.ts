/**
 * Who someone is in a team, without an account anywhere: two key pairs made on their own device.
 * One opens what was locked for them, the other signs what they decide. Their id is a fingerprint of
 * both public halves, so nobody can put other keys under someone's name.
 */
import { z } from "zod";
import { fromB64, normaliseRelay, ROOM_ID, toB64, type Invite } from "@/lib/live/keys";

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
const DSA = { name: "ECDSA", namedCurve: "P-256" } as const;

/** What others see of someone: the public halves. */
export const pubSchema = z.object({ box: z.string().max(200), sign: z.string().max(200) });
export type Pub = z.infer<typeof pubSchema>;

export const identitySchema = z.object({ id: z.string(), pub: pubSchema, box: z.string(), sign: z.string() });
export type Identity = z.infer<typeof identitySchema>;

export async function idOf(pub: Pub): Promise<string> {
  return toB64(new Uint8Array(await subtle().digest("SHA-256", enc.encode(`${pub.box}.${pub.sign}`)))).slice(0, 22);
}

export async function newIdentity(): Promise<Identity> {
  const [b, s] = await Promise.all([subtle().generateKey(EC, true, ["deriveBits"]), subtle().generateKey(DSA, true, ["sign", "verify"])]);
  const raw = async (k: CryptoKey) => toB64(new Uint8Array(await subtle().exportKey("raw", k)));
  const pkcs8 = async (k: CryptoKey) => toB64(new Uint8Array(await subtle().exportKey("pkcs8", k)));
  const pub = { box: await raw(b.publicKey), sign: await raw(s.publicKey) };
  return { id: await idOf(pub), pub, box: await pkcs8(b.privateKey), sign: await pkcs8(s.privateKey) };
}

/** The key two people share, for one purpose. Only those two can work it out. */
async function between(me: Identity, other: Pub, about: string): Promise<CryptoKey> {
  const priv = await subtle().importKey("pkcs8", fromB64(me.box), EC, false, ["deriveBits"]);
  const pub = await subtle().importKey("raw", fromB64(other.box), EC, false, []);
  const base = await subtle().importKey("raw", await subtle().deriveBits({ name: "ECDH", public: pub }, priv, 256), "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode(`crate team ${about}`) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function lockFor(me: Identity, to: Pub, about: string, value: unknown): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, await between(me, to, about), enc.encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + box.length);
  out.set(iv);
  out.set(box, 12);
  return toB64(out);
}

/** Opens what `from` locked for me. Null when it wasn't theirs, wasn't for me, or was changed. */
export async function openFrom(me: Identity, from: Pub, about: string, box: string): Promise<unknown> {
  try {
    const b = fromB64(box);
    return JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, await between(me, from, about), b.subarray(12)))) as unknown;
  } catch {
    return null;
  }
}

export async function signAs(me: Identity, words: string): Promise<string> {
  const k = await subtle().importKey("pkcs8", fromB64(me.sign), DSA, false, ["sign"]);
  return toB64(new Uint8Array(await subtle().sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(words))));
}
export async function signedBy(pub: Pub, words: string, sig: string): Promise<boolean> {
  try {
    const k = await subtle().importKey("raw", fromB64(pub.sign), DSA, false, ["verify"]);
    return await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sig), enc.encode(words));
  } catch {
    return false;
  }
}

/* ---------- the invite link ---------- */

export const roomSchema = z.object({ relay: z.string(), room: z.string().regex(ROOM_ID), key: z.string(), sign: z.string() });
export type TeamRoom = z.infer<typeof roomSchema>;

/** Everything after the #, which browsers never send anywhere. It names the owner, so nobody else can move the team. */
export const teamLink = (origin: string, r: TeamRoom, owner: string): string => `${origin}/app/team/#${["t1", toB64(enc.encode(r.relay)), r.room, r.key, r.sign, owner].join(".")}`;

export function readTeamLink(text: string): { room: TeamRoom; owner: string } | null {
  const p = text.trim().replace(/^.*#/, "").split(".");
  if (p[0] !== "t1" || p.length !== 6) return null;
  try {
    const relay = normaliseRelay(new TextDecoder().decode(fromB64(p[1]!)));
    if (!relay || !ROOM_ID.test(p[2]!) || fromB64(p[3]!).length !== 32 || !ROOM_ID.test(p[5]!)) return null;
    return { room: { relay, room: p[2]!, key: p[3]!, sign: p[4]! }, owner: p[5]! };
  } catch {
    return null;
  }
}

/** The public half of a room's edit key, so anyone in the team can put the room back on a relay that restarted. */
export async function verifyKey(inv: Pick<Invite, "sign">): Promise<JsonWebKey> {
  const k = await subtle().importKey("pkcs8", fromB64(inv.sign!), DSA, true, ["sign"]);
  const j = await subtle().exportKey("jwk", k);
  return { kty: "EC", crv: "P-256", x: j.x!, y: j.y! };
}
