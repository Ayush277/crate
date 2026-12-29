import { describe, expect, it } from "vitest";
import { addList, bringLinks, clock, dropList, inList, momentsFor, moveInList, newItem, notesOf, pageAt, putInList, sameLink, savedSchema, seconds, withItem, withMark, youtube } from "./model";
import { tidyPage } from "./page-text";
import { appleLink, readEpisodes } from "./podcasts";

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

describe("playlists", () => {
  const [a, b, c] = ["a", "b", "c"].map((x, i) => newItem(`https://example.com/${x}`, { id: x, addedAt: i }));
  const full = ["a", "b", "c"].reduce((s, id) => putInList(s, id, "l", true), addList({ ...empty, items: [a!, b!, c!] }, "Maths", "l"));
  it("keeps the person's own order", () => {
    expect(inList(full, "l").map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(inList(moveInList(full, "l", "c", 0), "l").map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
  it("leaves the things when a list goes", () => {
    const gone = dropList(full, "l");
    expect(gone.lists).toEqual([]);
    expect(gone.items.map((x) => x.lists)).toEqual([[], [], []]);
  });
});

describe("moments", () => {
  const it0 = newItem("https://youtu.be/dQw4w9WgXcQ", { id: "v", title: "Waves" });
  const at = (s: number, page: number, fileId = "f") => ({ at: s, text: `at ${s}`, fileId, page });
  const s = [at(60, 3), at(10, 1), at(90, 9, "")].reduce((f, m) => withMark(f, "v", m), { ...empty, items: [it0] });
  const marks = s.items[0]!.marks;
  it("knows which page goes with a moment", () => {
    expect(marks.map((m) => m.at)).toEqual([10, 60, 90]);
    expect(pageAt(marks, 5)).toBeNull();
    expect(pageAt(marks, 30)?.page).toBe(1);
    expect(pageAt(marks, 500)?.page).toBe(3);
  });
  it("finds them from the file, by page", () => expect(momentsFor(s, "f").map((x) => x.mark.page)).toEqual([1, 3]));
  it("writes them as a note with links back", () => expect(notesOf(s.items[0]!, () => "Notes.pdf")).toContain("[1:00](https://youtu.be/dQw4w9WgXcQ?t=60) at 60 (Notes.pdf, page 3)"));
});

describe("pages and podcasts", () => {
  it("keeps a page's words and drops its pictures", () => {
    const got = tidyPage("Title: Tides\nURL Source: x\n\nMarkdown Content:\nTides\n=====\n\n![Image](https://x.com/a.png)\n\nThe sea rises.");
    expect(got).toEqual({ title: "Tides", text: "# Tides\n\nThe sea rises." });
  });
  it("reads an Apple Podcasts address", () => {
    expect(appleLink("https://podcasts.apple.com/in/podcast/show/id123456?i=789")).toEqual({ show: "123456", episode: "789" });
    expect(appleLink("https://example.com/id123456")).toBeNull();
  });
  it("takes only episodes that can be played", () => {
    const row = { kind: "podcast-episode", trackId: 1, trackName: "One", episodeUrl: "http://a.com/1.mp3", trackTimeMillis: 61_000 };
    expect(readEpisodes([row, { ...row, episodeUrl: undefined }])).toMatchObject([{ id: "1", length: 61, audio: "https://a.com/1.mp3" }]);
  });
});
