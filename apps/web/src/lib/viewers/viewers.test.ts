import { describe, expect, it } from "vitest";
import { columnName } from "@/components/viewers/csv-viewer";
import { delimiterLabel, parseDelimited, parseJson, parseXml, parseYaml } from "./parse";
import { valueNode, xmlNode } from "./tree";

describe("JSON", () => {
  it("parses valid JSON", () => {
    expect(parseJson('{"a":[1,2]}')).toEqual({ ok: true, value: { a: [1, 2] } });
  });
  it("locates errors by line and column", () => {
    const r = parseJson('{\n  "a": 1,\n  "b": }');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.line).toBe(3);
    expect(r.error.column).toBeGreaterThan(0);
    expect(r.error.message).not.toMatch(/position|JSON\.parse/);
  });
  it("says when the file is empty", () => {
    expect(parseJson("  ")).toEqual({ ok: false, error: { message: "The file is empty." } });
  });
});

describe("YAML", () => {
  it("parses documents and reports located errors", () => {
    expect(parseYaml("a: 1\nb: [x, y]\n")).toEqual({ ok: true, value: { a: 1, b: ["x", "y"] } });
    const r = parseYaml("a: 1\n  b: 2\nc: [\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.line).toBeGreaterThanOrEqual(1);
  });
  it("refuses alias bombs", () => {
    const bomb = ["a: &a [x,x,x,x,x,x,x,x,x,x]", "b: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a,*a]", "c: &c [*b,*b,*b,*b,*b,*b,*b,*b,*b,*b]", "d: [*c,*c,*c,*c,*c,*c,*c,*c,*c,*c]"].join("\n");
    const r = parseYaml(bomb);
    expect(r.ok).toBe(false);
  });
});

describe("XML", () => {
  it("parses well-formed XML into a tree", () => {
    const r = parseXml('<root a="1"><item>x</item><item/></root>');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const n = xmlNode(r.value.documentElement);
    expect(n).toMatchObject({ label: "root", summary: 'a="1"', childCount: 2 });
    expect(n.children()[0]).toMatchObject({ label: "item", summary: '"x"', childCount: 0 });
  });
  it("reports malformed XML", () => {
    const r = parseXml("<a><b></a>");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message.length).toBeGreaterThan(0);
    expect(parseXml("")).toEqual({ ok: false, error: { message: "The file is empty." } });
  });
});

describe("value tree", () => {
  it("summarises and expands lazily", () => {
    const n = valueNode("JSON", { name: "x", list: [1, null, true], nested: {} });
    expect(n).toMatchObject({ kind: "object", summary: "3 keys", childCount: 3 });
    const [name, list, nested] = n.children();
    expect(name).toMatchObject({ label: "name", kind: "string", summary: '"x"' });
    expect(list).toMatchObject({ kind: "array", summary: "3 items" });
    expect(list!.children().map((c) => c.kind)).toEqual(["number", "null", "boolean"]);
    expect(nested).toMatchObject({ summary: "0 keys", childCount: 0 });
  });
});

describe("delimited text", () => {
  it("detects delimiters and counts ragged rows", () => {
    const t = parseDelimited("a;b;c\n1;2;3\n4;5\n");
    expect(t).toMatchObject({ delimiter: ";", columns: 3, ragged: 1 });
    expect(t.rows).toHaveLength(3);
    expect(parseDelimited("a\tb\n1\t2", "\t").delimiter).toBe("\t");
    expect(parseDelimited('a,b\n"x, y",2\n').rows[1]).toEqual(["x, y", "2"]);
    expect(delimiterLabel("\t")).toBe("Tab");
  });
  it("warns about unclosed quotes", () => {
    expect(parseDelimited('a,b\n"open,2\n').warnings.join(" ")).toMatch(/Row/);
  });
  it("names columns like a spreadsheet", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });
});
