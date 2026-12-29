import { contrastRatio } from "@crate/design-system";
import { describe, expect, it } from "vitest";
import { BASE, defaultLook, ownPreset, pickTheme, readableAccent, STYLE_PRESETS, THEME_PRESETS, THEMED_VARS, themeVars, type Mode } from "./themes";
import { parsePrefs } from "./prefs";

describe("theme presets", () => {
  for (const p of [...THEME_PRESETS, ...STYLE_PRESETS, ...["#FFFF00", "#000000", "#FFFFFF", "#FF0000"].map(ownPreset)]) {
    for (const mode of ["light", "dark"] as Mode[]) {
      it(`${p.name} (${mode}) keeps text and accents readable`, () => {
        const v = { ...BASE[mode], ...p[mode] };
        for (const bg of [v["--bg-surface"], v["--bg-app"]]) {
          expect(contrastRatio(v["--text"], bg)).toBeGreaterThanOrEqual(7);
          expect(contrastRatio(v["--text-2"], bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(v["--text-3"], bg)).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(v["--accent-ink"], v["--accent"])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(v["--accent"], v["--bg-surface"])).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it("fixes a custom accent that would be unreadable", () => {
    for (const hex of ["#FFFF00", "#FFFFFF", "#000000", "#00FFAA", "#777777"]) {
      for (const mode of ["light", "dark"] as Mode[]) {
        const surface = BASE[mode]["--bg-surface"];
        const a = readableAccent(hex, surface, mode);
        expect(contrastRatio(a.accent, surface), `${hex} ${mode}`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(a.ink, a.accent), `${hex} ${mode}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(readableAccent("#2747D9", BASE.light["--bg-surface"], "light").adjusted).toBe(false);
  });

  it("puts on the theme that was pressed: over an accent, and in the dark theme's place when there is one", () => {
    expect(pickTheme("rose", false, { look: defaultLook })).toEqual({ themePreset: "rose", accent: "" });
    expect(pickTheme("rose", true, { look: defaultLook })).toEqual({ themePreset: "rose", accent: "" });
    const look = { ...defaultLook, darkPreset: "forest" };
    expect(pickTheme("rose", true, { look })).toEqual({ accent: "", look: { ...look, darkPreset: "rose" } });
    expect(pickTheme("rose", false, { look })).toEqual({ themePreset: "rose", accent: "" });
  });

  it("the default with no custom accent sets nothing, and bad prefs fall back", () => {
    expect(themeVars("crate", "light", "")).toEqual({});
    expect(themeVars("nope", "dark", "")).toEqual({});
    expect(themeVars("crate", "light", "#C0265B")["--accent"]).toBe("#C0265B");
    const p = parsePrefs(JSON.stringify({ accent: "red", savedAccents: ["#12"] }));
    expect(p.accent).toBe("");
    expect(p.savedAccents).toEqual([]);
  });

  it("adds the chosen look, and can clear all of it again", () => {
    expect(themeVars("crate", "light", "", defaultLook)).toEqual({});
    const v = themeVars("crate", "dark", "", { ...defaultLook, darkPreset: "ocean", glass: "solid", tint: "none", corners: "round" });
    expect(v["--bg-app"]).toBe("#0A1416");
    expect(v["--glass-tint"]).toBe("0%");
    expect(v["--radius-md"]).toBe("15px");
    for (const k of Object.keys(v)) expect(THEMED_VARS).toContain(k);
  });
});
