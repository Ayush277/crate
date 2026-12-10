import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseHex } from "./contrast.ts";
import { buildTokensCss } from "./css.ts";
import { colors, contrastPairs, fileFamilies } from "./tokens.ts";

const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

describe("tokens.css", () => {
  it("matches the generated output (run `npm run tokens -w @crate/design-system`)", () => {
    expect(read("./tokens.css")).toBe(buildTokensCss());
  });

  it("theme.css only references variables that exist", () => {
    const defined = new Set([...read("./tokens.css").matchAll(/--([\w-]+):/g)].map((m) => m[1]));
    const external = new Set(["font-geist-sans", "font-geist-mono"]);
    const used = [...read("./theme.css").matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]!);
    const missing = used.filter((v) => !defined.has(v) && !external.has(v));
    expect(missing).toEqual([]);
  });
});

describe("contrast", () => {
  it("computes known ratios", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
  });

  it("rejects malformed colours", () => {
    expect(() => parseHex("red")).toThrow();
  });

  for (const theme of ["light", "dark"] as const) {
    it.each(contrastPairs)(`${theme}: %s on %s meets WCAG AA (4.5:1)`, (fg, bg) => {
      expect(contrastRatio(colors[fg][theme], colors[bg][theme])).toBeGreaterThanOrEqual(4.5);
    });

    it.each(Object.keys(fileFamilies) as (keyof typeof fileFamilies)[])(
      `${theme}: file family %s is distinguishable from the surface (3:1 for graphics)`,
      (fam) => {
        expect(contrastRatio(fileFamilies[fam][theme], colors["bg-surface"][theme])).toBeGreaterThanOrEqual(3);
      },
    );
  }
});
