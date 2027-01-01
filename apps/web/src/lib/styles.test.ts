import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePrefs } from "./prefs";
import { putOn, STYLE_FONT, STYLE_IDS, STYLES } from "./styles";
import { STYLE_PRESETS } from "./themes";

const mine = parsePrefs(JSON.stringify({ theme: "dark", themePreset: "ocean", accent: "#C0265B", appFont: "geist" }));

describe("styles", () => {
  it("each have colours and rules of their own", () => {
    const css = readFileSync(join(__dirname, "../../app/app/styles.css"), "utf8");
    for (const id of STYLE_IDS) {
      if (id === "glass") continue;
      expect(STYLE_PRESETS.map((p) => p.id), id).toContain(id);
      expect(css, id).toContain(`html[data-style="${id}"] {`);
    }
    expect(new Set(STYLES.map((s) => s.name)).size).toBe(STYLE_IDS.length);
  });

  it("bring their colours, typeface and light, and Glass brings back what was there", () => {
    const on = { ...mine, ...putOn("retro", mine) };
    expect(on).toMatchObject({ style: "retro", themePreset: "retro", accent: "", appFont: STYLE_FONT, theme: "light" });
    const other = { ...on, ...putOn("arcade", on) };
    expect(other).toMatchObject({ style: "arcade", themePreset: "arcade", theme: "dark" });
    const back = { ...other, ...putOn("glass", other) };
    expect(back).toMatchObject({ style: "glass", theme: "dark", themePreset: "ocean", accent: "#C0265B", appFont: "geist", ownLook: null });
    expect(back.look).toEqual(mine.look);
  });

  it("change nothing when it's already on, and fall back to Professional when stored wrong", () => {
    expect(putOn("glass", mine)).toEqual({});
    expect(parsePrefs(JSON.stringify({ style: "nope", looks: 2 })).style).toBe("pro");
    expect(parsePrefs(null).style).toBe("pro");
  });

  it("give Professional to someone who never chose a look, and leave a chosen one alone", () => {
    expect(parsePrefs(JSON.stringify({ style: "glass", themePreset: "crate", accent: "", appFont: "inter" }))).toMatchObject({ style: "pro", themePreset: "pro", appFont: STYLE_FONT });
    expect(mine).toMatchObject({ style: "glass", themePreset: "ocean" });
    expect(parsePrefs(JSON.stringify({ looks: 2, style: "glass", themePreset: "crate", appFont: "inter" })).style).toBe("glass");
  });
});
