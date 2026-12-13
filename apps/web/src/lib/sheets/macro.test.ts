import { describe, expect, it } from "vitest";
import type { Row } from "./book";
import { applyValues, checkResult, macroDocument, readMacros, STARTER_MACROS, valuesOf } from "./macro";

/** Runs a starter's code the way the sandbox does, to check the starters themselves. */
async function run(code: string, rows: unknown[][], info = { column: 0 }) {
  return new Function("rows", "info", `return (async () => {${code}})();`)(rows, info) as Promise<unknown>;
}

describe("macros", () => {
  it("keeps formulas and styles on cells the macro didn't change", () => {
    const rows: Row[] = [[{ v: "Name", st: { b: true } }, { v: 3, f: "1+2" }], [{ v: " x " }, { v: 4 }]];
    const r = applyValues(rows, [["Name", 3], ["x", 4], ["new", null]]);
    expect(r.rows).toEqual([[{ v: "Name", st: { b: true } }, { v: 3, f: "1+2" }], [{ v: "x" }, { v: 4 }], [{ v: "new" }]]);
    expect([r.changed, r.added, r.removed]).toEqual([2, 1, 0]);
  });

  it("checks what a macro returns", () => {
    expect(checkResult("nope").ok).toBe(false);
    expect(checkResult([[1, "a", true, null, undefined, Infinity, { x: 1 }]])).toEqual({ ok: true, rows: [[1, "a", true, null, null, null, null]] });
  });

  it("starter macros do what they say", async () => {
    const byId = (id: string) => STARTER_MACROS.find((m) => m.id === `starter-${id}`)!.code;
    expect(await run(byId("trim"), [[" a ", 1]])).toEqual([["a", 1]]);
    expect(await run(byId("dedupe"), [["h"], [1], [1], [2]])).toEqual([["h"], [1], [2]]);
    expect(await run(byId("fill-down"), [["h", "k"], ["a", 1], [null, ""]])).toEqual([["h", "k"], ["a", 1], ["a", 1]]);
    expect(await run(byId("number"), [["1,200", " 42 ", "x", ""]])).toEqual([[1200, 42, "x", ""]]);
    expect(valuesOf([[{ v: 1 }, null]])).toEqual([[1, null]]);
  });

  it("can't break out of its script tag, and survives bad storage", () => {
    const doc = macroDocument("m1", `const s = "</script><img src=x>";`);
    expect(doc.match(/<\/script>/g)).toHaveLength(1);
    expect(readMacros("{")).toBe(STARTER_MACROS);
  });
});
