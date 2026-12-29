import type { SupabaseClient, User } from "@supabase/supabase-js";
import { accountConfig } from "./config";
import { FEEDBACK_SELECT, FeedbackRow, FeedbackSummary, type FeedbackDraft } from "./feedback";
import { AVATAR_TYPES, checkAvatar, isAvatarUrl, Profile, trimEdit, type ProfileEdit } from "./profile";

/** Readable messages for what the service sends back; the raw text stays in the console. */
export class AccountError extends Error {}

function fail(what: string, e: unknown): never {
  console.warn(what, e);
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";
  if (/fetch|network|Failed to/i.test(msg)) throw new AccountError(`${what}: Crate couldn't reach the account service. Check your connection and try again.`);
  if (/row-level security|permission/i.test(msg)) throw new AccountError(`${what}: that isn't allowed for this account.`);
  throw new AccountError(`${what}. Try again in a moment.`);
}

export const googlePicture = (user: User | null): string | null => {
  const m = user?.user_metadata as Record<string, unknown> | undefined;
  const pic = m?.avatar_url ?? m?.picture;
  return isAvatarUrl(pic, null) ? pic : null;
};

export async function loadProfile(sb: SupabaseClient, user: User): Promise<Profile> {
  const { data, error } = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (error) fail("Couldn't load your profile", error);
  if (data) return Profile.parse(data);
  // The sign-up trigger normally makes it; if it didn't, start one now.
  const name = String((user.user_metadata as Record<string, unknown>)?.full_name ?? "").slice(0, 60);
  const made = await sb.from("profiles").insert({ id: user.id, display_name: name, avatar_url: googlePicture(user) }).select("*").single();
  if (made.error) fail("Couldn't create your profile", made.error);
  return Profile.parse(made.data);
}

export async function isAdmin(sb: SupabaseClient): Promise<boolean> {
  const { data, error } = await sb.rpc("is_admin");
  return !error && data === true;
}

export async function saveProfile(sb: SupabaseClient, id: string, edit: ProfileEdit): Promise<Profile> {
  const { data, error } = await sb.from("profiles").update(trimEdit(edit)).eq("id", id).select("*").single();
  if (error) fail("Couldn't save your profile", error);
  return Profile.parse(data);
}

export async function setAvatarUrl(sb: SupabaseClient, id: string, url: string | null): Promise<Profile> {
  const { data, error } = await sb.from("profiles").update({ avatar_url: url }).eq("id", id).select("*").single();
  if (error) fail("Couldn't change your picture", error);
  return Profile.parse(data);
}

/** Uploads a still or animated picture into the person's own folder, then removes older ones. */
export async function uploadAvatar(sb: SupabaseClient, id: string, file: Blob): Promise<Profile> {
  const check = await checkAvatar(file);
  if (!check.ok) throw new AccountError(check.reason);
  const path = `${id}/${Date.now()}.${AVATAR_TYPES[check.type]}`;
  const bucket = sb.storage.from("avatars");
  const up = await bucket.upload(path, await file.arrayBuffer(), { contentType: check.type, upsert: false, cacheControl: "3600" });
  if (up.error) fail("Couldn't upload your picture", up.error);
  const url = bucket.getPublicUrl(path).data.publicUrl;
  if (!isAvatarUrl(url, accountConfig?.host ?? null)) throw new AccountError("The account service gave an unexpected picture address.");
  const profile = await setAvatarUrl(sb, id, url);
  await removeAvatars(sb, id, path);
  return profile;
}

/** Deletes the person's stored pictures, except `keep`. */
export async function removeAvatars(sb: SupabaseClient, id: string, keep?: string): Promise<void> {
  const bucket = sb.storage.from("avatars");
  const { data } = await bucket.list(id, { limit: 100 });
  const old = (data ?? []).map((o) => `${id}/${o.name}`).filter((p) => p !== keep);
  if (old.length) await bucket.remove(old);
}

/** Deletes every short-link file the person made (storage rules list only their own). */
export async function removeShortLinks(sb: SupabaseClient): Promise<void> {
  const bucket = sb.storage.from("shares");
  const { data } = await bucket.list("", { limit: 1000 });
  const names = (data ?? []).map((o) => o.name).filter((n) => /^[A-Za-z0-9_-]{16}$/.test(n));
  if (names.length) await bucket.remove(names);
}

/** When people joined, the newest first, and how many there are. Only dates: no names, no emails. */
export async function listJoined(sb: SupabaseClient): Promise<{ total: number; joined: { id: string; at: string }[] }> {
  const { data, count, error } = await sb.from("profiles").select("id, created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(1000);
  if (error) fail("Couldn't load who has joined", error);
  const joined = (data ?? []).flatMap((r) => (typeof r.id === "string" && typeof r.created_at === "string" ? [{ id: r.id, at: r.created_at }] : []));
  return { total: count ?? joined.length, joined };
}

export async function deleteAccount(sb: SupabaseClient, id: string): Promise<void> {
  await removeAvatars(sb, id);
  await removeShortLinks(sb);
  const { error } = await sb.rpc("delete_my_account");
  if (error) fail("Couldn't delete your account", error);
  await sb.auth.signOut();
}

// ---------------------------------------------------------------------------------------------
// Feedback

const rows = (data: unknown): FeedbackRow[] =>
  (Array.isArray(data) ? data : []).flatMap((r) => {
    const p = FeedbackRow.safeParse(r);
    return p.success ? [p.data] : [];
  });

export async function listFeedback(sb: SupabaseClient, opts: { limit?: number; includeHidden?: boolean } = {}): Promise<FeedbackRow[]> {
  let q = sb.from("feedback").select(FEEDBACK_SELECT).order("created_at", { ascending: false }).limit(opts.limit ?? 60);
  if (!opts.includeHidden) q = q.eq("hidden", false);
  const { data, error } = await q;
  if (error) fail("Couldn't load feedback", error);
  return rows(data);
}

export async function feedbackSummary(sb: SupabaseClient): Promise<FeedbackSummary> {
  const { data, error } = await sb.rpc("feedback_summary");
  if (error) fail("Couldn't load feedback", error);
  return FeedbackSummary.parse(data);
}

export async function myFeedback(sb: SupabaseClient, id: string): Promise<FeedbackRow | null> {
  const { data, error } = await sb.from("feedback").select(FEEDBACK_SELECT).eq("user_id", id).maybeSingle();
  if (error) fail("Couldn't load your feedback", error);
  return data ? (rows([data])[0] ?? null) : null;
}

export async function saveFeedback(sb: SupabaseClient, id: string, d: FeedbackDraft): Promise<void> {
  const { error } = await sb
    .from("feedback")
    .upsert({ user_id: id, stars: d.stars, features: d.features, comment: d.comment.trim() }, { onConflict: "user_id" });
  if (error) fail("Couldn't send your feedback", error);
}

export async function setFeedbackHidden(sb: SupabaseClient, feedbackId: number, hidden: boolean): Promise<void> {
  const { error } = await sb.from("feedback").update({ hidden }).eq("id", feedbackId);
  if (error) fail(hidden ? "Couldn't hide that feedback" : "Couldn't show that feedback", error);
}

export async function deleteFeedback(sb: SupabaseClient, feedbackId: number): Promise<void> {
  const { error } = await sb.from("feedback").delete().eq("id", feedbackId);
  if (error) fail("Couldn't delete that feedback", error);
}
