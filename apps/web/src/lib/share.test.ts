import { describe, expect, it } from "vitest";
import { decodeShare, encodeShare, shareLink, SITE_URL } from "./share";

describe("share by link", () => {
  it("round-trips a file's name and bytes", () => {
    const bytes = new TextEncoder().encode("# Notes\n\nCafé ☕ ".repeat(200));
    const frag = encodeShare("Meeting notes ✓.md", bytes);
    expect(frag.startsWith("v1.")).toBe(true);
    expect(frag).toMatch(/^v1\.[\w-]+$/);
    expect(frag.length).toBeLessThan(bytes.length / 5);
    const out = decodeShare(`#${frag}`);
    expect(out.name).toBe("Meeting notes ✓.md");
    expect(Array.from(out.bytes)).toEqual(Array.from(bytes));
  });

  it("keeps binary bytes and makes names safe", () => {
    const bytes = new Uint8Array(70_000).map((_, i) => (i * 7919) % 256);
    const out = decodeShare(encodeShare("../a/b.bin", bytes));
    expect(out.bytes).toEqual(bytes);
    expect(out.name).toBe(".._a_b.bin");
  });

  it("explains cut or foreign links", () => {
    const frag = encodeShare("a.txt", new TextEncoder().encode("hello ".repeat(500)));
    expect(() => decodeShare(frag.slice(0, frag.length - 10))).toThrow(/incomplete/);
    expect(() => decodeShare("#something")).toThrow(/isn't a Crate share link/);
  });

  it("links to the website from the Mac app", () => {
    expect(shareLink("v1.x", "https://example.test")).toBe("https://example.test/app/shared/#v1.x");
    expect(shareLink("v1.x", "tauri://localhost")).toBe(`${SITE_URL}/app/shared/#v1.x`);
  });
});
