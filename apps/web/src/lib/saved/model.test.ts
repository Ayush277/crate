import { describe, expect, it } from "vitest";
import { bringLinks, clock, newItem, sameLink, savedSchema, seconds, withItem, youtube } from "./model";

const empty = savedSchema.parse({});
describe("saved things", () => {
  it("knows a YouTube address in any form", () => {
    for (const u of ["https://youtu.be/dQw4w9WgXcQ?t=90", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s", "https://m.youtube.com/shorts/dQw4w9WgXcQ"]) expect(youtube(u)?.id, u).toBe("dQw4w9WgXcQ");
    expect(youtube("https://youtu.be/dQw4w9WgXcQ?t=1m30s")?.at).toBe(90);
    expect(youtube("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
  it("saves the same link once, keeping its notes", () => {
    const a = { ...newItem("https://example.com/a?utm_source=x"), note: "mine", doneAt: 5 };
    const s = withItem({ ...empty, items: [a] }, newItem("https://example.com/a"));
    expect(s.items).toHaveLength(1);
    expect(s.items[0]).toMatchObject({ note: "mine", doneAt: null });
    expect(sameLink("https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=1")).toBe(true);
  });
  it("brings the older list in only once", () => {
    const md = "# Saved links\n\n- [x] [A page](https://example.com/a) — note · 2026-12-01\n";
    const once = bringLinks(empty, md);
    expect(once.items[0]).toMatchObject({ title: "A page", note: "note" });
    expect(bringLinks({ ...once, items: [] }, md).items).toEqual([]);
  });
  it("reads and writes times", () => {
    expect(clock(3725)).toBe("1:02:05");
    expect(seconds("1:02:05")).toBe(3725);
    expect(seconds("soon")).toBeNull();
  });
});
