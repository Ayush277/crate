import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { places, settingsSections } from "@/lib/places";
import { es } from "./es";
import { fr } from "./fr";
import { hi } from "./hi";
import { translate } from "./index";

const dicts = { hi, es, fr };
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx$/.test(n) ? [p] : [];
  });
}

describe("translations", () => {
  it("cover the same words in every language, keeping placeholders", () => {
    const keys = Object.keys(hi).sort();
    for (const [lang, d] of Object.entries(dicts)) {
      expect(Object.keys(d).sort(), lang).toEqual(keys);
      for (const k of keys) expect(placeholders(d[k]!), `${lang}: ${k}`).toEqual(placeholders(k));
    }
  });

  it("translate every place, settings section and t(\"…\") in the app", () => {
    const used = new Set([...places.map((p) => p.label), ...settingsSections.map((s) => s.label)]);
    for (const f of sources(join(__dirname, "../../components"))) for (const m of readFileSync(f, "utf8").matchAll(/\bt\("([^"]+)"/g)) used.add(m[1]!);
    const missing = [...used].filter((k) => !(k in hi));
    expect(missing).toEqual([]);
  });

  it("falls back to English and fills placeholders", () => {
    expect(translate("fr", "Library")).toBe("Bibliothèque");
    expect(translate("hi", "Something new")).toBe("Something new");
    expect(translate("en", "{n} people", { n: 3 })).toBe("3 people");
  });
});
