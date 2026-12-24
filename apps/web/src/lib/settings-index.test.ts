import { describe, expect, it } from "vitest";
import { findSettings } from "./settings-index";

const names = (q: string) => findSettings(q).map((s) => s.label);

describe("settings search", () => {
  it("finds a setting by an everyday word that isn't in its name", () => {
    expect(names("font")).toContain("Typeface");
    expect(names("clipboard")).toEqual(["Copy history"]);
  });
  it("puts settings named that way first", () => {
    expect(names("backup").slice(0, 1)).not.toEqual([]);
    expect(names("theme")[0]).toBe("Theme");
  });
  it("needs every word, and nothing typed finds nothing", () => {
    expect(names("dark zebra")).toEqual([]);
    expect(names("  ")).toEqual([]);
  });
  it("matches the name in the chosen language", () => {
    expect(findSettings("thème", (l) => (l === "Theme" ? "Thème" : l)).map((s) => s.label)).toEqual(["Theme"]);
  });
});
