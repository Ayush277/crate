import type { FileRecord } from "@crate/file-core";
import { columnCount, display, isDateCell, readBook, SHEET_FORMATS, type BookModel, type Cell, type SheetModel } from "@/lib/sheets/book";
import { colLetters, evaluate, moveFormula, Unsupported } from "@/lib/sheets/formula";
import { headerRow, plainNumber, tableBody, typedBook } from "@/lib/sheets/table";
import { rankChunks } from "@/lib/search/text";
import { cellAt, type Spot } from "@/lib/spot";
import type { Picture } from "./ai";

/**
 * A file as it's shown to an AI: every line and every cell has an address Crate gave it. The AI can
 * only point at those addresses, so what it points at is always a real place in the file, and Crate
 * (never the AI) looks up the words there.
 */
export interface Line {
  /** From 1, the same every time the file is read. */
  n: number;
  text: string;
  page?: number;
}

export interface Reading {
  file: Pick<FileRecord, "id" | "name" | "formatId" | "modifiedAt">;
  kind: "lines" | "sheet";
  lines: Line[];
  book?: BookModel;
  /** A CSV as it really is: `book` has its numbers and dates made real. */
  raw?: BookModel;
  /** Saving over this workbook would lose something Crate can't write, so changes go to a copy. */
  lossy?: boolean;
  picture?: Picture;
  /** "slide" for presentations, whose pages are slides. */
  pages?: "page" | "slide";
}

const TEXTS = new Set(["txt", "log", "md", "json", "yaml", "xml", "sql", "source"]);
/** Files the AI may offer changes to (changes.ts). */
export const changeable = (f: Pick<FileRecord, "formatId">): "sheet" | "doc" | "slides" | "text" | null =>
  f.formatId in SHEET_FORMATS ? "sheet" : f.formatId === "docx" || f.formatId === "cratedoc" ? "doc" : f.formatId === "pptx" ? "slides" : TEXTS.has(f.formatId) ? "text" : null;

const LONG = 420;
/** Page text as lines, with very long ones cut at the ends of sentences. */
export function linesOf(pages: readonly string[], numbered = pages.length > 1): Line[] {
  const out: Line[] = [];
  pages.forEach((p, i) => {
    for (const raw of p.split("\n")) {
      const line = raw.replace(/\s+/g, " ").trim();
      if (!line) continue;
      const parts = line.length <= LONG ? [line] : (line.match(new RegExp(`.{1,${LONG}}(?:[.!?।;](?=\\s)|\\s|$)|.{1,${LONG}}`, "gu")) ?? [line]);
      for (const text of parts) if (text.trim()) out.push({ n: out.length + 1, text: text.trim(), ...(numbered ? { page: i + 1 } : {}) });
    }
  });
  return out;
}

/** Reads a file for the AI. `pages` is its text as Crate's search already has it, for files without a better way. */
export async function readForAi(file: FileRecord, blob: Blob, pages: () => Promise<string[] | null>): Promise<Reading> {
  const base = { file: { id: file.id, name: file.name, formatId: file.formatId, modifiedAt: file.modifiedAt } };
  const source = SHEET_FORMATS[file.formatId];
  if (source) {
    const { model: raw, fidelity } = readBook(new Uint8Array(await blob.arrayBuffer()), source);
    return { ...base, kind: "sheet", lines: [], ...(fidelity.lost.length && file.origin !== "crate" ? { lossy: true } : {}), ...(source === "csv" || source === "tsv" ? { book: typedBook(raw), raw } : { book: raw }) };
  }
  if (file.formatId === "sqlite" && typeof Worker !== "undefined") return { ...base, kind: "sheet", lines: [], book: await (await import("@/lib/database/database")).databaseBook(blob) };
  if (changeable(file)) {
    const { textBlocks } = await import("./blocks");
    const blocks = await textBlocks(file, blob);
    return { ...base, kind: "lines", ...(file.formatId === "pptx" ? { pages: "slide" as const } : {}), lines: blocks.map((b, i) => ({ n: i + 1, text: b.text, ...(b.page ? { page: b.page } : {}) })) };
  }
  const text = (await pages()) ?? [];
  const picture = blob.type.startsWith("image/") || ["png", "jpeg", "webp", "gif", "heic"].includes(file.formatId) ? await pictureOf(blob).catch(() => undefined) : undefined;
  const slides = file.formatId === "ppt" || file.formatId === "odp";
  return { ...base, kind: "lines", lines: linesOf(text), ...(picture ? { picture } : {}), ...(slides ? { pages: "slide" as const } : text.length > 1 || file.formatId === "pdf" ? { pages: "page" as const } : {}) };
}

/** A photo small enough to send: at most 1,568 pixels on its long side, as JPEG. */
export async function pictureOf(blob: Blob): Promise<Picture> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const data = canvas.toDataURL("image/jpeg", 0.85).split(",")[1]!;
  canvas.width = canvas.height = 0;
  return { type: "image/jpeg", data };
}

// ---------- sheets ----------

/** What each column holds, worked out by Crate, so the AI knows the whole column even when it sees part of it. */
function columnNotes(s: SheetModel, head: number | null): string[] {
  const { from, to } = tableBody(s.rows, head);
  return Array.from({ length: Math.min(40, columnCount(s.rows)) }, (_, c) => {
    const cells = s.rows.slice(from, to + 1).map((r) => r[c] ?? null);
    const filled = cells.filter((x): x is Cell => x !== null && x.v !== null && x.v !== "");
    const name = head === null ? "" : display(s.rows[head]?.[c] ?? null);
    // One of each different formula: copies of the same one down the column count once.
    const seenF = new Map<string, string>();
    s.rows.forEach((r, y) => {
      const f = r[c]?.f;
      if (!f || y < from) return;
      let same = f;
      try {
        same = moveFormula(f, -y, 0);
      } catch {
        /* kept as written */
      }
      const key = `${y > to}${same.includes("#REF!") ? f.replace(/\d+/g, (d) => (Number(d) === y + 1 ? "@" : d)) : same}`;
      if (!seenF.has(key)) seenF.set(key, `${colLetters(c)}${y + 1} =${f}`);
    });
    const formula = seenF.size ? `; formulas: ${[...seenF.values()].slice(0, 5).join(", ")}${seenF.size > 5 ? ` and ${seenF.size - 5} other kinds` : ""}` : "";
    const empty = cells.length - filled.length;
    const gaps = empty && filled.length ? `, ${empty} empty` : "";
    if (!filled.length) return `${colLetters(c)} "${name}": empty${formula}`;
    const dates = filled.filter(isDateCell);
    if (dates.length >= filled.length * 0.8) return `${colLetters(c)} "${name}": ${dates.length} dates${dates.length < filled.length ? ` and ${filled.length - dates.length} that aren't` : ""}, ${display(dates.reduce((a, b) => (a.v! <= b.v! ? a : b)))} to ${display(dates.reduce((a, b) => (a.v! >= b.v! ? a : b)))}${gaps}${formula}`;
    const nums = filled.map((x) => plainNumber(x.v)).filter((n): n is number => n !== null);
    if (nums.length >= filled.length * 0.8) {
      const asText = filled.filter((x) => typeof x.v === "string" && plainNumber(x.v) !== null).length;
      return `${colLetters(c)} "${name}": ${nums.length} numbers${nums.length < filled.length ? ` and ${filled.length - nums.length} that aren't` : ""}, ${Math.min(...nums)} to ${Math.max(...nums)}${asText ? `, ${asText === nums.length ? "all" : asText} stored as text` : ""}${gaps}${formula}`;
    }
    const seen = new Map<string, number>();
    for (const x of filled) seen.set(display(x), (seen.get(display(x)) ?? 0) + 1);
    const top = [...seen].sort((a, b) => b[1] - a[1]).slice(0, 12);
    return `${colLetters(c)} "${name}": ${filled.length} texts, ${seen.size} different${seen.size <= 60 ? `: ${top.map(([t, n]) => `${t.slice(0, 40)} (${n})`).join(", ")}${seen.size > 12 ? "…" : ""}` : ""}${gaps}${formula}`;
  });
}

function sheetText(s: SheetModel, question: string, room: number): { text: string; cut: boolean } {
  const head = headerRow(s.rows);
  const cols = Math.min(40, columnCount(s.rows));
  const row = (r: number) => `${r + 1} | ${Array.from({ length: cols }, (_, c) => display(s.rows[r]?.[c] ?? null).replace(/\s+/g, " ").slice(0, 120)).join(" | ")}`;
  const filled = s.rows.map((r, i) => (r.some((c) => c && c.v !== null && c.v !== "") ? i : -1)).filter((i) => i >= 0);
  const notes = columnNotes(s, head);
  const top = [`<sheet name="${s.name}" rows="${s.rows.length}">`, `Columns:\n${notes.join("\n")}`, `Row | ${Array.from({ length: cols }, (_, c) => colLetters(c)).join(" | ")}`];
  let left = room - top.join("\n").length;
  const all = filled.map((r) => [r, row(r)] as const);
  if (all.reduce((n, [, t]) => n + t.length + 1, 0) <= left) return { text: [...top, ...all.map(([, t]) => t), "</sheet>"].join("\n"), cut: false };
  // Too long: the top, the end, and the rows that say what was asked about.
  const ranked = rankChunks(all.map(([r, t]) => ({ fileId: "", page: r, text: t })), question, 200).map((c) => c.page!);
  const want = [...new Set([...filled.slice(0, 40), ...filled.slice(-8), ...ranked, ...filled])];
  const keep = new Set<number>();
  for (const r of want) {
    const t = row(r).length + 1;
    if (left < t) break;
    left -= t;
    keep.add(r);
  }
  const shown: string[] = [];
  let last = -1;
  for (const r of filled) {
    if (!keep.has(r)) continue;
    if (last >= 0 && r > last + 1) shown.push("…");
    shown.push(row(r));
    last = r;
  }
  return { text: [...top, ...shown, "</sheet>"].join("\n"), cut: true };
}

/** The sheet a name means: as written, or the only one there is. */
export function findSheet(book: BookModel, name: string | undefined): number {
  if (!name) return 0;
  const n = name.replace(/^'|'$/g, "").replace(/''/g, "'").trim().toLowerCase();
  const i = book.sheets.findIndex((s) => s.name.trim().toLowerCase() === n);
  return i >= 0 ? i : book.sheets.length === 1 ? 0 : -1;
}

/** Works out a formula on the sheets as they are. */
export function work(book: BookModel, formula: string, on = 0): { value: string; z?: string } | { problem: string } {
  const f = formula.trim().replace(/^=/, "");
  let z: string | undefined;
  try {
    const out = evaluate(f, (r, c, sheet) => {
      const i = findSheet(book, sheet);
      if (sheet !== undefined && i < 0) return { err: "#REF!" as const };
      const cell = book.sheets[sheet === undefined ? on : i]?.rows[r]?.[c] ?? null;
      if (!cell) return null;
      if (typeof cell.v === "number" && cell.z) z ??= cell.z;
      return cell.v;
    });
    if (out === null) return { problem: "Those cells are empty" };
    if (typeof out === "object") return { problem: out.err };
    if (typeof out !== "number") return { value: String(out) };
    const counts = /^(COUNT|ROWS|COLUMNS|MONTH|YEAR|DAY|DATEDIF|DAYS)/i.test(f);
    const plain = Math.abs(out % 1) < 1e-9 ? Math.round(out).toLocaleString("en-IN") : (Math.round(out * 100) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
    return z && !counts ? { value: display({ v: out, z }) || plain, z } : { value: plain };
  } catch (e) {
    return { problem: e instanceof Unsupported ? "Crate can't work out that formula" : "That formula isn't right" };
  }
}

// ---------- putting files in a question ----------

const attr = (s: string) => s.replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]!);
const tame = (s: string) => s.replace(/<(\/?)(file|sheet|page)\b/gi, "<$1 $2");

/** One file for the AI, in at most about `room` characters; `cut` says part of it was left out. */
export function showReading(r: Reading, at: number, question: string, room: number): { text: string; cut: boolean } {
  const open = `<file n="${at}" name="${attr(r.file.name)}">`;
  if (r.kind === "sheet") {
    const sheets = r.book!.sheets;
    const each = Math.max(1500, Math.floor(room / sheets.length));
    const parts = sheets.map((s) => sheetText(s, question, each));
    return { text: `${open}\n${tame(parts.map((p) => p.text).join("\n")).replaceAll("< sheet", "<sheet").replaceAll("</ sheet", "</sheet")}\n</file>`, cut: parts.some((p) => p.cut) };
  }
  const groups = new Map<number, Line[]>();
  for (const l of r.lines) {
    const g = l.page ?? Math.floor((l.n - 1) / 25) + 1;
    groups.set(g, [...(groups.get(g) ?? []), l]);
  }
  const body = (g: number) => {
    const lines = groups.get(g)!.map((l) => `${l.n}| ${tame(l.text)}`).join("\n");
    return r.pages ? `<${r.pages} n="${g}">\n${lines}\n</${r.pages}>` : lines;
  };
  const size = (g: number) => body(g).length + 1;
  const ids = [...groups.keys()].sort((a, b) => a - b);
  let left = room;
  let keep = new Set(ids);
  if (ids.reduce((n, g) => n + size(g), 0) > room) {
    const ranked = rankChunks(ids.map((g) => ({ fileId: r.file.id, page: g, text: groups.get(g)!.map((l) => l.text).join("\n") })), question, 60).map((c) => c.page!);
    keep = new Set();
    for (const g of [...new Set([ids[0]!, ...ranked, ...ids])]) {
      if (size(g) > left) continue;
      left -= size(g);
      keep.add(g);
    }
  }
  const text = ids.filter((g) => keep.has(g)).map(body).join("\n");
  const nothing = r.picture ? "(a picture, sent with this message)" : "(no readable text)";
  return { text: `${open}\n${text || nothing}\n</file>`, cut: keep.size < ids.length };
}

// ---------- what the AI pointed at ----------

export interface Pointer {
  /** The number it's meant to prove isn't at this place. */
  weak?: boolean;
  /** Which attached file, from 0. */
  file: number;
  spot: Spot;
  /** The words there, looked up by Crate. */
  words: string;
}

const REF = /^(?:(\d{1,2}):)?\s*(?:(\d{1,6})(?:\s*[-–]\s*(\d{1,6}))?|(?:('[^']{1,31}'|[^!:[\]]{1,31})!)?(\$?[A-Z]{1,3}\$?\d{1,7}(?::\$?[A-Z]{1,3}\$?\d{1,7})?))$/i;

/** Turns [1:12], [1:12-14] or [2:Sheet1!B7] into a real place, or null when there's no such place. */
export function pointAt(ref: string, readings: readonly Reading[]): Pointer | null {
  const m = REF.exec(ref.trim());
  if (!m) return null;
  const file = m[1] ? Number(m[1]) - 1 : 0;
  const r = readings[file];
  if (!r) return null;
  if (m[2]) {
    if (r.kind === "sheet") return null;
    const lines = r.lines.slice(Number(m[2]) - 1, Math.max(Number(m[2]), Math.min(Number(m[3] ?? m[2]), Number(m[2]) + 11)));
    if (!lines.length) return null;
    return { file, spot: { ...(lines[0]!.page ? { page: lines[0]!.page } : {}), text: lines[0]!.text }, words: lines.map((l) => l.text).join(" ") };
  }
  if (r.kind !== "sheet") return null;
  const i = findSheet(r.book!, m[4]);
  const cell = m[5]!.replace(/\$/g, "").toUpperCase();
  const at = cellAt(cell);
  if (i < 0 || !at) return null;
  const s = r.book!.sheets[i]!;
  const words: string[] = [];
  for (let y = at.r; y <= Math.min(at.r2, at.r + 5); y++) for (let x = at.c; x <= Math.min(at.c2, at.c + 5); x++) if (display(s.rows[y]?.[x] ?? null)) words.push(display(s.rows[y]![x]!));
  if (!words.length) return null;
  return { file, spot: { cell, sheet: s.name, ...(r.book!.sheets.length > 1 ? {} : { only: true }) }, words: words.join(", ") };
}

/** Everything a file says, for checking a number against it. */
export function allText(r: Reading): string {
  if (r.kind === "lines") return r.lines.map((l) => l.text).join("\n");
  return r.book!.sheets.map((s) => s.rows.map((row) => row.map((c) => (c ? `${display(c)} ${typeof c.v === "number" ? c.v : ""}` : "")).join(" ")).join("\n")).join("\n");
}

/** The numbers written in some text, without their commas: "₹18,500.00" gives 18500. */
export function numbersIn(text: string): string[] {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(([n]) => n.replace(/,/g, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(/^0+(?=\d)/, ""));
}

/** Numbers in an answer that are in none of the files (nor in the question): the ones to look at twice. */
export function strangeNumbers(answer: string, known: string): Set<string> {
  const have = new Set(numbersIn(known));
  // Long ones may be written with other spacing (a phone or account number).
  const flat = known.replace(/[\s,.-]/g, "");
  const out = new Set<string>();
  for (const [n] of answer.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const bare = numbersIn(n)[0]!;
    const digits = bare.replace(/\D/g, "");
    if (digits.length < 3 || have.has(bare) || (digits.length > 5 && flat.includes(digits))) continue;
    out.add(n);
  }
  return out;
}

/**
 * Checks a source against the words it's meant to back. An AI sometimes points a line too high or
 * too low: when the numbers it mentions are in one other line, the source is moved there. When they
 * aren't at the place it points to at all, the source is marked, so nobody takes it for proof.
 */
export function checkedPointers(said: string, at: readonly Pointer[], readings: readonly Reading[]): Pointer[] {
  const clause = said.replace(/[*_`#]/g, "").split(/(?<=[.!?;])\s+|\n/).at(-1) ?? "";
  const nums = [...new Set(numbersIn(clause))];
  if (!nums.length || at.some((p) => readings[p.file]?.kind !== "lines")) return [...at];
  const there = new Set(at.flatMap((p) => numbersIn(p.words)));
  if (nums.some((n) => there.has(n))) return [...at];
  const words = new Set(clause.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []);
  const file = at[0]!.file;
  const fits = readings[file]!.lines.filter((l) => {
    const has = new Set(numbersIn(l.text));
    return nums.every((n) => has.has(n)) && (l.text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).some((w) => words.has(w));
  });
  if (at.length === 1 && fits.length === 1) return [{ file, spot: { ...(fits[0]!.page ? { page: fits[0]!.page } : {}), text: fits[0]!.text }, words: fits[0]!.text }];
  return nums.some((n) => n.length > 2) ? at.map((p) => ({ ...p, weak: true })) : [...at];
}
