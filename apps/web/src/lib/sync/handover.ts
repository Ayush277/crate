import { SITE_URL } from "@/lib/seo";

/**
 * Connecting Google Drive from the Mac app. Google only answers a page on Crate's website, and only in
 * the person's own browser, so the answer has to travel from there back to the app in a link. Any app
 * could claim that kind of link, so the answer is sealed first: the app window that asks makes a key
 * pair, sends the public half along as Google's `state`, and is the only one that can open the reply.
 */
export const MAC_DRIVE_RETURN = `${SITE_URL}/drive-auth/`;
const LINK = "io.github.ayush277.crate://drive?data="; // also in apps/desktop/src-tauri (signin.rs)
const MARK = "mac.";
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const POINT = 65; // an uncompressed P-256 public key
const IV = 12;

export interface DriveAnswer {
  access?: string;
  expiresIn?: number;
  /** Instead of access: Google's code, to be traded for access that lasts (see keep.ts). */
  code?: string;
  error?: string;
}

type Bytes = Uint8Array<ArrayBuffer>;

function b64(b: Bytes): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64(s: string): Bytes {
  const raw = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function sharedKey(own: CryptoKey, other: Bytes, use: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const theirs = await crypto.subtle.importKey("raw", other, CURVE, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, own, 256);
  const base = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode("crate drive handover 1") }, base, { name: "AES-GCM", length: 256 }, false, [use]);
}

/** The app's side: a `state` to send to Google, and what opens the reply to it. Null when a reply is for someone else. */
export async function askFromMac(): Promise<{ state: string; open: (data: string) => Promise<DriveAnswer | null> }> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {
    state: MARK + b64(pub),
    open: async (data) => {
      try {
        const all = unb64(data);
        const key = await sharedKey(pair.privateKey, all.slice(0, POINT), "decrypt");
        const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(POINT, POINT + IV) }, key, all.slice(POINT + IV));
        return JSON.parse(new TextDecoder().decode(text)) as DriveAnswer;
      } catch {
        return null;
      }
    },
  };
}

/** Whether Google's answer belongs to the Mac app rather than a browser window. */
export const isForMac = (state: string): boolean => state.startsWith(MARK);

/** The website's side: the link that opens the Mac app with the sealed answer. */
export async function driveLinkForMac(state: string, answer: DriveAnswer): Promise<string> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ["deriveBits"]);
  const key = await sharedKey(pair.privateKey, unb64(state.slice(MARK.length)), "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(answer))));
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const all = new Uint8Array(POINT + IV + sealed.length);
  all.set(pub, 0);
  all.set(iv, POINT);
  all.set(sealed, POINT + IV);
  return LINK + b64(all);
}
