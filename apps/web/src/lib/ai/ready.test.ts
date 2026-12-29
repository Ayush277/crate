import { describe, expect, it } from "vitest";
import { FIRST, readyFor } from "./ready";
import { jobSoon, onJob, takeJob } from "./soon";
import { EXTRAS, NAV, navPlace, places, withEveryExtra } from "../places";

describe("ready jobs", () => {
  it("says what the first few give you, for every kind of file that has them", () => {
    for (const formatId of ["canvas", "xlsx", "docx", "pptx", "pdf", "png"] as const) {
      const jobs = readyFor({ formatId } as Parameters<typeof readyFor>[0]);
      expect(jobs.length).toBeGreaterThan(0);
      for (const j of jobs.slice(0, FIRST)) expect(j.note, `${formatId}: ${j.label}`).toBeTruthy();
      expect(new Set(jobs.map((j) => j.label)).size).toBe(jobs.length);
      for (const j of jobs) expect([j.ask, j.job, j.tool].filter(Boolean)).toHaveLength(1);
    }
  });

  it("hands a pressed job to its own file, once", () => {
    let heard = 0;
    const off = onJob(() => heard++);
    jobSoon("a", { label: "Explain this", ask: "x" });
    expect(heard).toBe(1);
    expect(takeJob("b")).toBeNull();
    expect(takeJob("a")?.label).toBe("Explain this");
    expect(takeJob("a")).toBeNull();
    off();
  });
});

describe("the menu", () => {
  it("starts with three places, and everything else has one to belong to", () => {
    expect(NAV).toEqual(["home", "library", "boards"]);
    const extras = EXTRAS.map((e) => e.id);
    for (const p of places) expect([...NAV, ...extras, "settings"]).toContain(navPlace(p.id));
  });

  it("turns every extra on for an admin, after the ones already there", () => {
    const all = EXTRAS.map((e) => e.id);
    expect(withEveryExtra(null)).toEqual(all);
    expect(withEveryExtra(["team"])).toEqual(["team", ...all.filter((id) => id !== "team")]);
    expect(withEveryExtra(all)).toEqual(all);
  });
});
