import { z } from "zod";

export const LIMITS = { name: 60, role: 80, organization: 80, bio: 280, website: 200 } as const;
/** Profile pictures: still or animated, up to 2 MB (the storage bucket enforces the same). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" } as const;
export type AvatarType = keyof typeof AVATAR_TYPES;

export const Profile = z.object({
  id: z.string().uuid(),
  display_name: z.string().max(LIMITS.name),
  avatar_url: z.string().max(500).nullable(),
  role: z.string().max(LIMITS.role),
  organization: z.string().max(LIMITS.organization),
  bio: z.string().max(LIMITS.bio),
  website: z.string().max(LIMITS.website),
  created_at: z.string(),
});
export type Profile = z.infer<typeof Profile>;
export type ProfileEdit = Pick<Profile, "display_name" | "role" | "organization" | "bio" | "website">;

/** The same rule as the database: pictures from this project's bucket or Google's profile pictures. */
export function isAvatarUrl(url: unknown, projectHost: string | null): url is string {
  if (typeof url !== "string" || url.length > 500) return false;
  if (/^https:\/\/lh3\.googleusercontent\.com\/[A-Za-z0-9/_=.-]+$/.test(url)) return true;
  if (!projectHost) return false;
  const esc = projectHost.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const scheme = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(projectHost) ? "https?" : "https";
  return new RegExp(`^${scheme}://${esc}/storage/v1/object/public/avatars/[0-9a-f-]{36}/[A-Za-z0-9._-]+$`).test(url);
}

/** Problems with a profile edit, by field; empty when it can be saved. */
export function profileProblems(p: ProfileEdit): Partial<Record<keyof ProfileEdit, string>> {
  const out: Partial<Record<keyof ProfileEdit, string>> = {};
  if (!p.display_name.trim()) out.display_name = "Add the name people will see.";
  else if (p.display_name.length > LIMITS.name) out.display_name = `At most ${LIMITS.name} characters.`;
  if (p.role.length > LIMITS.role) out.role = `At most ${LIMITS.role} characters.`;
  if (p.organization.length > LIMITS.organization) out.organization = `At most ${LIMITS.organization} characters.`;
  if (p.bio.length > LIMITS.bio) out.bio = `At most ${LIMITS.bio} characters.`;
  const w = p.website.trim();
  if (w && (!/^https:\/\/\S+$/.test(w) || w.length > LIMITS.website)) out.website = "Use a full address starting with https://";
  return out;
}

export const trimEdit = (p: ProfileEdit): ProfileEdit => ({
  display_name: p.display_name.trim(),
  role: p.role.trim(),
  organization: p.organization.trim(),
  bio: p.bio.trim(),
  website: p.website.trim(),
});

/**
 * What a chosen picture really is, read from its first bytes (a file's name and type can't be
 * trusted), or why it can't be used.
 */
export async function checkAvatar(file: Blob): Promise<{ ok: true; type: AvatarType } | { ok: false; reason: string }> {
  if (file.size === 0) return { ok: false, reason: "That file is empty." };
  if (file.size > AVATAR_MAX_BYTES) return { ok: false, reason: "Pictures can be up to 2 MB. Try a smaller or shorter GIF." };
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const type = sniffImage(b);
  if (!type) return { ok: false, reason: "Use a PNG, JPEG, GIF or WebP picture." };
  return { ok: true, type };
}

export function sniffImage(b: Uint8Array): AvatarType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((v, k) => b[i + k] === v);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

/** The first letter or number of the first two words: "Ayush (Kr)" gives "AK". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .flatMap((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? [])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";
