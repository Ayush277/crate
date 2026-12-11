import { describe, expect, it } from "vitest";
import { query, sortKeys, summary, typescript } from "./tools";

const doc = { store: { books: [{ title: "A", price: 8, tags: ["x"] }, { title: "B", price: 12 }, { title: "Cara", price: 30, author: "Ana" }], name: "Shop" } };

describe("JSON tools", () => {
  it("queries with paths, wildcards, slices, recursion and filters", () => {
    const v = (p: string) => {
      const r = query(doc, p);
      if (!r.ok) throw new Error(r.error);
      return r.values;
    };
    expect(v("$.store.name")).toEqual(["Shop"]);
    expect(v("store.books[0].title")).toEqual(["A"]);
    expect(v("$.store.books[-1].title")).toEqual(["Cara"]);
    expect(v("$.store.books[*].price")).toEqual([8, 12, 30]);
    expect(v("$.store.books[0:2].title")).toEqual(["A", "B"]);
    expect(v("$..title")).toEqual(["A", "B", "Cara"]);
    expect(v("$.store.books[?(@.price > 10)].title")).toEqual(["B", "Cara"]);
    expect(v("$.store.books[?(@.author)].title")).toEqual(["Cara"]);
    expect(v("$.store.books[?(@.title =~ /car/)].price")).toEqual([30]);
    expect(v("$['store']['name']")).toEqual(["Shop"]);
    expect(query(doc, "$.store.books[0]").ok && query(doc, "$.store.books[0]")).toMatchObject({ paths: ["$.store.books[0]"] });
    expect(query(doc, "$.store[").ok).toBe(false);
  });

  it("sorts keys, summarises and writes types", () => {
    expect(JSON.stringify(sortKeys({ b: 1, a: { d: 1, c: 2 } }))).toBe('{"a":{"c":2,"d":1},"b":1}');
    expect(summary(doc)).toMatchObject({ objects: 5, arrays: 2, depth: 5 });
    const ts = typescript(doc);
    expect(ts).toContain("export interface Root {");
    expect(ts).toContain("author?: string;");
    expect(ts).toContain("books: Book[];");
  });
});
