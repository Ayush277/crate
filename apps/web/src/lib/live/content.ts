/**
 * How spreadsheets and PDFs are held in a live room's shared document (decision 0073).
 *
 * Spreadsheets: a "book" map with the workbook's shape (sheet names, row counts, rules) and a
 * "cells" map with one entry per filled cell (`sheet:row:col` → the cell as JSON). Each person's
 * edits become changes to the cells they touched, so two people typing in different cells never
 * collide; the same cell keeps the last edit.
 *
 * PDFs: the file's bytes in 256 KB pieces (so the room can be rebuilt by people who join), and a
 * "marks" map with one entry per annotation (id → its place in the list and the annotation).
 */
import type * as Y from "yjs";
import type { BookModel, Cell, Row, SheetModel } from "@/lib/sheets/book";

/** Marks changes made on this device, so observers skip them. */
export const LOCAL = Symbol("crate-local");

/* ---------- spreadsheets ---------- */

type SheetShape = Omit<SheetModel, "rows"> & { n: number };
interface BookShape {
  source: BookModel["source"];
  delimiter?: string;
  sheets: SheetShape[];
}

const shapeOf = (book: BookModel): BookShape => ({
  source: book.source,
  ...(book.delimiter !== undefined ? { delimiter: book.delimiter } : {}),
  sheets: book.sheets.map(({ rows, ...rest }) => ({ ...rest, n: rows.length })),
});

const key = (s: number, r: number, c: number) => `${s}:${r}:${c}`;

/** Writes a whole workbook into an empty shared document. */
export function seedBook(doc: Y.Doc, book: BookModel): void {
  doc.transact(() => pushBook(doc, null, book), LOCAL);
}

/** The workbook in the shared document, or null before anything has arrived. */
export function bookFromDoc(doc: Y.Doc): BookModel | null {
  const raw = doc.getMap<string>("book").get("shape");
  if (!raw) return null;
  let shape: BookShape;
  try {
    shape = JSON.parse(raw) as BookShape;
  } catch {
    return null;
  }
  const sheets: SheetModel[] = shape.sheets.map(({ n, ...rest }) => ({ ...rest, rows: Array.from({ length: n }, (): Row => []) }));
  doc.getMap<string>("cells").forEach((value, k) => {
    const [s, r, c] = k.split(":").map(Number) as [number, number, number];
    const rows = sheets[s]?.rows;
    if (!rows || !(r >= 0) || !(c >= 0) || c > 16_383) return;
    while (rows.length <= r) rows.push([]);
    const row = rows[r]!;
    while (row.length < c) row.push(null);
    try {
      row[c] = JSON.parse(value) as Cell;
    } catch {
      /* a damaged cell is left empty */
    }
  });
  return { source: shape.source, ...(shape.delimiter !== undefined ? { delimiter: shape.delimiter } : {}), sheets };
}

/** Whether two workbooks hold the same, however they were read. */
export function sameBook(a: BookModel, b: BookModel): boolean {
  if (a === b) return true;
  if (JSON.stringify(shapeOf(a)) !== JSON.stringify(shapeOf(b))) return false;
  return a.sheets.every((sheet, s) =>
    sheet.rows.every((row, r) => {
      const other = b.sheets[s]!.rows[r] ?? [];
      for (let c = 0; c < Math.max(row.length, other.length); c++) if (JSON.stringify(row[c] ?? null) !== JSON.stringify(other[c] ?? null)) return false;
      return true;
    }),
  );
}

/** Sends what changed between two versions of the workbook: the shape, and each changed cell. */
export function pushBook(doc: Y.Doc, prev: BookModel | null, next: BookModel): void {
  const shape = JSON.stringify(shapeOf(next));
  const meta = doc.getMap<string>("book");
  const cells = doc.getMap<string>("cells");
  doc.transact(() => {
    if (meta.get("shape") !== shape) meta.set("shape", shape);
    const sheetCount = Math.max(prev?.sheets.length ?? 0, next.sheets.length);
    for (let s = 0; s < sheetCount; s++) {
      const a = prev?.sheets[s]?.rows ?? [];
      const b = next.sheets[s]?.rows ?? [];
      if (a === b) continue;
      for (let r = 0; r < Math.max(a.length, b.length); r++) {
        const ra = a[r] ?? [];
        const rb = b[r] ?? [];
        if (ra === rb) continue;
        for (let c = 0; c < Math.max(ra.length, rb.length); c++) {
          const ca = ra[c] ?? null;
          const cb = rb[c] ?? null;
          if (ca === cb) continue;
          const k = key(s, r, c);
          if (cb === null) {
            if (cells.has(k)) cells.delete(k);
          } else {
            const v = JSON.stringify(cb);
            if (cells.get(k) !== v) cells.set(k, v);
          }
        }
      }
    }
  }, LOCAL);
}

/* ---------- PDFs ---------- */

const PIECE = 256 * 1024;
/** Live PDFs are kept to a size relays accept comfortably. */
export const LIVE_PDF_MAX = 20 * 1024 * 1024;

export function seedPdf(doc: Y.Doc, bytes: Uint8Array, marks: { id: string }[]): void {
  const file = doc.getMap<unknown>("pdf");
  doc.transact(() => {
    const n = Math.ceil(bytes.length / PIECE);
    for (let i = 0; i < n; i++) file.set(`p${i}`, bytes.slice(i * PIECE, (i + 1) * PIECE));
    file.set("pieces", n);
    file.set("size", bytes.length);
    pushMarks(doc, marks);
  }, LOCAL);
}

/** The PDF's bytes, once every piece has arrived. */
export function pdfFromDoc(doc: Y.Doc): Uint8Array<ArrayBuffer> | null {
  const file = doc.getMap<unknown>("pdf");
  const n = file.get("pieces");
  const size = file.get("size");
  if (typeof n !== "number" || typeof size !== "number") return null;
  const out = new Uint8Array(size);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const piece = file.get(`p${i}`);
    if (!(piece instanceof Uint8Array)) return null;
    out.set(piece, at);
    at += piece.length;
  }
  return at === size ? out : null;
}

export function marksFromDoc<T extends { id: string }>(doc: Y.Doc): T[] {
  const list: { o: number; a: T }[] = [];
  doc.getMap<string>("marks").forEach((v) => {
    try {
      list.push(JSON.parse(v) as { o: number; a: T });
    } catch {
      /* skipped */
    }
  });
  return list.sort((x, y) => x.o - y.o).map((x) => x.a);
}

export function pushMarks(doc: Y.Doc, next: { id: string }[]): void {
  const map = doc.getMap<string>("marks");
  doc.transact(() => {
    const ids = new Set<string>();
    next.forEach((a, o) => {
      ids.add(a.id);
      const v = JSON.stringify({ o, a });
      if (map.get(a.id) !== v) map.set(a.id, v);
    });
    for (const k of [...map.keys()]) if (!ids.has(k)) map.delete(k);
  }, LOCAL);
}
