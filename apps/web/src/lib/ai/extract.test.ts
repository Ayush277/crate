import { describe, expect, it } from "vitest";
import { extractPrompt, foundInText, parseColumns, rowSchema, rowsToBook } from "./extract";

describe("extract to spreadsheet", () => {
  it("parses typed columns", () => {
    expect(parseColumns(" Vendor, total ,\nTotal, Due  date,, ")).toEqual(["Vendor", "total", "Due date"]);
  });

  it("checks rows against the columns", () => {
    const schema = rowSchema(["Vendor", "Total"]);
    expect(schema.safeParse({ values: [{ column: "Vendor", value: "Northwind" }, { column: "Total", value: null }] }).success).toBe(true);
    expect(schema.safeParse({ values: [{ column: "Price", value: "4" }] }).success).toBe(false);
  });

  it("builds a prompt that marks pages and cuts long files", () => {
    const { prompt, cut } = extractPrompt('a"b.pdf', ["one", "two"], ["Total"]);
    expect(prompt).toContain('<document name="ab.pdf">');
    expect(prompt).toContain("--- Page 2 ---\ntwo");
    expect(prompt).toContain('Fields to fill, one entry each: "Total".');
    expect(cut).toBe(false);
    expect(extractPrompt("x", ["a".repeat(70_000)], ["T"]).cut).toBe(true);
  });

  it("flags figures that aren't in the file", () => {
    expect(foundInText("1,840.00", "Total due 1,840.00")).toBe(true);
    expect(foundInText("1840.00", "Total due 1,840.00")).toBe(true);
    expect(foundInText("1,999.00", "Total due 1,840.00")).toBe(false);
    expect(foundInText("Northwind", "anything")).toBe(true);
  });

  it("writes numbers as numbers", () => {
    const book = rowsToBook(["Total", "Ref"], [{ fileName: "a.pdf", values: { Total: "1,840.00", Ref: "007" }, note: "" }]);
    const row = book.sheets[0]!.rows[1]!;
    expect(row.map((c) => c?.v ?? null)).toEqual(["a.pdf", 1840, "007", null]);
  });
});
