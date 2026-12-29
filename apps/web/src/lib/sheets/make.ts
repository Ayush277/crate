import type { BookModel, Cell, SheetModel } from "./book";

/** A clean new sheet from plain rows: a bold header that stays put, columns wide enough to read, long text wrapped. */
export function makeSheet(name: string, head: readonly string[], rows: readonly (readonly (Cell | string | number | null)[])[]): SheetModel {
  const cells = rows.map((r) => head.map((_, i): Cell | null => {
    const c = r[i] ?? null;
    if (c === null || c === "") return null;
    return typeof c === "object" ? c : { v: c };
  }));
  const len = (c: Cell | null) => (c && c.v !== null ? String(c.v).length : 0);
  const widths = head.map((h, i) => Math.min(52, Math.max(9, h.length + 3, ...cells.slice(0, 300).map((r) => len(r[i]!) + 2))));
  return {
    name: name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31),
    merges: 0,
    freeze: { rows: 1, cols: 0 },
    widths,
    rows: [head.map((h): Cell => ({ v: h, st: { b: true, fill: "#EEF2F8", color: "#1F2937" } })), ...cells.map((r) => r.map((c) => (c && len(c) > 50 ? { ...c, st: { ...c.st, wrap: true, v: "top" as const } } : c && { ...c, st: { v: "top" as const, ...c.st } })))],
  };
}
export const makeBook = (...sheets: SheetModel[]): BookModel => ({ source: "xlsx", sheets });
