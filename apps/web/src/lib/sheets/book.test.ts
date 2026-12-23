import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { cellLink, columnCount, deleteColumn, display, editText, emptyBook, insertRow, parseInput, readBook, setCell, sortRows, writeBook } from "./book";

const enc = (s: string) => new TextEncoder().encode(s);

function workbook(): Uint8Array {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Item", "Amount", "Due"],
    ["Pens", 2.5, 46027],
    ["Paper", 10, null],
  ]);
  ws["C2"]!.z = "yyyy-mm-dd";
  ws["B2"]!.z = "0.00";
  ws["B4"] = { t: "n", f: "SUM(B2:B3)", v: 12.5 };
  ws["!ref"] = "A1:C4";
  ws["!merges"] = [{ s: { r: 5, c: 0 }, e: { r: 5, c: 1 } }];
  ws["!cols"] = [{ wch: 24 }];
  ws["A2"]!.c = [{ a: "Asha", t: "Check stock" }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Budget");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["x"]]), "Notes");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

describe("formulas saved without results", () => {
  it("works them out on opening, and leaves results the file carries", () => {
    const ws = XLSX.utils.aoa_to_sheet([[4, 6]]);
    ws["C1"] = { t: "n", f: "A1+B1" };
    ws["D1"] = { t: "n", f: "C1*2" };
    ws["E1"] = { t: "n", f: "A1", v: 99 };
    ws["!ref"] = "A1:E1";
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "S");
    const { model } = readBook(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer), "xlsx");
    expect(model.sheets[0]!.rows[0]!.map((c) => c?.v)).toEqual([4, 6, 10, 20, 99]);
  });
});

describe("CSV books", () => {
  it("round-trips text exactly, keeping the delimiter", () => {
    const { model } = readBook(enc("a;b\n1;x y\n"), "csv");
    expect(model.delimiter).toBe(";");
    expect(model.sheets[0]!.rows[1]!.map(display)).toEqual(["1", "x y"]);
    const next = { ...model, sheets: [{ ...model.sheets[0]!, rows: setCell(model.sheets[0]!.rows, 1, 0, parseInput("007", null, "csv")) }] };
    expect(new TextDecoder().decode(writeBook(next, null))).toBe("a;b\n007;x y\n");
  });
  it("quotes values that need it and flags re-encoding", () => {
    const { model } = readBook(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x78]), "csv");
    expect(model.reencoded).toBe(true);
    const rows = setCell(model.sheets[0]!.rows, 0, 1, { v: 'say "hi", ok' });
    expect(new TextDecoder().decode(writeBook({ ...model, sheets: [{ ...model.sheets[0]!, rows }] }, null))).toBe('café,"say ""hi"", ok"\n');
  });
});

describe("workbooks", () => {
  it("reads values, formats, formulas, comments and sheets", () => {
    const { model, fidelity } = readBook(workbook(), "xlsx");
    expect(model.sheets.map((s) => s.name)).toEqual(["Budget", "Notes"]);
    const rows = model.sheets[0]!.rows;
    expect(display(rows[1]![1]!)).toBe("2.50");
    expect(display(rows[1]![2]!)).toBe("2026-01-05");
    expect(editText(rows[1]![2]!)).toBe("2026-01-05");
    expect(rows[3]![1]).toMatchObject({ f: "SUM(B2:B3)", v: 12.5 });
    expect(model.sheets[0]!.merges).toBe(1);
    expect(fidelity.formulas).toBe(1);
    expect(fidelity.lost).not.toContain("Fonts, colours, fills and borders");
  });

  it("saves edits and keeps formulas, formats, merges, widths and comments", () => {
    const { model, base } = readBook(workbook(), "xlsx");
    const s = model.sheets[0]!;
    let rows = setCell(s.rows, 1, 1, parseInput("3.75", s.rows[1]![1]!, "xlsx"));
    rows = setCell(rows, 2, 2, parseInput("2026-02-01", { v: null, z: "yyyy-mm-dd" }, "xlsx"));
    const out = writeBook({ ...model, sheets: [{ ...s, rows }, model.sheets[1]!] }, base);
    const wb = XLSX.read(out, { cellNF: true, cellStyles: true });
    const ws = wb.Sheets.Budget!;
    expect(ws.B2).toMatchObject({ t: "n", v: 3.75, z: "0.00" });
    expect(ws.C3).toMatchObject({ t: "n", v: 46054 });
    expect(ws.B4).toMatchObject({ f: "SUM(B2:B3)" });
    expect(ws["!merges"]).toHaveLength(1);
    expect(ws["!cols"]?.[0]?.wch).toBeCloseTo(24, 0);
    expect((ws.A2!.c as XLSX.Comments)[0]!.t).toBe("Check stock");
    expect(wb.SheetNames).toEqual(["Budget", "Notes"]);
  });

  it("writes ODS and a valid empty workbook", () => {
    const { model, base } = readBook(workbook(), "xlsx");
    const ods = writeBook(model, base, "ods");
    expect(readBook(ods, "ods").model.sheets[0]!.rows[2]![0]).toMatchObject({ v: "Paper" });
    expect(readBook(emptyBook(), "xlsx").model.sheets[0]!.name).toBe("Sheet1");
  });
});

describe("cell input and row operations", () => {
  it("types numbers, booleans and text; typing over a formula replaces it", () => {
    expect(parseInput("42", null, "xlsx")).toEqual({ v: 42 });
    expect(parseInput("true", null, "xlsx")).toEqual({ v: true });
    expect(parseInput("12 apples", { v: 1, f: "A1" }, "xlsx")).toEqual({ v: "12 apples" });
    expect(parseInput("", { v: 1, c: ["note"] }, "xlsx")).toEqual({ v: null, c: ["note"] });
  });
  it("sorts stably with blanks last and the header kept", () => {
    const rows = [[{ v: "n" }], [{ v: 10 }], [null], [{ v: 2 }], [{ v: "b" }]];
    expect(sortRows(rows, 0, 1, true).map((r) => r[0]?.v ?? null)).toEqual(["n", 2, 10, "b", null]);
    expect(sortRows(rows, 0, -1, true).map((r) => r[0]?.v ?? null)).toEqual(["n", "b", 10, 2, null]);
  });
  it("inserts and deletes rows and columns", () => {
    const rows = [[{ v: 1 }, { v: 2 }], [{ v: 3 }]];
    expect(insertRow(rows, 1)).toHaveLength(3);
    expect(deleteColumn(rows, 0)).toEqual([[{ v: 2 }], []]);
    expect(columnCount(rows)).toBe(2);
  });

  it("finds where a cell leads, and only web and mail addresses", () => {
    expect(cellLink({ v: "https://example.com/a?b=1" })).toBe("https://example.com/a?b=1");
    expect(cellLink({ v: "www.example.com" })).toBe("https://www.example.com");
    expect(cellLink({ v: "ana@example.com" })).toBe("mailto:ana@example.com");
    expect(cellLink({ v: "Syllabus", l: { Target: "https://example.com/s" } })).toBe("https://example.com/s");
    expect(cellLink({ v: "Open", f: 'HYPERLINK("https://example.com","Open")' })).toBe("https://example.com");
    for (const c of [null, { v: "see https://example.com" }, { v: 12 }, { v: "x", l: { Target: "javascript:alert(1)" } }, { v: "x", l: { Target: "#Sheet2!A1" } }]) expect(cellLink(c)).toBeNull();
  });
});
