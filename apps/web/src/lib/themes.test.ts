import { contrastRatio } from "@crate/design-system";
import { describe, expect, it } from "vitest";
import { BASE, readableAccent, THEME_PRESETS, themeVars, type Mode } from "./themes";
import { parsePrefs } from "./prefs";

describe("theme presets", () => {
  for (const p of THEME_PRESETS) {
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

  it("the default with no custom accent sets nothing, and bad prefs fall back", () => {
    expect(themeVars("crate", "light", "")).toEqual({});
    expect(themeVars("nope", "dark", "")).toEqual({});
    expect(themeVars("crate", "light", "#C0265B")["--accent"]).toBe("#C0265B");
    const p = parsePrefs(JSON.stringify({ accent: "red", savedAccents: ["#12"] }));
    expect(p.accent).toBe("");
    expect(p.savedAccents).toEqual([]);
  });
});
