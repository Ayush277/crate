import type { FileRecord } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import { rupees } from "@/lib/sheets/make";
import { BILL_COLUMNS, billByCrate, billsBook, dateOf, markTwice, moneyOf, ownColumns, toCheck } from "./bills";
import { checkSlide } from "./deck";
import type { Reading } from "./reading";
import { groupsOf, piecesOf } from "./translate";

const file = (name: string, formatId = "pdf") => ({ id: name, name, formatId, size: 1 }) as FileRecord;
const reading = (name: string, text: string): Reading => ({ file: file(name), kind: "lines", lines: text.split("\n").map((t, i) => ({ n: i + 1, text: t, page: 1 })), raw: null, book: null }) as unknown as Reading;

describe("bills", () => {
  const bill = "Sharma Stationers\nGSTIN: 27AAPFU0939F1ZV\nInvoice No: SS/118 Date: 04/12/2026\nSubtotal 2,000.00\nCGST 9% 180.00\nSGST 9% 180.00\nTotal 2,360.00";
  it("reads amounts and dates as written", () => {
    expect(moneyOf("₹1,23,456.50")).toBe(123456.5);
    expect(moneyOf("180.00 + 180.00")).toBe(360);
    expect(dateOf("4th December 2026")).toBe(dateOf("2026-12-04"));
  });
  it("reads a plain bill with no AI", () => {
    const [row] = billByCrate(reading("a.pdf", bill), "2026-12-29");
    expect(moneyOf(row!.cells.total!.text)).toBe(2360);
  });
  it("marks the same bill twice, and makes a sheet with live sums", () => {
    const rows = markTwice([...billByCrate(reading("a.pdf", bill), "2026-12-29"), ...billByCrate(reading("b.pdf", bill), "2026-12-29")]);
    expect(rows[1]!.notes.join()).toContain("same bill");
    expect(toCheck(rows)).toBeGreaterThan(0);
    const book = billsBook(BILL_COLUMNS, rows, { bills: true, link: (id) => `https://example.com/${id}` });
    expect(book.sheets.map((s) => s.name)).toEqual(["Bills", "Summary"]);
    expect(book.sheets[0]!.rows.at(-1)!.some((c) => c?.f?.startsWith("SUM("))).toBe(true);
  });
  it("guesses what a person's own columns hold", () => {
    expect(ownColumns(["Student", "Date of birth", "Total marks"]).map((c) => c.kind)).toEqual(["text", "date", "money"]);
  });
  it("keeps the sign of a refund", () => {
    expect(rupees(true)).not.toContain("[>=");
  });
});

describe("translating", () => {
  it("skips numbers and addresses, and asks for the same words once", async () => {
    const pieces = await piecesOf(reading("a.pdf", "Dear Sir,\n2,400\nwww.example.com\nThank you\nThank you"), new Blob());
    expect(pieces.map((p) => p.text)).toEqual(["Dear Sir,", "Thank you", "Thank you"]);
    expect(groupsOf(pieces, 5000)).toHaveLength(1);
    expect(groupsOf(pieces, 5000)[0]).toHaveLength(2);
  });
});

describe("slides", () => {
  const none = { kind: "none" as const, unit: "", points: [], labels: "", values: "" };
  const r = reading("report.pdf", "Online sales reached 420 orders in June.\nThe shop had 310 orders in June.");
  it("drops chart numbers the file doesn't have", () => {
    const s = checkSlide({ title: "Online passed the shop", points: [], big: "", chart: { ...none, kind: "column", points: [{ label: "Online", value: "420" }, { label: "Shop", value: "310" }, { label: "Phone", value: "95" }] }, source: "Online sales reached 420 orders in June", say: "" }, r)!;
    expect(s.chart!.values).toEqual([420, 310]);
    expect(s.spot!.page).toBe(1);
  });
  it("marks a number that isn't there", () => {
    expect(checkSlide({ title: "Aim for 500 orders", points: [], big: "", chart: none, source: "", say: "" }, r)!.odd).toEqual(["500"]);
  });
});
