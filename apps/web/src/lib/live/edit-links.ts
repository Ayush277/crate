import type { SupabaseClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { EDIT_PREFIX, ShareError } from "@/lib/share";
import { PasswordNeeded, PBKDF2_ROUNDS } from "@/lib/share-seal";
import { EDIT_LINK_ENDED, EditLinkError, readEditLink } from "./edit-socket";
import { random, RoomCrypto, sha256, toB64, type Invite, type Meta } from "./keys";
import { keepLocalCopy } from "./provider";

/**
 * Edit links: send one, and whoever opens it can change the file, now or next week, with nobody else
 * there and no account. Everyone's changes are merged, the same way as in live editing, but instead of
 * passing through a relay they're kept by the account service, encrypted with a key that's only in the link.
 * A link lasts 7 days at most, and what was kept for it is then deleted. Everyone's own copy stays.
 *
 * Link: <site>/app/shared/#e1.<16-char id>.<22-char key>.<22-char edit code>, and ".p" when it has a password
 */
const ID = /^[A-Za-z0-9_-]{16}$/;
/** The longest a link lasts. The database holds it to this too, and then deletes what was kept for it. */
export const EDIT_LINK_DAYS = 7;
const SECRET = /^[A-Za-z0-9_-]{22}$/;

export interface EditLink {
  id: string;
  key: string;
  code: string;
  locked: boolean;
}

export function parseEditLink(fragment: string): EditLink {
  const [id, key, code, p] = fragment.trim().slice(EDIT_PREFIX.length).split(".");
  if (!id || !key || !code || !ID.test(id) || !SECRET.test(key) || !SECRET.test(code) || (p !== undefined && p !== "p")) throw new ShareError("This link is incomplete. Ask for it again.");
  return { id, key, code, locked: p === "p" };
}

/** What encrypts the file: the key in the link, and with a password, both together. */
async function fullKey(link: Pick<EditLink, "id" | "key">, password: string): Promise<string> {
  if (!password) return link.key;
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`crate-edit:${link.id}`), iterations: PBKDF2_ROUNDS }, base, 256));
  return sha256(`${link.key}.${toB64(bits)}`);
}
const inviteFor = async (link: EditLink, password: string): Promise<Invite> => ({ relay: "", room: link.id, key: await fullKey(link, password), sign: link.code, via: "link" });

/** What the account service's rules say no with, in words. */
function said(why: string): string {
  if (why === "too big") return "Edit links carry files up to about 4 MB. For a bigger one, send a View link, or edit it live.";
  if (why === "too many") return "Your Edit links have reached the most one account can keep: 50 links, or 25 MB. Stop sharing one you no longer need.";
  if (why === "full") return "Crate's free storage for Edit links is full right now. Send a View link, or edit it live.";
  if (why === "signed out") return "Sign in again to make an Edit link.";
  if (/could not find the function|does not exist|schema cache/i.test(why)) return "Edit links aren't set up on this copy of Crate yet.";
  return "The link couldn't be made. Check the connection and try again.";
}

/** Makes one from what's in the shared document, and keeps a copy here so the file opens at once. */
export async function createEditLink(sb: SupabaseClient, meta: Meta, doc: Y.Doc, options: { expires: number; password: string }): Promise<{ invite: Invite; fragment: string }> {
  const link: EditLink = { id: toB64(random(12)), key: toB64(random(16)), code: toB64(random(16)), locked: Boolean(options.password) };
  const invite = await inviteFor(link, options.password);
  const crypt = await RoomCrypto.from(invite);
  const state = new Uint8Array(Y.encodeStateAsUpdate(doc));
  const { error } = await sb.rpc("start_edit_link", {
    p_id: link.id,
    p_hash: await sha256(link.code),
    p_meta: await crypt.sealMeta(meta),
    p_expires: new Date(options.expires).toISOString(),
    p_data: toB64(await crypt.encrypt(state)),
  });
  if (error) throw new ShareError(said(error.message));
  await keepLocalCopy(link.id, state);
  return { invite, fragment: `${EDIT_PREFIX}${link.id}.${link.key}.${link.code}${link.locked ? ".p" : ""}` };
}

/** The way in to a link's file, once it's known to be there and the password, if it has one, is right. */
export async function openEditLink(link: EditLink, password = ""): Promise<{ invite: Invite; meta: Meta; ends: number | null }> {
  // Only what it's called: the changes come with the connection.
  const got = await readEditLink(link.id, -1).catch((e) => {
    throw new ShareError(e instanceof EditLinkError ? (e.why === "no accounts" ? "Edit links open on Crate's website. Open this link in a browser." : "This link couldn't be opened right now. Try again in a moment.") : "Couldn't reach Crate's storage. Check the connection and try again.");
  });
  if (!got?.meta) throw new ShareError(EDIT_LINK_ENDED);
  if (link.locked && !password) throw new PasswordNeeded(false);
  const invite = await inviteFor(link, link.locked ? password : "");
  const meta = await (await RoomCrypto.from(invite)).openMeta(got.meta);
  if (!meta) {
    if (link.locked) throw new PasswordNeeded(true);
    throw new ShareError("This link's key doesn't match its file. Ask for the link again.");
  }
  return { invite, meta, ends: got.ends ? Date.parse(got.ends) || null : null };
}

/** Stops sharing: the kept changes go, and the link no longer opens. */
export async function stopEditLink(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from("edit_links").delete().eq("id", id);
  if (error) throw new ShareError("Couldn't stop sharing. Check the connection and try again.");
}
