import assert from "node:assert/strict";
import { test } from "node:test";
import { readwiseSource, withApp, zoteroSources } from "./outside.ts";

test("a Readwise book keeps its live highlights and pages", () => {
  const s = readwiseSource({ user_book_id: 7, title: "T", author: "A", source_url: "javascript:alert(1)", readwise_url: "https://readwise.io/b/7", highlights: [{ id: 1, text: "One", note: "n", location: 12, location_type: "page" }, { id: 2, text: "Gone", is_deleted: true }] });
  assert.equal(s?.url, "https://readwise.io/b/7");
  assert.deepEqual(s?.lines, [{ id: "rw:1", text: "One", note: "n", where: "Page 12" }]);
  assert.equal(readwiseSource({ user_book_id: 8, title: "Empty", highlights: [] }), null);
});

test("Zotero marks go under their paper, through the PDF", () => {
  const got = zoteroSources([
    { key: "A", data: { itemType: "annotation", parentItem: "F", annotationText: "Marked", annotationComment: "Why", annotationPageLabel: "3" } },
    { key: "F", data: { itemType: "attachment", parentItem: "P", title: "Full text" } },
    { key: "P", data: { itemType: "journalArticle", title: "A paper", creators: [{ firstName: "Ada", lastName: "L" }], date: "May 2021", DOI: "10.1/x" } },
    { key: "N", data: { itemType: "note", parentItem: "P", note: "<p>First &amp; last</p><p>Two</p>" } },
    { key: "X", data: { itemType: "attachment", title: "Alone" } },
  ]);
  assert.equal(got.length, 1);
  assert.equal(got[0]!.by, "Ada L · 2021");
  assert.equal(got[0]!.url, "https://doi.org/10.1/x");
  assert.deepEqual(got[0]!.lines.map((l) => [l.text, l.where]), [["Marked", "Page 3"], ["First & last\nTwo", "Note"]]);
});

test("bringing one app in again leaves the other alone", () => {
  const z = { id: "zotero:1", app: "zotero" as const, paper: true, title: "Z", by: "", url: "", about: "", lines: [] };
  const f = withApp({ sources: [z, { ...z, id: "readwise:1", app: "readwise" }], brought: { readwise: 1, zotero: 2 } }, "readwise", [], 9);
  assert.deepEqual([f.sources.length, f.brought], [1, { readwise: 9, zotero: 2 }]);
});
