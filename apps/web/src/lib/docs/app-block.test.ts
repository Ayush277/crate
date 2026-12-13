import { generateJSON } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { APP_STARTERS, appDocument, checkData, docTables, MAX_DATA } from "./app-block";
import { docHtml } from "./markdown";
import { docExtensions, docText } from "./schema";

describe("interactive blocks", () => {
  it("only keeps plain JSON data within the limit", () => {
    expect(checkData({ a: [1, "x"] })).toEqual({ ok: true, value: { a: [1, "x"] } });
    expect(checkData("x".repeat(MAX_DATA + 1)).ok).toBe(false);
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(checkData(loop).ok).toBe(false);
    expect(checkData(undefined).ok).toBe(false);
  });

  it("builds a sandbox page that blocks the network and can't be broken out of by saved data", () => {
    const page = appDocument({ id: "b1", code: "<p>hi</p>", data: { note: "</script><script>alert(1)</script>" }, tables: null, dark: false });
    expect(page).toContain("default-src 'none'");
    expect(page).not.toContain("</script><script>alert(1)");
    expect(page.match(/<script>/g)).toHaveLength(1);
    expect(page.endsWith("<p>hi</p></body></html>")).toBe(true);
  });

  it("reads tables as text, and travels through HTML without its permission", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Qty" }] }] }] }, { type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "3" }] }] }] }] },
        { type: "appBlock", attrs: { name: "Tally", code: APP_STARTERS[2]!.code, data: [{ name: "x", n: 2 }], access: "tables", granted: true } },
      ],
    };
    expect(docTables(doc)).toEqual([[["Qty"], ["3"]]]);
    expect(docText(doc)).toContain("[Interactive block: Tally]");
    const back = generateJSON(docHtml(doc), docExtensions());
    expect(back.content[1]).toEqual({ type: "appBlock", attrs: { name: "Tally", code: APP_STARTERS[2]!.code, data: [{ name: "x", n: 2 }], access: "tables", granted: false } });
  });
});
