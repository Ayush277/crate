import type { FileRecord } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import { among, byTone, fileNews, isSpokenFor, marksOf, newsKey, parseKept, SAME_MS, someNames, spokenFor, withNotice, withoutGone, withRead, worst, type Kept, type Notice } from "./notices";

const T = 1_700_000_000_000;
const none: Kept = { list: [], seen: [], told: [] };
const n = (id: string, over: Partial<Notice> = {}): Notice => ({ id, tone: "good", about: "files", title: id, ...over });
const file = (id: string, modifiedAt = T, sha256: string | null = null, trashedAt: number | null = null) => ({ id, name: `${id}.txt`, modifiedAt, sha256, trashedAt }) as unknown as FileRecord;

describe("the bell's colour", () => {
  it("is that of the most serious thing", () => {
    expect(worst([])).toBeNull();
    expect(worst([n("a"), n("b", { tone: "soon" })])).toBe("soon");
    expect(worst([n("a"), n("b", { tone: "bad" }), n("c", { tone: "soon" })])).toBe("bad");
  });

  it("puts red first, then yellow, then green, newest first", () => {
    const list = [n("old", { at: 1 }), n("new", { at: 2 }), n("late", { tone: "bad" }), n("soon", { tone: "soon", at: 9 })];
    expect(list.sort(byTone).map((x) => x.id)).toEqual(["late", "soon", "new", "old"]);
  });
});

describe("what's kept", () => {
  it("says the same thing once, and keeps it read when it's said again soon", () => {
    const first = withNotice(none, n("a"), T);
    const read = withRead(first, first.list);
    const soon = withNotice(read, n("a"), T + 60_000);
    expect(soon.list).toHaveLength(1);
    expect(read.seen).toContain(newsKey(soon.list[0]!));
    const later = withNotice(read, n("a"), T + SAME_MS + 1);
    expect(read.seen).not.toContain(newsKey(later.list[0]!));
  });

  it("drops what's more than 30 days old", () => {
    const k = withNotice(withNotice(none, n("a"), T), n("b"), T + 31 * 86_400_000);
    expect(k.list.map((x) => x.id)).toEqual(["b"]);
  });

  it("remembers what was read while it's gone for a moment, and forgets it after a day", () => {
    const read = withRead(none, [n("sync"), n("b")]);
    const gone = withoutGone(read, [n("b")], T);
    expect(gone.seen).toEqual(read.seen);
    expect(gone.away).toEqual({ sync: T });
    expect(withoutGone(gone, [n("b")], T + 1000)).toBe(gone);
    expect(withoutGone(gone, [n("sync"), n("b")], T + 1000).away).toBeUndefined();
    expect(withoutGone(gone, [n("b")], T + SAME_MS + 1).seen).toEqual([newsKey(n("b"))]);
    expect(withoutGone(read, [n("sync"), n("b")], T)).toBe(read);
  });

  it("counts an earlier time round as read too", () => {
    const read = among([newsKey(n("late", { since: 20261227 }))]);
    expect(read(n("late", { since: 20261226 }))).toBe(true);
    expect(read(n("late", { since: 20261228 }))).toBe(false);
    expect(read(n("other"))).toBe(false);
  });

  it("survives storage it can't read", () => {
    expect(parseKept(null)).toEqual(none);
    expect(parseKept("{nope")).toEqual(none);
    expect(parseKept(JSON.stringify({ list: [{ id: 1 }, { ...n("a"), at: T }, { ...n("b"), at: T, tone: "blue" }], seen: [1, "x"] }))).toEqual({ list: [{ ...n("a"), at: T }], seen: ["x"], told: [] });
  });
});

describe("files that come in or change", () => {
  it("tells new ones from changed ones, and leaves the rest alone", () => {
    const before = marksOf([file("same"), file("edited"), file("touched", T, "abc")]);
    const { added, changed } = fileNews(before, [file("same"), file("edited", T + 1), file("touched", T + 1, "abc"), file("new"), file("binned", T, null, T)]);
    expect(added.map((f) => f.id)).toEqual(["new"]);
    expect(changed.map((f) => f.id)).toEqual(["edited"]);
  });

  it("doesn't say twice what something else has said", () => {
    spokenFor(["x"], T);
    expect(isSpokenFor("x", T + 1000)).toBe(true);
    expect(isSpokenFor("x", T + 120_000)).toBe(false);
    expect(isSpokenFor("y", T)).toBe(false);
  });

  it("joins names the way people do", () => {
    const more = (k: number) => `${k} more`;
    expect(someNames([], more, "and")).toBe("");
    expect(someNames(["A"], more, "and")).toBe("A");
    expect(someNames(["A", "B"], more, "and")).toBe("A and B");
    expect(someNames(["A", "B", "C", "D", "E", "F"], more, "and")).toBe("A, B, C and 3 more");
  });
});
