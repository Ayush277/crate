import { describe, expect, it } from "vitest";
import { minutesLeft, parsePlaces, placeLabel, scriptLang, sentences, unfinished, withPlace, type Place } from "./reading.ts";

const at = (x: Partial<Place>): Place => ({ i: 0, o: 0, n: 10, p: 0, t: 1, ...x });

describe("reading places", () => {
  it("drops anything that isn't a place", () => {
    expect(parsePlaces("not json")).toEqual({});
    expect(parsePlaces("[1]")).toEqual({});
    expect(parsePlaces(JSON.stringify({ a: at({}), b: { i: -1 }, c: null }))).toEqual({ a: at({}) });
  });
  it("keeps the newest 300", () => {
    let all: Record<string, Place> = {};
    for (let k = 0; k < 305; k++) all = withPlace(all, `f${k}`, at({ t: k }));
    expect(Object.keys(all)).toHaveLength(300);
    expect(all.f0).toBeUndefined();
    expect(all.f304).toBeDefined();
  });
  it("goes back only to a file that was started and not finished", () => {
    expect(unfinished(at({ pages: true, i: 0, o: 0.4, p: 0.1 }))).toBe(false);
    expect(unfinished(at({ pages: true, i: 3, p: 0.4 }))).toBe(true);
    expect(unfinished(at({ i: 9, p: 1 }))).toBe(false);
  });
  it("says where you are", () => {
    expect(placeLabel(at({ pages: true, i: 11, n: 40, p: 0.3 }))).toBe("Page 12 of 40");
    expect(placeLabel(at({ p: 0.354 }))).toBe("35% read");
    expect(minutesLeft(2200, 0.5)).toBe(5);
    expect(minutesLeft(50, 0)).toBeNull();
  });
});

describe("reading aloud", () => {
  const cut = (t: string, max?: number) => sentences(t, max).map(([a, b]) => t.slice(a, b));
  it("splits sentences, in Hindi too", () => {
    expect(cut("One here. Two there!\n\nThree")).toEqual(["One here.", "Two there!", "Three"]);
    expect(cut("यह पहला है। यह दूसरा है।")).toEqual(["यह पहला है।", "यह दूसरा है।"]);
  });
  it("cuts a very long sentence and loses nothing", () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    const parts = cut(long, 100);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join(" ")).toBe(long);
  });
  it("skips lines with nothing to say", () => expect(cut("———\n* * *")).toEqual([]));
  it("tells the language from the script", () => {
    expect(scriptLang("यह हिन्दी है")).toBe("hi");
    expect(scriptLang("plain English")).toBeNull();
  });
});
