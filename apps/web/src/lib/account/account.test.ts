import { describe, expect, it } from "vitest";
import { readAccountConfig } from "./config";
import { checkAvatar, initials, isAvatarUrl, profileProblems, sniffImage } from "./profile";
import { feedbackProblem } from "./feedback";

const blob = (bytes: number[], size = bytes.length) => new Blob([new Uint8Array([...bytes, ...new Array(Math.max(0, size - bytes.length)).fill(0)])]);
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0];
const ID = "11111111-1111-4111-8111-111111111111";

describe("account config", () => {
  it("needs both values and a secure address, except on this computer", () => {
    expect(readAccountConfig(undefined, "k")).toBeNull();
    expect(readAccountConfig("https://abcd.supabase.co", "")).toBeNull();
    expect(readAccountConfig("http://abcd.supabase.co", "k")).toBeNull();
    expect(readAccountConfig("https://abcd.supabase.co/", "k")).toEqual({ url: "https://abcd.supabase.co", key: "k", host: "abcd.supabase.co" });
    expect(readAccountConfig("http://localhost:54321", "k")?.host).toBe("localhost:54321");
  });
});

describe("profile pictures", () => {
  it("reads the real type from the first bytes", () => {
    expect(sniffImage(new Uint8Array(GIF))).toBe("image/gif");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });

  it("accepts GIFs up to 2 MB and refuses others", async () => {
    expect(await checkAvatar(blob(GIF))).toEqual({ ok: true, type: "image/gif" });
    expect(await checkAvatar(blob(GIF, 2 * 1024 * 1024 + 1))).toMatchObject({ ok: false });
    expect(await checkAvatar(new Blob([]))).toMatchObject({ ok: false });
    expect(await checkAvatar(new Blob(["%PDF-1.7"]))).toMatchObject({ ok: false, reason: "Use a PNG, JPEG, GIF or WebP picture." });
  });

  it("only shows pictures from the project's bucket or Google", () => {
    expect(isAvatarUrl(`https://abcd.supabase.co/storage/v1/object/public/avatars/${ID}/1.gif`, "abcd.supabase.co")).toBe(true);
    expect(isAvatarUrl(`https://other.supabase.co/storage/v1/object/public/avatars/${ID}/1.gif`, "abcd.supabase.co")).toBe(false);
    expect(isAvatarUrl(`https://abcd.supabase.co/storage/v1/object/public/avatars/${ID}/../x`, "abcd.supabase.co")).toBe(false);
    expect(isAvatarUrl("https://lh3.googleusercontent.com/a/ACg8oc=s96-c", null)).toBe(true);
    expect(isAvatarUrl("https://evil.example/p.gif", "abcd.supabase.co")).toBe(false);
    expect(isAvatarUrl(`http://localhost:54321/storage/v1/object/public/avatars/${ID}/1.png`, "localhost:54321")).toBe(true);
  });
});

describe("profile and feedback checks", () => {
  it("needs a name and a https website", () => {
    const ok = { display_name: "Asha", role: "", organization: "", bio: "", website: "" };
    expect(profileProblems(ok)).toEqual({});
    expect(profileProblems({ ...ok, display_name: "  " }).display_name).toBeTruthy();
    expect(profileProblems({ ...ok, website: "javascript:alert(1)" }).website).toBeTruthy();
    expect(profileProblems({ ...ok, bio: "x".repeat(281) }).bio).toBeTruthy();
  });

  it("checks stars, features and comment length", () => {
    expect(feedbackProblem({ stars: 5, features: ["live"], comment: "" })).toBeNull();
    expect(feedbackProblem({ stars: 0, features: [], comment: "" })).toBeTruthy();
    expect(feedbackProblem({ stars: 4, features: [], comment: "x".repeat(501) })).toBeTruthy();
  });
});

describe("initials", () => {
  it.each([
    ["Ayush (Kr)", "AK"],
    ["Ada Lovelace King", "AL"],
    ["ada", "A"],
    ["Sam - Lee", "SL"],
    ["आयुष कुमार", "आक"],
    ["(!)", "?"],
    ["", "?"],
  ])("%s", (name, want) => expect(initials(name)).toBe(want));
});
