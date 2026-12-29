import type { BookModel, Cell, SheetModel } from "./book";

/** Rupees with lakhs and crores (₹1,23,456.00). Minus amounts need the plain form, or they'd lose their sign. */
export const rupees = (minus = false) => (minus ? '"₹"#,##0.00' : '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"#,##0.00');

/** A clean new sheet from plain rows: a bold header that stays put, columns wide enough to read, long text wrapped. */
export function makeSheet(name: string, head: readonly string[], rows: readonly (readonly (Cell | string | number | null)[])[]): SheetModel {
  const cells = rows.map((r) => head.map((_, i): Cell | null => {
    const c = r[i] ?? null;
    if (c === null || c === "") return null;
    return typeof c === "object" ? c : { v: c };
  }));
  // As it will show: a date is longer than its number, and so is money.
  const len = (c: Cell | null) => (!c || c.v === null ? 0 : typeof c.v === "number" && c.z ? (/y/i.test(c.z) ? 11 : c.v.toLocaleString("en-IN", { minimumFractionDigits: /\.0/.test(c.z) ? 2 : 0 }).length + 3) : String(c.v).length + (typeof c.v === "number" ? 2 : 0));
  const widths = head.map((h, i) => Math.min(52, Math.max(9, h.length + 3, ...cells.slice(0, 300).map((r) => len(r[i]!) + 3))));
  return {
    name: name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31),
    merges: 0,
    freeze: { rows: 1, cols: 0 },
    widths,
    rows: [head.map((h): Cell => ({ v: h, st: { b: true, fill: "#EEF2F8", color: "#1F2937" } })), ...cells.map((r) => r.map((c) => (c && len(c) > 50 ? { ...c, st: { ...c.st, wrap: true, v: "top" as const } } : c && { ...c, st: { v: "top" as const, ...c.st } })))],
  };
}
export const makeBook = (...sheets: SheetModel[]): BookModel => ({ source: "xlsx", sheets });
