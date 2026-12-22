/**
 * A small spreadsheet formula engine for the editor: references (A1, $A$1, A1:B9, Sheet2!A1,
 * 'My sheet'!A1:B9), arithmetic, comparison, "&", and the functions listed in FUNCTIONS. Anything
 * else (named ranges, whole-column references, functions not listed) is reported as unsupported,
 * and the caller keeps that cell's last calculated result instead of guessing.
 *
 * Written for Crate; no formula library is used (the full-featured ones are GPL or paid).
 */

import * as XLSX from "xlsx";

export type Scalar = number | string | boolean | null;
/** Excel error values, kept as their display text. */
export type ErrorCode = "#DIV/0!" | "#VALUE!" | "#REF!" | "#NAME?" | "#NUM!" | "#N/A" | "#CYCLE!";
type Err = { err: ErrorCode };
type Grid = { grid: Value[][] };
type Value = Scalar | Err;
type Result = Value | Grid;

export class Unsupported extends Error {}

/** Reads a cell; `sheet` is set for references to another sheet. */
export type Getter = (r: number, c: number, sheet?: string) => Scalar | { err: ErrorCode };

const isErr = (v: unknown): v is Err => typeof v === "object" && v !== null && "err" in v;
const isGrid = (v: unknown): v is Grid => typeof v === "object" && v !== null && "grid" in v;

// ---------------------------------------------------------------------------------------------
// Tokens

type Tok =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "bool"; v: boolean }
  | { t: "ref"; r: number; c: number; r2?: number; c2?: number; sheet?: string }
  | { t: "fn"; name: string }
  | { t: "op"; v: string }
  | { t: "err"; v: ErrorCode };

const REF = /^\$?([A-Z]{1,3})\$?(\d{1,7})/i;

export function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function colLetters(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const rest = src.slice(i);
    if (ch === '"') {
      let s = "";
      i++;
      for (;;) {
        if (i >= src.length) throw new Unsupported("Unclosed text");
        if (src[i] === '"') {
          if (src[i + 1] === '"') {
            s += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        s += src[i++];
      }
      out.push({ t: "str", v: s });
      continue;
    }
    let sheet: string | undefined;
    const qualified = /^(?:'((?:[^']|'')+)'|([A-Z_][\w.]*))!/i.exec(rest);
    if (qualified) {
      sheet = qualified[1] !== undefined ? qualified[1].replace(/''/g, "'") : qualified[2]!;
      i += qualified[0].length;
      const r = REF.exec(src.slice(i));
      if (!r) throw new Unsupported("Only cell references can follow a sheet name");
    } else if (ch === "'") throw new Unsupported("Unexpected quote");
    const here = src.slice(i);
    const num = sheet === undefined ? /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest) : null;
    if (num) {
      out.push({ t: "num", v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const fn = sheet === undefined ? /^([A-Z][A-Z0-9.]*)\s*\(/i.exec(rest) : null;
    if (fn) {
      out.push({ t: "fn", name: fn[1]!.toUpperCase() });
      i += fn[0].length;
      continue;
    }
    const ref = REF.exec(here);
    if (ref && !/^[A-Z0-9_]/i.test(here.slice(ref[0].length))) {
      const a = { r: Number(ref[2]) - 1, c: colIndex(ref[1]!) };
      i += ref[0].length;
      const tail = src.slice(i);
      const ref2 = tail.startsWith(":") ? REF.exec(tail.slice(1)) : null;
      if (ref2) {
        i += 1 + ref2[0].length;
        out.push({ t: "ref", ...a, r2: Number(ref2[2]) - 1, c2: colIndex(ref2[1]!), ...(sheet ? { sheet } : {}) });
      } else out.push({ t: "ref", ...a, ...(sheet ? { sheet } : {}) });
      continue;
    }
    const code = /^#(REF!|DIV\/0!|VALUE!|NAME\?|NUM!|N\/A)/i.exec(rest);
    if (code) {
      out.push({ t: "err", v: code[0].toUpperCase() as ErrorCode });
      i += code[0].length;
      continue;
    }
    const word = /^(TRUE|FALSE)(?![\w(])/i.exec(rest);
    if (word) {
      out.push({ t: "bool", v: word[1]!.toUpperCase() === "TRUE" });
      i += word[0].length;
      continue;
    }
    const op = /^(<>|<=|>=|[-+*/^&=<>(),%])/.exec(rest);
    if (op) {
      out.push({ t: "op", v: op[0] });
      i += op[0].length;
      continue;
    }
    throw new Unsupported(`"${rest.slice(0, 12)}" isn't supported`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Parser: precedence from lowest: comparison, &, + -, * /, ^, unary -, %.

type Node =
  | { k: "lit"; v: Scalar }
  | { k: "err"; v: ErrorCode }
  | { k: "ref"; r: number; c: number; r2?: number; c2?: number; sheet?: string }
  | { k: "un"; op: string; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "call"; name: string; args: Node[] };

function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (...ops: string[]) => {
    const t = peek();
    return t?.t === "op" && ops.includes(t.v);
  };
  const expect = (v: string) => {
    if (!isOp(v)) throw new Unsupported(`Expected "${v}"`);
    p++;
  };
  const level = (ops: string[], next: () => Node) => (): Node => {
    let a = next();
    while (isOp(...ops)) {
      const op = (toks[p++] as { v: string }).v;
      a = { k: "bin", op, a, b: next() };
    }
    return a;
  };
  const primary = (): Node => {
    const t = toks[p++];
    if (!t) throw new Unsupported("Formula ends early");
    if (t.t === "num" || t.t === "str" || t.t === "bool") return { k: "lit", v: t.v };
    if (t.t === "err") return { k: "err", v: t.v };
    if (t.t === "ref") return { k: "ref", r: t.r, c: t.c, ...(t.r2 !== undefined ? { r2: t.r2, c2: t.c2! } : {}), ...(t.sheet ? { sheet: t.sheet } : {}) };
    if (t.t === "fn") {
      const args: Node[] = [];
      if (!isOp(")")) {
        for (;;) {
          args.push(isOp(",", ")") ? { k: "lit", v: null } : comparison());
          if (isOp(",")) p++;
          else break;
        }
      }
      expect(")");
      return { k: "call", name: t.name, args };
    }
    if (t.v === "(") {
      const e = comparison();
      expect(")");
      return e;
    }
    throw new Unsupported(`Unexpected "${t.v}"`);
  };
  const percent = (): Node => {
    let a = primary();
    while (isOp("%")) {
      p++;
      a = { k: "un", op: "%", a };
    }
    return a;
  };
  const unary = (): Node => {
    if (isOp("-", "+")) {
      const op = (toks[p++] as { v: string }).v;
      return { k: "un", op, a: unary() };
    }
    return percent();
  };
  const power = level(["^"], unary);
  const product = level(["*", "/"], power);
  const sum = level(["+", "-"], product);
  const concat = level(["&"], sum);
  const comparison: () => Node = level(["=", "<>", "<", ">", "<=", ">="], concat);
  const root = comparison();
  if (p < toks.length) throw new Unsupported("Unexpected text after the formula");
  return root;
}

// ---------------------------------------------------------------------------------------------
// Evaluation

const err = (e: ErrorCode): Err => ({ err: e });

function toNum(v: Value): number | Err {
  if (isErr(v)) return v;
  if (v === null) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const t = v.trim();
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : err("#VALUE!");
}

const toText = (v: Scalar): string => (v === null ? "" : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : typeof v === "number" ? String(tidy(v)) : v);

function toBool(v: Value): boolean | Err {
  if (isErr(v)) return v;
  if (typeof v === "string") {
    const u = v.toUpperCase();
    return u === "TRUE" ? true : u === "FALSE" ? false : err("#VALUE!");
  }
  return Boolean(v);
}

/** Rounds away binary noise the way spreadsheets show it (15 significant digits). */
const tidy = (n: number) => (Number.isFinite(n) ? Number(n.toPrecision(15)) : n);

/** Every value in the arguments, ranges flattened; `fromRange` says whether it came from a range. */
function* values(args: Result[]): Generator<{ v: Value; fromRange: boolean }> {
  for (const a of args) {
    if (isGrid(a)) for (const row of a.grid) for (const v of row) yield { v, fromRange: true };
    else yield { v: a, fromRange: false };
  }
}

/** Numbers for SUM-style functions: in ranges only numbers count; typed arguments are coerced. */
function numbers(args: Result[]): number[] | Err {
  const out: number[] = [];
  for (const { v, fromRange } of values(args)) {
    if (isErr(v)) return v;
    if (fromRange) {
      if (typeof v === "number") out.push(v);
    } else {
      const n = toNum(v);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return out;
}

function compare(a: Scalar, b: Scalar): number {
  const rank = (v: Scalar) => (typeof v === "number" || v === null ? 0 : typeof v === "string" ? 1 : 2);
  if (a === null && typeof b === "string") a = "";
  if (b === null && typeof a === "string") b = "";
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, undefined, { sensitivity: "base" });
  return Number(a ?? 0) - Number(b ?? 0);
}

/** COUNTIF/SUMIF criteria: a value, or text like ">5", "<>x", "=apple", with * and ? wildcards. */
function criterion(c: Value): (v: Value) => boolean {
  if (isErr(c)) return () => false;
  if (typeof c !== "string") return (v) => !isErr(v) && v !== null && compare(v, c) === 0;
  const m = /^(<>|<=|>=|=|<|>)?(.*)$/s.exec(c)!;
  const op = m[1] ?? "=";
  const raw = m[2]!;
  const n = raw.trim() !== "" && Number.isFinite(Number(raw)) ? Number(raw) : null;
  const target: Scalar = n ?? raw;
  const wild = typeof target === "string" && /[*?]/.test(target) ? new RegExp(`^${target.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i") : null;
  return (v) => {
    if (isErr(v)) return false;
    if (op === "=" && raw === "") return v === null || v === "";
    if (op === "<>" && raw === "") return v !== null && v !== "";
    if (v === null) return op === "<>";
    if (wild && (op === "=" || op === "<>")) return wild.test(toText(v)) === (op === "=");
    if (typeof target === "number" && typeof v !== "number") return op === "<>";
    const d = compare(v, target);
    return op === "=" ? d === 0 : op === "<>" ? d !== 0 : op === "<" ? d < 0 : op === ">" ? d > 0 : op === "<=" ? d <= 0 : d >= 0;
  };
}

type Fn = (args: Result[], raw: Node[], ev: (n: Node) => Result) => Value;

const scalar = (r: Result): Value => (isGrid(r) ? (r.grid[0]?.[0] ?? null) : r);
const num1 = (args: Result[], i: number, fallback?: number): number | Err => (args[i] === undefined && fallback !== undefined ? fallback : toNum(scalar(args[i] ?? null)));
const withNums = (args: Result[], f: (n: number[]) => Value): Value => {
  const n = numbers(args);
  return isErr(n) ? n : f(n);
};
const roundTo = (mode: "near" | "up" | "down"): Fn => (args) => {
  const x = num1(args, 0);
  const d = num1(args, 1, 0);
  if (isErr(x)) return x;
  if (isErr(d)) return d;
  const k = 10 ** Math.trunc(d);
  const s = Math.abs(x) * k;
  const r = mode === "near" ? Math.round(Number(s.toPrecision(15))) : mode === "up" ? Math.ceil(Number(s.toPrecision(15))) : Math.floor(Number(s.toPrecision(15)));
  return (Math.sign(x) * r) / k;
};
const text1 = (args: Result[], i: number): string | Err => {
  const v = scalar(args[i] ?? null);
  return isErr(v) ? v : toText(v);
};

const FUNCTIONS: Record<string, Fn> = {
  SUM: (a) => withNums(a, (n) => n.reduce((s, x) => s + x, 0)),
  PRODUCT: (a) => withNums(a, (n) => n.reduce((s, x) => s * x, 1)),
  AVERAGE: (a) => withNums(a, (n) => (n.length ? n.reduce((s, x) => s + x, 0) / n.length : err("#DIV/0!"))),
  MIN: (a) => withNums(a, (n) => (n.length ? Math.min(...n) : 0)),
  MAX: (a) => withNums(a, (n) => (n.length ? Math.max(...n) : 0)),
  COUNT: (a) => [...values(a)].filter(({ v, fromRange }) => typeof v === "number" || (!fromRange && !isErr(toNum(v)) && v !== null)).length,
  COUNTA: (a) => [...values(a)].filter(({ v }) => v !== null && v !== "").length,
  COUNTBLANK: (a) => [...values(a)].filter(({ v }) => v === null || v === "").length,
  ABS: (a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : Math.abs(x);
  },
  SQRT: (a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : x < 0 ? err("#NUM!") : Math.sqrt(x);
  },
  INT: (a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : Math.floor(x);
  },
  MOD: (a) => {
    const x = num1(a, 0);
    const d = num1(a, 1);
    if (isErr(x)) return x;
    if (isErr(d)) return d;
    return d === 0 ? err("#DIV/0!") : x - d * Math.floor(x / d);
  },
  POWER: (a) => {
    const x = num1(a, 0);
    const y = num1(a, 1);
    if (isErr(x)) return x;
    if (isErr(y)) return y;
    const r = x ** y;
    return Number.isFinite(r) ? r : err("#NUM!");
  },
  ROUND: roundTo("near"),
  ROUNDUP: roundTo("up"),
  ROUNDDOWN: roundTo("down"),
  IF: (_a, raw, ev) => {
    const c = toBool(scalar(ev(raw[0] ?? { k: "lit", v: false })));
    if (isErr(c)) return c;
    const branch = c ? raw[1] : raw[2];
    return branch ? scalar(ev(branch)) : c;
  },
  IFERROR: (_a, raw, ev) => {
    const v = scalar(ev(raw[0] ?? { k: "lit", v: null }));
    return isErr(v) ? scalar(ev(raw[1] ?? { k: "lit", v: "" })) : v;
  },
  AND: (a) => {
    for (const { v } of values(a)) {
      const b = toBool(v);
      if (isErr(b)) return b;
      if (!b) return false;
    }
    return true;
  },
  OR: (a) => {
    for (const { v } of values(a)) {
      const b = toBool(v);
      if (isErr(b)) return b;
      if (b) return true;
    }
    return false;
  },
  NOT: (a) => {
    const b = toBool(scalar(a[0] ?? null));
    return isErr(b) ? b : !b;
  },
  CONCAT: (a) => {
    let s = "";
    for (const { v } of values(a)) {
      if (isErr(v)) return v;
      s += toText(v);
    }
    return s;
  },
  LEN: (a) => {
    const t = text1(a, 0);
    return isErr(t) ? t : t.length;
  },
  UPPER: (a) => {
    const t = text1(a, 0);
    return isErr(t) ? t : t.toUpperCase();
  },
  LOWER: (a) => {
    const t = text1(a, 0);
    return isErr(t) ? t : t.toLowerCase();
  },
  TRIM: (a) => {
    const t = text1(a, 0);
    return isErr(t) ? t : t.trim().replace(/ {2,}/g, " ");
  },
  LEFT: (a) => {
    const t = text1(a, 0);
    const n = num1(a, 1, 1);
    if (isErr(t)) return t;
    if (isErr(n)) return n;
    return n < 0 ? err("#VALUE!") : t.slice(0, n);
  },
  RIGHT: (a) => {
    const t = text1(a, 0);
    const n = num1(a, 1, 1);
    if (isErr(t)) return t;
    if (isErr(n)) return n;
    return n < 0 ? err("#VALUE!") : n === 0 ? "" : t.slice(-n);
  },
  MID: (a) => {
    const t = text1(a, 0);
    const s = num1(a, 1);
    const n = num1(a, 2);
    if (isErr(t)) return t;
    if (isErr(s)) return s;
    if (isErr(n)) return n;
    return s < 1 || n < 0 ? err("#VALUE!") : t.slice(s - 1, s - 1 + n);
  },
  COUNTIF: (a) => {
    if (!isGrid(a[0])) return err("#VALUE!");
    const test = criterion(scalar(a[1] ?? null));
    return a[0].grid.flat().filter(test).length;
  },
  SUMIF: (a) => {
    if (!isGrid(a[0])) return err("#VALUE!");
    const test = criterion(scalar(a[1] ?? null));
    const range = a[0].grid;
    const sums = isGrid(a[2]) ? a[2].grid : range;
    let s = 0;
    range.forEach((row, r) =>
      row.forEach((v, c) => {
        const x = sums[r]?.[c] ?? null;
        if (test(v) && typeof x === "number") s += x;
      }),
    );
    return s;
  },
  AVERAGEIF: (a) => {
    if (!isGrid(a[0])) return err("#VALUE!");
    const test = criterion(scalar(a[1] ?? null));
    const range = a[0].grid;
    const from = isGrid(a[2]) ? a[2].grid : range;
    const hits: number[] = [];
    range.forEach((row, r) =>
      row.forEach((v, c) => {
        const x = from[r]?.[c] ?? null;
        if (test(v) && typeof x === "number") hits.push(x);
      }),
    );
    return hits.length ? hits.reduce((s, x) => s + x, 0) / hits.length : err("#DIV/0!");
  },
  TODAY: () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000) + 25_569,
};
FUNCTIONS.CONCATENATE = FUNCTIONS.CONCAT!;

// ---------------------------------------------------------------------------------------------
// Lookups, conditional maths, text and dates (the ones people reach for most in Google Sheets)

const gridOf = (r: Result | undefined): Value[][] | null => (r === undefined ? null : isGrid(r) ? r.grid : [[r]]);
const DAY_MS = 86_400_000;
/** Spreadsheet date serials count days from 30 Dec 1899. */
const toSerial = (d: Date) => (d.getTime() - Date.UTC(1899, 11, 30)) / DAY_MS;
const fromSerial = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * DAY_MS);
const num1Fn = (f: (x: number) => number | Err): Fn => (a) => {
  const x = num1(a, 0);
  if (isErr(x)) return x;
  const r = f(x);
  return isErr(r) ? r : Number.isFinite(r) ? r : err("#NUM!");
};
const text1Fn = (f: (t: string) => Value): Fn => (a) => {
  const t = text1(a, 0);
  return isErr(t) ? t : f(t);
};
/** Finds `key` in a list: exact (0), largest not above (1, sorted ascending), or smallest not below (-1). */
function matchIn(list: Value[], key: Value, mode: number): number {
  if (isErr(key)) return -1;
  if (mode === 0) {
    const test = typeof key === "string" && /[*?]/.test(key) ? criterion(key) : (v: Value) => !isErr(v) && v !== null && compare(v, key) === 0;
    return list.findIndex(test);
  }
  let best = -1;
  list.forEach((v, i) => {
    if (isErr(v) || v === null) return;
    const d = compare(v, key);
    if (mode > 0 ? d <= 0 : d >= 0) {
      if (best < 0 || (mode > 0 ? compare(v, list[best] as Scalar) >= 0 : compare(v, list[best] as Scalar) <= 0)) best = i;
    }
  });
  return best;
}
/** SUMIFS-style pairs: (range, criterion), (range, criterion)… All ranges must be the same size. */
function multiTest(a: Result[], from: number): ((r: number, c: number) => boolean) | Err {
  const tests: { grid: Value[][]; test: (v: Value) => boolean }[] = [];
  for (let i = from; i < a.length; i += 2) {
    const g = gridOf(a[i]);
    if (!g || a[i + 1] === undefined) return err("#VALUE!");
    tests.push({ grid: g, test: criterion(scalar(a[i + 1]!)) });
  }
  return (r, c) => tests.every(({ grid, test }) => test(grid[r]?.[c] ?? null));
}
const ifs = (pick: (hits: number[]) => Value): Fn => (a) => {
  const target = gridOf(a[0]);
  if (!target) return err("#VALUE!");
  const test = multiTest(a, 1);
  if (isErr(test)) return test;
  const hits: number[] = [];
  target.forEach((row, r) => row.forEach((v, c) => typeof v === "number" && test(r, c) && hits.push(v)));
  return pick(hits);
};

Object.assign(FUNCTIONS, {
  VLOOKUP: ((a) => {
    const key = scalar(a[0] ?? null);
    const table = gridOf(a[1]);
    const col = num1(a, 2);
    const approx = a[3] === undefined ? true : toBool(scalar(a[3]));
    if (!table || isErr(col) || isErr(approx)) return err("#VALUE!");
    if (col < 1 || col > (table[0]?.length ?? 0)) return err("#REF!");
    const i = matchIn(table.map((row) => row[0] ?? null), key, approx ? 1 : 0);
    return i < 0 ? err("#N/A") : (table[i]![col - 1] ?? null);
  }) as Fn,
  HLOOKUP: ((a) => {
    const key = scalar(a[0] ?? null);
    const table = gridOf(a[1]);
    const row = num1(a, 2);
    const approx = a[3] === undefined ? true : toBool(scalar(a[3]));
    if (!table || isErr(row) || isErr(approx)) return err("#VALUE!");
    if (row < 1 || row > table.length) return err("#REF!");
    const i = matchIn(table[0] ?? [], key, approx ? 1 : 0);
    return i < 0 ? err("#N/A") : (table[row - 1]![i] ?? null);
  }) as Fn,
  XLOOKUP: ((a, raw, ev) => {
    const key = scalar(a[0] ?? null);
    const look = gridOf(a[1])?.flat();
    const back = gridOf(a[2])?.flat();
    if (!look || !back) return err("#VALUE!");
    const i = matchIn(look, key, 0);
    if (i >= 0) return back[i] ?? null;
    return raw[3] ? scalar(ev(raw[3])) : err("#N/A");
  }) as Fn,
  MATCH: ((a) => {
    const list = gridOf(a[1])?.flat();
    const mode = num1(a, 2, 1);
    if (!list || isErr(mode)) return err("#VALUE!");
    const i = matchIn(list, scalar(a[0] ?? null), Math.sign(mode));
    return i < 0 ? err("#N/A") : i + 1;
  }) as Fn,
  INDEX: ((a) => {
    const g = gridOf(a[0]);
    const r = num1(a, 1, 1);
    const c = num1(a, 2, 1);
    if (!g || isErr(r) || isErr(c)) return err("#VALUE!");
    // A single row or column takes one index, as in INDEX(A1:A9, 3).
    const [rr, cc] = g.length === 1 && a[2] === undefined ? [1, r] : [r, c];
    const v = g[rr - 1]?.[cc - 1];
    return v === undefined ? err("#REF!") : v;
  }) as Fn,
  MEDIAN: ((a) => withNums(a, (n) => {
    if (!n.length) return err("#NUM!");
    const s = [...n].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
  })) as Fn,
  STDEV: ((a) => withNums(a, (n) => {
    if (n.length < 2) return err("#DIV/0!");
    const mean = n.reduce((s, x) => s + x, 0) / n.length;
    return Math.sqrt(n.reduce((s, x) => s + (x - mean) ** 2, 0) / (n.length - 1));
  })) as Fn,
  LARGE: ((a) => {
    const n = numbers([a[0] ?? null]);
    const k = num1(a, 1);
    if (isErr(n)) return n;
    if (isErr(k)) return k;
    const s = [...n].sort((x, y) => y - x);
    return k < 1 || k > s.length ? err("#NUM!") : s[k - 1]!;
  }) as Fn,
  SMALL: ((a) => {
    const n = numbers([a[0] ?? null]);
    const k = num1(a, 1);
    if (isErr(n)) return n;
    if (isErr(k)) return k;
    const s = [...n].sort((x, y) => x - y);
    return k < 1 || k > s.length ? err("#NUM!") : s[k - 1]!;
  }) as Fn,
  SUMIFS: ifs((h) => h.reduce((s, x) => s + x, 0)),
  AVERAGEIFS: ifs((h) => (h.length ? h.reduce((s, x) => s + x, 0) / h.length : err("#DIV/0!"))),
  MAXIFS: ifs((h) => (h.length ? Math.max(...h) : 0)),
  MINIFS: ifs((h) => (h.length ? Math.min(...h) : 0)),
  COUNTIFS: ((a) => {
    const first = gridOf(a[0]);
    if (!first) return err("#VALUE!");
    const test = multiTest(a, 0);
    if (isErr(test)) return test;
    let n = 0;
    first.forEach((row, r) => row.forEach((_v, c) => test(r, c) && n++));
    return n;
  }) as Fn,
  SUMPRODUCT: ((a) => {
    const gs = a.map(gridOf);
    if (gs.some((g) => !g)) return err("#VALUE!");
    const first = gs[0]!;
    let s = 0;
    first.forEach((row, r) =>
      row.forEach((_v, c) => {
        let p = 1;
        for (const g of gs) {
          const v = g![r]?.[c];
          p *= typeof v === "number" ? v : 0;
        }
        s += p;
      }),
    );
    return s;
  }) as Fn,
  CEILING: ((a) => {
    const x = num1(a, 0);
    const m = num1(a, 1, 1);
    if (isErr(x)) return x;
    if (isErr(m)) return m;
    return m === 0 ? 0 : Math.ceil(x / m) * m;
  }) as Fn,
  FLOOR: ((a) => {
    const x = num1(a, 0);
    const m = num1(a, 1, 1);
    if (isErr(x)) return x;
    if (isErr(m)) return m;
    return m === 0 ? err("#DIV/0!") : Math.floor(x / m) * m;
  }) as Fn,
  SIGN: num1Fn(Math.sign),
  EXP: num1Fn(Math.exp),
  LN: num1Fn((x) => (x <= 0 ? err("#NUM!") : Math.log(x))),
  LOG10: num1Fn((x) => (x <= 0 ? err("#NUM!") : Math.log10(x))),
  PI: (() => Math.PI) as Fn,
  PROPER: text1Fn((t) => t.toLowerCase().replace(/(^|[^\p{L}'])(\p{L})/gu, (_m, p: string, ch: string) => p + ch.toUpperCase())),
  REPT: ((a) => {
    const t = text1(a, 0);
    const n = num1(a, 1);
    if (isErr(t)) return t;
    if (isErr(n)) return n;
    return n < 0 || t.length * n > 32_767 ? err("#VALUE!") : t.repeat(Math.floor(n));
  }) as Fn,
  SUBSTITUTE: ((a) => {
    const t = text1(a, 0);
    const from = text1(a, 1);
    const to = text1(a, 2);
    const nth = a[3] === undefined ? null : num1(a, 3);
    if (isErr(t)) return t;
    if (isErr(from)) return from;
    if (isErr(to)) return to;
    if (isErr(nth)) return nth;
    if (!from) return t;
    if (nth === null) return t.split(from).join(to);
    let i = -1;
    for (let k = 0; k < nth; k++) {
      i = t.indexOf(from, i + 1);
      if (i < 0) return t;
    }
    return t.slice(0, i) + to + t.slice(i + from.length);
  }) as Fn,
  FIND: ((a) => {
    const what = text1(a, 0);
    const t = text1(a, 1);
    const from = num1(a, 2, 1);
    if (isErr(what)) return what;
    if (isErr(t)) return t;
    if (isErr(from)) return from;
    const i = t.indexOf(what, from - 1);
    return i < 0 ? err("#VALUE!") : i + 1;
  }) as Fn,
  SEARCH: ((a) => {
    const what = text1(a, 0);
    const t = text1(a, 1);
    const from = num1(a, 2, 1);
    if (isErr(what)) return what;
    if (isErr(t)) return t;
    if (isErr(from)) return from;
    const i = t.toLowerCase().indexOf(what.toLowerCase(), from - 1);
    return i < 0 ? err("#VALUE!") : i + 1;
  }) as Fn,
  TEXTJOIN: ((a) => {
    const sep = text1(a, 0);
    const skip = toBool(scalar(a[1] ?? true));
    if (isErr(sep)) return sep;
    if (isErr(skip)) return skip;
    const parts: string[] = [];
    for (const { v } of values(a.slice(2))) {
      if (isErr(v)) return v;
      const t = toText(v);
      if (!(skip && t === "")) parts.push(t);
    }
    return parts.join(sep);
  }) as Fn,
  VALUE: ((a) => toNum(scalar(a[0] ?? null))) as Fn,
  ISBLANK: ((a) => {
    const v = scalar(a[0] ?? null);
    return v === null;
  }) as Fn,
  ISNUMBER: ((a) => typeof scalar(a[0] ?? null) === "number") as Fn,
  ISTEXT: ((a) => typeof scalar(a[0] ?? null) === "string") as Fn,
  ISERROR: ((a) => isErr(scalar(a[0] ?? null))) as Fn,
  IFS: ((_a, raw, ev) => {
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const c = toBool(scalar(ev(raw[i]!)));
      if (isErr(c)) return c;
      if (c) return scalar(ev(raw[i + 1]!));
    }
    return err("#N/A");
  }) as Fn,
  SWITCH: ((_a, raw, ev) => {
    const v = scalar(ev(raw[0] ?? { k: "lit", v: null }));
    if (isErr(v)) return v;
    let i = 1;
    for (; i + 1 < raw.length; i += 2) {
      const c = scalar(ev(raw[i]!));
      if (!isErr(c) && compare(v, c) === 0) return scalar(ev(raw[i + 1]!));
    }
    return i < raw.length ? scalar(ev(raw[i]!)) : err("#N/A");
  }) as Fn,
  DATE: ((a) => {
    const y = num1(a, 0);
    const m = num1(a, 1);
    const d = num1(a, 2);
    if (isErr(y)) return y;
    if (isErr(m)) return m;
    if (isErr(d)) return d;
    return toSerial(new Date(Date.UTC(y < 1900 ? y + 1900 : y, m - 1, d)));
  }) as Fn,
  YEAR: num1Fn((x) => fromSerial(x).getUTCFullYear()),
  MONTH: num1Fn((x) => fromSerial(x).getUTCMonth() + 1),
  DAY: num1Fn((x) => fromSerial(x).getUTCDate()),
  WEEKDAY: num1Fn((x) => fromSerial(x).getUTCDay() + 1),
  NOW: (() => (Date.now() - new Date().getTimezoneOffset() * 60_000) / DAY_MS + 25_569) as Fn,
  DAYS: ((a) => {
    const end = num1(a, 0);
    const start = num1(a, 1);
    if (isErr(end)) return end;
    if (isErr(start)) return start;
    return Math.floor(end) - Math.floor(start);
  }) as Fn,
} satisfies Record<string, Fn>);

// ---------------------------------------------------------------------------------------------
// More of what Excel and Sheets offer: text, dates, finance, statistics and maths.

const nums = (a: Result[]): number[] | Err => numbers(a);
const twoNums = (a: Result[], f: (x: number, y: number) => Value): Value => {
  const x = num1(a, 0);
  const y = num1(a, 1);
  return isErr(x) ? x : isErr(y) ? y : f(x, y);
};
const sorted = (n: number[]) => n.slice().sort((x, y) => x - y);
/** PERCENTILE.INC: linear interpolation between the closest ranks. */
const percentile = (n: number[], k: number): Value => {
  if (!n.length || k < 0 || k > 1) return err("#NUM!");
  const s = sorted(n);
  const pos = (s.length - 1) * k;
  const lo = Math.floor(pos);
  return s[lo]! + (s[Math.min(lo + 1, s.length - 1)]! - s[lo]!) * (pos - lo);
};
const variance = (n: number[], sample: boolean): number | Err => {
  if (n.length < (sample ? 2 : 1)) return err("#DIV/0!");
  const m = n.reduce((t, x) => t + x, 0) / n.length;
  return n.reduce((t, x) => t + (x - m) ** 2, 0) / (n.length - (sample ? 1 : 0));
};
const isWeekend = (serial: number) => [0, 6].includes(fromSerial(serial).getUTCDay());
const addMonths = (serial: number, months: number) => {
  const d = fromSerial(serial);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return toSerial(new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d.getUTCDate(), last))));
};
const factorial = (n: number) => {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
};
const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
/** Payment-style finance functions share one formula (Excel's, with type 0 or 1). */
const fin = (rate: number, n: number, pmt: number, pv: number, fv: number, type: number) => (rate === 0 ? pv + pmt * n + fv : pv * (1 + rate) ** n + pmt * (1 + rate * type) * (((1 + rate) ** n - 1) / rate) + fv);

Object.assign(FUNCTIONS, {
  TEXT: ((a) => {
    const v = scalar(a[0] ?? null);
    const f = text1(a, 1);
    if (isErr(v)) return v;
    if (isErr(f)) return f;
    if (typeof v !== "number") return toText(v);
    try {
      return XLSX.SSF.format(f, v);
    } catch {
      return err("#VALUE!");
    }
  }) as Fn,
  CHOOSE: ((_a, raw, ev) => {
    const i = toNum(scalar(ev(raw[0] ?? { k: "lit", v: null })));
    if (isErr(i)) return i;
    const pick = raw[Math.trunc(i)];
    return i >= 1 && pick && Math.trunc(i) < raw.length ? scalar(ev(pick)) : err("#VALUE!");
  }) as Fn,
  IFNA: ((_a, raw, ev) => {
    const v = scalar(ev(raw[0] ?? { k: "lit", v: null }));
    return isErr(v) && v.err === "#N/A" ? scalar(ev(raw[1] ?? { k: "lit", v: "" })) : v;
  }) as Fn,
  NA: (() => err("#N/A")) as Fn,
  ISNA: ((a) => {
    const v = scalar(a[0] ?? null);
    return isErr(v) && v.err === "#N/A";
  }) as Fn,
  ISERR: ((a) => {
    const v = scalar(a[0] ?? null);
    return isErr(v) && v.err !== "#N/A";
  }) as Fn,
  ISLOGICAL: ((a) => typeof scalar(a[0] ?? null) === "boolean") as Fn,
  ISEVEN: ((a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : Math.trunc(x) % 2 === 0;
  }) as Fn,
  ISODD: ((a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : Math.trunc(x) % 2 !== 0;
  }) as Fn,
  XOR: ((a) => {
    let n = 0;
    for (const { v } of values(a)) {
      const b = toBool(v);
      if (isErr(b)) return b;
      if (b) n++;
    }
    return n % 2 === 1;
  }) as Fn,
  TRUNC: ((a) => {
    const x = num1(a, 0);
    const d = num1(a, 1, 0);
    if (isErr(x)) return x;
    if (isErr(d)) return d;
    const k = 10 ** Math.trunc(d);
    return Math.trunc(x * k) / k;
  }) as Fn,
  LOG: ((a) => {
    const x = num1(a, 0);
    const b = num1(a, 1, 10);
    if (isErr(x)) return x;
    if (isErr(b)) return b;
    return x <= 0 || b <= 0 || b === 1 ? err("#NUM!") : Math.log(x) / Math.log(b);
  }) as Fn,
  MROUND: ((a) => twoNums(a, (x, m) => (m === 0 ? 0 : Math.sign(x) !== Math.sign(m) && x !== 0 ? err("#NUM!") : Math.round(x / m) * m))) as Fn,
  EVEN: num1Fn((x) => Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2),
  ODD: num1Fn((x) => {
    const n = Math.ceil(Math.abs(x));
    return Math.sign(x || 1) * (n % 2 === 1 ? n : n + 1);
  }),
  FACT: num1Fn((x) => (x < 0 ? err("#NUM!") : factorial(Math.trunc(x)))),
  COMBIN: ((a) => twoNums(a, (n, k) => (k < 0 || n < k ? err("#NUM!") : Math.round(factorial(Math.trunc(n)) / (factorial(Math.trunc(k)) * factorial(Math.trunc(n) - Math.trunc(k))))))) as Fn,
  GCD: ((a) => withNums(a, (n) => n.reduce((g, x) => gcd(g, Math.trunc(Math.abs(x))), 0))) as Fn,
  LCM: ((a) => withNums(a, (n) => n.reduce((l, x) => (l * Math.trunc(Math.abs(x))) / gcd(l, Math.trunc(Math.abs(x))) || 0, 1))) as Fn,
  SUMSQ: ((a) => withNums(a, (n) => n.reduce((t, x) => t + x * x, 0))) as Fn,
  SIN: num1Fn(Math.sin),
  COS: num1Fn(Math.cos),
  TAN: num1Fn(Math.tan),
  DEGREES: num1Fn((x) => (x * 180) / Math.PI),
  RADIANS: num1Fn((x) => (x * Math.PI) / 180),
  RAND: (() => Math.random()) as Fn,
  RANDBETWEEN: ((a) => twoNums(a, (lo, hi) => (hi < lo ? err("#NUM!") : Math.ceil(lo) + Math.floor(Math.random() * (Math.floor(hi) - Math.ceil(lo) + 1))))) as Fn,
  ROWS: ((a) => gridOf(a[0])?.length ?? err("#VALUE!")) as Fn,
  COLUMNS: ((a) => gridOf(a[0])?.[0]?.length ?? err("#VALUE!")) as Fn,
  MODE: ((a) =>
    withNums(a, (n) => {
      const counts = new Map<number, number>();
      let best: number | null = null;
      for (const x of n) {
        counts.set(x, (counts.get(x) ?? 0) + 1);
        if (counts.get(x)! > 1 && (best === null || counts.get(x)! > counts.get(best)!)) best = x;
      }
      return best ?? err("#N/A");
    })) as Fn,
  VAR: ((a) => withNums(a, (n) => variance(n, true))) as Fn,
  VARP: ((a) => withNums(a, (n) => variance(n, false))) as Fn,
  STDEVP: ((a) =>
    withNums(a, (n) => {
      const v = variance(n, false);
      return isErr(v) ? v : Math.sqrt(v);
    })) as Fn,
  PERCENTILE: ((a) => {
    const n = nums([a[0] ?? null]);
    const k = num1(a, 1);
    return isErr(n) ? n : isErr(k) ? k : percentile(n, k);
  }) as Fn,
  QUARTILE: ((a) => {
    const n = nums([a[0] ?? null]);
    const q = num1(a, 1);
    return isErr(n) ? n : isErr(q) ? q : q < 0 || q > 4 ? err("#NUM!") : percentile(n, Math.trunc(q) / 4);
  }) as Fn,
  RANK: ((a) => {
    const x = num1(a, 0);
    const n = nums([a[1] ?? null]);
    const asc = num1(a, 2, 0);
    if (isErr(x)) return x;
    if (isErr(n)) return n;
    if (isErr(asc)) return asc;
    if (!n.includes(x)) return err("#N/A");
    return 1 + n.filter((y) => (asc ? y < x : y > x)).length;
  }) as Fn,
  EXACT: ((a) => {
    const x = text1(a, 0);
    const y = text1(a, 1);
    return isErr(x) ? x : isErr(y) ? y : x === y;
  }) as Fn,
  CHAR: ((a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : x < 1 || x > 255 ? err("#VALUE!") : String.fromCharCode(Math.trunc(x));
  }) as Fn,
  UNICHAR: ((a) => {
    const x = num1(a, 0);
    return isErr(x) ? x : x < 1 || x > 0x10ffff ? err("#VALUE!") : String.fromCodePoint(Math.trunc(x));
  }) as Fn,
  CODE: text1Fn((t) => (t ? t.charCodeAt(0) : err("#VALUE!"))),
  UNICODE: text1Fn((t) => (t ? t.codePointAt(0)! : err("#VALUE!"))),
  CLEAN: text1Fn((t) => [...t].filter((ch) => ch.charCodeAt(0) > 31).join("")),
  TEXTBEFORE: ((a) => {
    const t = text1(a, 0);
    const d = text1(a, 1);
    if (isErr(t)) return t;
    if (isErr(d)) return d;
    const i = t.indexOf(d);
    return i < 0 ? err("#N/A") : t.slice(0, i);
  }) as Fn,
  TEXTAFTER: ((a) => {
    const t = text1(a, 0);
    const d = text1(a, 1);
    if (isErr(t)) return t;
    if (isErr(d)) return d;
    const i = t.indexOf(d);
    return i < 0 ? err("#N/A") : t.slice(i + d.length);
  }) as Fn,
  TIME: ((a) => {
    const h = num1(a, 0);
    const m = num1(a, 1);
    const sec = num1(a, 2);
    if (isErr(h)) return h;
    if (isErr(m)) return m;
    if (isErr(sec)) return sec;
    return (((h * 3600 + m * 60 + sec) / 86_400) % 1 + 1) % 1;
  }) as Fn,
  HOUR: num1Fn((x) => Math.floor(((x % 1) * 24) + 1e-9)),
  MINUTE: num1Fn((x) => Math.floor(((x % 1) * 1440) % 60 + 1e-9)),
  SECOND: num1Fn((x) => Math.round(((x % 1) * 86_400) % 60) % 60),
  EDATE: ((a) => twoNums(a, (d, m) => addMonths(d, Math.trunc(m)))) as Fn,
  EOMONTH: ((a) =>
    twoNums(a, (d, m) => {
      const s = fromSerial(d);
      return toSerial(new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + Math.trunc(m) + 1, 0)));
    })) as Fn,
  DATEDIF: ((a) => {
    const s = num1(a, 0);
    const e = num1(a, 1);
    const unit = text1(a, 2);
    if (isErr(s)) return s;
    if (isErr(e)) return e;
    if (isErr(unit)) return unit;
    if (e < s) return err("#NUM!");
    const x = fromSerial(s);
    const y = fromSerial(e);
    let months = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth();
    if (y.getUTCDate() < x.getUTCDate()) months--;
    const u = unit.toUpperCase();
    return u === "D" ? Math.floor(e) - Math.floor(s) : u === "M" ? months : u === "Y" ? Math.floor(months / 12) : u === "YM" ? months % 12 : err("#NUM!");
  }) as Fn,
  NETWORKDAYS: ((a) =>
    twoNums(a, (s, e) => {
      const [lo, hi] = [Math.floor(Math.min(s, e)), Math.floor(Math.max(s, e))];
      if (hi - lo > 100_000) return err("#NUM!");
      let n = 0;
      for (let d = lo; d <= hi; d++) if (!isWeekend(d)) n++;
      return e < s ? -n : n;
    })) as Fn,
  WORKDAY: ((a) =>
    twoNums(a, (s, days) => {
      let d = Math.floor(s);
      let left = Math.abs(Math.trunc(days));
      const step = days < 0 ? -1 : 1;
      while (left > 0) {
        d += step;
        if (!isWeekend(d)) left--;
      }
      return d;
    })) as Fn,
  PMT: ((a) => {
    const [rate, n, pv, fv, type] = [num1(a, 0), num1(a, 1), num1(a, 2), num1(a, 3, 0), num1(a, 4, 0)];
    for (const x of [rate, n, pv, fv, type]) if (isErr(x)) return x;
    const [r, N, P, F, T] = [rate, n, pv, fv, type] as number[];
    if (N === 0) return err("#NUM!");
    return r === 0 ? -(P! + F!) / N! : (-r! * (P! * (1 + r!) ** N! + F!)) / ((1 + r! * T!) * ((1 + r!) ** N! - 1));
  }) as Fn,
  FV: ((a) => {
    const [rate, n, pmt, pv, type] = [num1(a, 0), num1(a, 1), num1(a, 2), num1(a, 3, 0), num1(a, 4, 0)];
    for (const x of [rate, n, pmt, pv, type]) if (isErr(x)) return x;
    return -fin(rate as number, n as number, pmt as number, pv as number, 0, type as number);
  }) as Fn,
  PV: ((a) => {
    const [rate, n, pmt, fv, type] = [num1(a, 0), num1(a, 1), num1(a, 2), num1(a, 3, 0), num1(a, 4, 0)];
    for (const x of [rate, n, pmt, fv, type]) if (isErr(x)) return x;
    const [r, N, M, F, T] = [rate, n, pmt, fv, type] as number[];
    return r === 0 ? -(M! * N! + F!) : -(F! + M! * (1 + r! * T!) * (((1 + r!) ** N! - 1) / r!)) / (1 + r!) ** N!;
  }) as Fn,
  NPV: ((a) => {
    const rate = num1(a, 0);
    const flows = nums(a.slice(1));
    if (isErr(rate)) return rate;
    if (isErr(flows)) return flows;
    return flows.reduce((t, x, i) => t + x / (1 + rate) ** (i + 1), 0);
  }) as Fn,
} satisfies Record<string, Fn>);
FUNCTIONS["STDEV.S"] = FUNCTIONS.STDEV!;
FUNCTIONS["STDEV.P"] = FUNCTIONS.STDEVP!;
FUNCTIONS["VAR.S"] = FUNCTIONS.VAR!;
FUNCTIONS["VAR.P"] = FUNCTIONS.VARP!;
FUNCTIONS["RANK.EQ"] = FUNCTIONS.RANK!;
FUNCTIONS["MODE.SNGL"] = FUNCTIONS.MODE!;
FUNCTIONS["PERCENTILE.INC"] = FUNCTIONS.PERCENTILE!;
FUNCTIONS["QUARTILE.INC"] = FUNCTIONS.QUARTILE!;

// ---------------------------------------------------------------------------------------------
// Loans, statistics, dates, number bases and the rest of the everyday Excel list

/** Reads the arguments as numbers, with fallbacks for the ones left out. */
const withArgs = (a: Result[], defaults: (number | null)[], f: (...n: number[]) => Value): Value => {
  const out: number[] = [];
  for (let i = 0; i < defaults.length; i++) {
    const d = defaults[i];
    const v = a[i] === undefined && d === null ? err("#VALUE!") : num1(a, i, d ?? undefined);
    if (isErr(v)) return v;
    out.push(v);
  }
  const r = f(...out);
  return typeof r === "number" && !Number.isFinite(r) ? err("#NUM!") : r;
};
/** Where `f` crosses zero, looking outwards from `guess`; null when it never does. */
const solve = (f: (x: number) => number, guess: number, low: number): number | null => {
  let x = guess;
  for (let i = 0; i < 60; i++) {
    const y = f(x);
    const slope = (f(x + 1e-6) - y) / 1e-6;
    const next = x - y / slope;
    if (!Number.isFinite(next) || next <= low) break;
    if (Math.abs(next - x) < 1e-12) return next;
    x = next;
  }
  const steps = [low + 1e-6, -0.9, -0.5, -0.2, -0.05, -0.001, 0.001, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 100].filter((s) => s > low);
  for (let i = 1; i < steps.length; i++) {
    let [a, b] = [steps[i - 1]!, steps[i]!];
    const fa = f(a);
    if (!Number.isFinite(fa) || fa * f(b) > 0) continue;
    for (let k = 0; k < 200; k++) {
      const m = (a + b) / 2;
      if (fa * f(m) <= 0) b = m;
      else a = m;
    }
    return (a + b) / 2;
  }
  return null;
};
const pmtOf = (r: number, n: number, pv: number, fv: number, type: number) => (r === 0 ? -(pv + fv) / n : (-r * (pv * (1 + r) ** n + fv)) / ((1 + r * type) * ((1 + r) ** n - 1)));
const interest = (r: number, per: number, n: number, pv: number, fv: number, type: number) => {
  const pmt = pmtOf(r, n, pv, fv, type);
  if (type && per === 1) return 0;
  const owed = -fin(r, per - 1, pmt, pv, 0, type);
  return (type ? (owed - pmt) / (1 + r) : owed) * r;
};
/** Pairs of numbers from two ranges; a pair counts only when both are numbers. */
const pairs = (a: Result[], f: (x: number[], y: number[]) => Value): Value => {
  const p = (gridOf(a[0]) ?? []).flat();
  const q = (gridOf(a[1]) ?? []).flat();
  if (p.length !== q.length) return err("#N/A");
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const [u, v] = [p[i]!, q[i]!];
    if (isErr(u)) return u;
    if (isErr(v)) return v;
    if (typeof u === "number" && typeof v === "number") {
      x.push(u);
      y.push(v);
    }
  }
  const r = x.length ? f(x, y) : err("#DIV/0!");
  return typeof r === "number" && !Number.isFinite(r) ? err("#DIV/0!") : r;
};
const mean = (n: number[]) => n.reduce((t, x) => t + x, 0) / n.length;
const cross = (x: number[], y: number[]) => {
  const [mx, my] = [mean(x), mean(y)];
  return x.reduce((t, v, i) => t + (v - mx) * (y[i]! - my), 0);
};
/** The normal curve's area up to z (series near the middle, continued fraction in the tails). */
const normal = (z: number): number => {
  const a = Math.abs(z);
  const density = Math.exp((-a * a) / 2) / Math.sqrt(2 * Math.PI);
  if (a > 38) return z > 0 ? 1 : 0;
  let upper: number;
  if (a < 5) {
    let term = a;
    let total = a;
    for (let i = 3; Math.abs(term) > 1e-17 * total && i < 400; i += 2) total += term *= (a * a) / i;
    upper = 0.5 - density * total;
  } else {
    let f = 0;
    for (let i = 60; i > 0; i--) f = i / (a + f);
    upper = density / (a + f);
  }
  return z > 0 ? 1 - upper : upper;
};
const normalInverse = (p: number): number => {
  let [a, b] = [-40, 40];
  for (let i = 0; i < 120; i++) {
    const m = (a + b) / 2;
    if (normal(m) < p) a = m;
    else b = m;
  }
  return (a + b) / 2;
};
/** A date or time typed as words, as Excel's DATEVALUE and TIMEVALUE read them. */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const dateIn = (t: string): number | null => {
  const s = t.trim().toLowerCase();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  const words = /^(\d{1,2})[-\s]([a-z]{3})[a-z]*[-\s,]+(\d{4})/.exec(s);
  const american = /^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
  const [y, m, d] = iso ? [+iso[1]!, +iso[2]!, +iso[3]!] : words ? [+words[3]!, MONTHS.indexOf(words[2]!) + 1, +words[1]!] : american ? [+american[3]!, MONTHS.indexOf(american[1]!) + 1, +american[2]!] : [0, 0, 0];
  const date = new Date(Date.UTC(y, m - 1, d));
  return y && m && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? toSerial(date) : null;
};
const timeIn = (t: string): number | null => {
  const m = /(?:^|\s|t)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(t.trim());
  if (!m || +m[2]! > 59 || +(m[3] ?? 0) > 59) return null;
  const h = m[4] ? (+m[1]! % 12) + (/pm/i.test(m[4]) ? 12 : 0) : +m[1]!;
  return h > 23 ? null : (h * 3600 + +m[2]! * 60 + +(m[3] ?? 0)) / 86400;
};
const isoWeek = (n: number) => {
  const day = (Math.floor(n) + 5) % 7; // Monday is 0
  const thursday = Math.floor(n) - day + 3;
  const first = toSerial(new Date(Date.UTC(fromSerial(thursday).getUTCFullYear(), 0, 1)));
  return Math.floor((thursday - first) / 7) + 1;
};
const ROMAN: [string, number][] = [["M", 1000], ["CM", 900], ["D", 500], ["CD", 400], ["C", 100], ["XC", 90], ["L", 50], ["XL", 40], ["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];
const toRoman = (n: number) => ROMAN.reduce((o, [s, v]) => ({ t: o.t + s.repeat(Math.floor(o.n / v)), n: o.n % v }), { t: "", n }).t;
/** From one number base to another; ten digits of the source hold negatives, as in Excel. */
const rebase = (from: number, to: number): Fn => (a) => {
  const t = text1(a, 0);
  const places = num1(a, 1, 0);
  if (isErr(t)) return t;
  if (isErr(places)) return places;
  let n: number;
  if (from === 10) n = Math.trunc(Number(t));
  else {
    const s = t.trim().toUpperCase() || "0";
    if (s.length > 10 || [...s].some((ch) => !(parseInt(ch, from) >= 0))) return err("#NUM!");
    n = parseInt(s, from);
    if (n >= from ** 10 / 2) n -= from ** 10;
  }
  if (!Number.isFinite(n)) return err("#VALUE!");
  if (to === 10) return n;
  const half = to ** 10 / 2;
  if (n < -half || n >= half) return err("#NUM!");
  const out = (n < 0 ? n + to ** 10 : n).toString(to).toUpperCase();
  return n >= 0 && places && out.length > places ? err("#NUM!") : n < 0 ? out : out.padStart(places, "0");
};
const rankAt = (a: Result[], f: (n: number[], k: number) => Value): Value => {
  const n = nums([a[0] ?? null]);
  const k = num1(a, 1);
  return isErr(n) ? n : isErr(k) ? k : f(n, k);
};

Object.assign(FUNCTIONS, {
  // Loans and investments
  NPER: ((a) => withArgs(a, [null, null, null, 0, 0], (r, pmt, pv, fv, type) => (r === 0 ? -(pv + fv) / pmt : Math.log((pmt * (1 + r * type) - fv * r) / (pmt * (1 + r * type) + pv * r)) / Math.log(1 + r)))) as Fn,
  RATE: ((a) => withArgs(a, [null, null, null, 0, 0, 0.1], (n, pmt, pv, fv, type, guess) => solve((r) => fin(r, n, pmt, pv, fv, type), guess, -1) ?? err("#NUM!"))) as Fn,
  IPMT: ((a) => withArgs(a, [null, null, null, null, 0, 0], (r, per, n, pv, fv, type) => (per < 1 || per > n ? err("#NUM!") : -interest(r, per, n, -pv, -fv, type) || 0))) as Fn,
  PPMT: ((a) => withArgs(a, [null, null, null, null, 0, 0], (r, per, n, pv, fv, type) => (per < 1 || per > n ? err("#NUM!") : pmtOf(r, n, pv, fv, type) + interest(r, per, n, -pv, -fv, type)))) as Fn,
  CUMIPMT: ((a) => withArgs(a, [null, null, null, null, null, 0], (r, n, pv, from, to, type) => (r <= 0 || from < 1 || to < from || to > n ? err("#NUM!") : Array.from({ length: to - from + 1 }, (_, i) => -interest(r, from + i, n, -pv, 0, type)).reduce((t, x) => t + x, 0)))) as Fn,
  CUMPRINC: ((a) => withArgs(a, [null, null, null, null, null, 0], (r, n, pv, from, to, type) => (r <= 0 || from < 1 || to < from || to > n ? err("#NUM!") : Array.from({ length: to - from + 1 }, (_, i) => pmtOf(r, n, pv, 0, type) + interest(r, from + i, n, -pv, 0, type)).reduce((t, x) => t + x, 0)))) as Fn,
  IRR: ((a) => {
    const flows = nums([a[0] ?? null]);
    const guess = num1(a, 1, 0.1);
    if (isErr(flows)) return flows;
    if (isErr(guess)) return guess;
    if (!flows.some((x) => x > 0) || !flows.some((x) => x < 0)) return err("#NUM!");
    return solve((r) => flows.reduce((t, x, i) => t + x / (1 + r) ** i, 0), guess, -1) ?? err("#NUM!");
  }) as Fn,
  XNPV: ((a) => {
    const rate = num1(a, 0);
    if (isErr(rate)) return rate;
    return pairs(a.slice(1), (v, d) => v.reduce((t, x, i) => t + x / (1 + rate) ** ((d[i]! - d[0]!) / 365), 0));
  }) as Fn,
  XIRR: ((a) => {
    const guess = num1(a, 2, 0.1);
    if (isErr(guess)) return guess;
    return pairs(a, (v, d) => (!v.some((x) => x > 0) || !v.some((x) => x < 0) ? err("#NUM!") : (solve((r) => v.reduce((t, x, i) => t + x / (1 + r) ** ((d[i]! - d[0]!) / 365), 0), guess, -1) ?? err("#NUM!"))));
  }) as Fn,
  MIRR: ((a) => {
    const v = nums([a[0] ?? null]);
    if (isErr(v)) return v;
    return withArgs(a.slice(1), [null, null], (f, r) => {
      const n = v.length - 1;
      const up = v.reduce((t, x, i) => t + (x > 0 ? x * (1 + r) ** (n - i) : 0), 0);
      const down = v.reduce((t, x, i) => t + (x < 0 ? x / (1 + f) ** i : 0), 0);
      return up && down ? (up / -down) ** (1 / n) - 1 : err("#DIV/0!");
    });
  }) as Fn,
  EFFECT: ((a) => withArgs(a, [null, null], (r, n) => (r <= 0 || n < 1 ? err("#NUM!") : (1 + r / Math.trunc(n)) ** Math.trunc(n) - 1))) as Fn,
  NOMINAL: ((a) => withArgs(a, [null, null], (r, n) => (r <= 0 || n < 1 ? err("#NUM!") : Math.trunc(n) * ((1 + r) ** (1 / Math.trunc(n)) - 1)))) as Fn,
  RRI: ((a) => withArgs(a, [null, null, null], (n, pv, fv) => (fv / pv) ** (1 / n) - 1)) as Fn,
  PDURATION: ((a) => withArgs(a, [null, null, null], (r, pv, fv) => (Math.log(fv) - Math.log(pv)) / Math.log(1 + r))) as Fn,
  SLN: ((a) => withArgs(a, [null, null, null], (cost, end, life) => (life ? (cost - end) / life : err("#DIV/0!")))) as Fn,
  SYD: ((a) => withArgs(a, [null, null, null, null], (cost, end, life, per) => (per < 1 || per > life ? err("#NUM!") : ((cost - end) * (life - per + 1) * 2) / (life * (life + 1))))) as Fn,
  DDB: ((a) =>
    withArgs(a, [null, null, null, null, 2], (cost, end, life, per, k) => {
      if (per < 1 || per > life) return err("#NUM!");
      let left = cost;
      let d = 0;
      for (let i = 1; i <= per; i++) left -= d = Math.max(0, Math.min((left * k) / life, left - end));
      return d;
    })) as Fn,

  // Statistics
  AVERAGEA: ((a) => {
    const v = [...values(a)].map((x) => x.v).filter((x) => x !== null);
    const bad = v.find(isErr);
    return bad ?? (v.length ? v.reduce<number>((t, x) => t + (typeof x === "number" ? x : x === true ? 1 : 0), 0) / v.length : err("#DIV/0!"));
  }) as Fn,
  GEOMEAN: ((a) => withNums(a, (n) => (!n.length || n.some((x) => x <= 0) ? err("#NUM!") : Math.exp(mean(n.map(Math.log)))))) as Fn,
  HARMEAN: ((a) => withNums(a, (n) => (!n.length || n.some((x) => x <= 0) ? err("#NUM!") : n.length / n.reduce((t, x) => t + 1 / x, 0)))) as Fn,
  AVEDEV: ((a) => withNums(a, (n) => (n.length ? mean(n.map((x) => Math.abs(x - mean(n)))) : err("#NUM!")))) as Fn,
  DEVSQ: ((a) => withNums(a, (n) => (n.length ? n.reduce((t, x) => t + (x - mean(n)) ** 2, 0) : err("#NUM!")))) as Fn,
  SKEW: ((a) =>
    withNums(a, (n) => {
      const v = variance(n, true);
      if (isErr(v) || n.length < 3 || !v) return err("#DIV/0!");
      const m = mean(n);
      return (n.length / ((n.length - 1) * (n.length - 2))) * n.reduce((t, x) => t + ((x - m) / Math.sqrt(v)) ** 3, 0);
    })) as Fn,
  KURT: ((a) =>
    withNums(a, (n) => {
      const v = variance(n, true);
      const k = n.length;
      if (isErr(v) || k < 4 || !v) return err("#DIV/0!");
      const m = mean(n);
      return ((k * (k + 1)) / ((k - 1) * (k - 2) * (k - 3))) * n.reduce((t, x) => t + ((x - m) / Math.sqrt(v)) ** 4, 0) - (3 * (k - 1) ** 2) / ((k - 2) * (k - 3));
    })) as Fn,
  TRIMMEAN: ((a) =>
    rankAt(a, (n, k) => {
      if (k < 0 || k >= 1 || !n.length) return err("#NUM!");
      const cut = Math.floor((n.length * k) / 2);
      return mean(sorted(n).slice(cut, n.length - cut));
    })) as Fn,
  "PERCENTILE.EXC": ((a) =>
    rankAt(a, (n, k) => {
      const pos = k * (n.length + 1) - 1;
      const s = sorted(n);
      const lo = Math.floor(pos);
      return k <= 0 || k >= 1 || pos < 0 || pos > n.length - 1 ? err("#NUM!") : s[lo]! + ((s[lo + 1] ?? s[lo]!) - s[lo]!) * (pos - lo);
    })) as Fn,
  "QUARTILE.EXC": ((a) => rankAt(a, (_n, q) => FUNCTIONS["PERCENTILE.EXC"]!([a[0]!, Math.trunc(q) / 4], [], () => null))) as Fn,
  PERCENTRANK: ((a) => {
    const digits = num1(a, 2, 3);
    if (isErr(digits)) return digits;
    return rankAt(a, (n, x) => {
      const s = sorted(n);
      if (s.length < 2 || x < s[0]! || x > s.at(-1)!) return err("#N/A");
      const at = s.indexOf(x);
      const hi = s.findIndex((y) => y > x);
      const pos = at >= 0 ? at : hi - 1 + (x - s[hi - 1]!) / (s[hi]! - s[hi - 1]!);
      return Math.floor((pos / (s.length - 1)) * 10 ** digits + 1e-9) / 10 ** digits;
    });
  }) as Fn,
  "RANK.AVG": ((a) => {
    const first = FUNCTIONS.RANK!(a, [], () => null);
    const x = num1(a, 0);
    const n = nums([a[1] ?? null]);
    return typeof first !== "number" || isErr(n) ? first : first + (n.filter((y) => y === x).length - 1) / 2;
  }) as Fn,
  CORREL: ((a) => pairs(a, (x, y) => cross(x, y) / Math.sqrt(cross(x, x) * cross(y, y)))) as Fn,
  RSQ: ((a) => pairs(a, (x, y) => cross(x, y) ** 2 / (cross(x, x) * cross(y, y)))) as Fn,
  SLOPE: ((a) => pairs(a, (y, x) => cross(x, y) / cross(x, x))) as Fn,
  INTERCEPT: ((a) => pairs(a, (y, x) => mean(y) - (cross(x, y) / cross(x, x)) * mean(x))) as Fn,
  FORECAST: ((a) => {
    const at = num1(a, 0);
    return isErr(at) ? at : pairs(a.slice(1), (y, x) => mean(y) + (cross(x, y) / cross(x, x)) * (at - mean(x)));
  }) as Fn,
  "COVARIANCE.P": ((a) => pairs(a, (x, y) => cross(x, y) / x.length)) as Fn,
  "COVARIANCE.S": ((a) => pairs(a, (x, y) => cross(x, y) / (x.length - 1))) as Fn,
  STANDARDIZE: ((a) => withArgs(a, [null, null, null], (x, m, s) => (s <= 0 ? err("#NUM!") : (x - m) / s))) as Fn,
  "NORM.DIST": ((a) => withArgs(a, [null, null, null, null], (x, m, s, sum) => (s <= 0 ? err("#NUM!") : sum ? normal((x - m) / s) : Math.exp(-(((x - m) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI))))) as Fn,
  "NORM.S.DIST": ((a) => withArgs(a, [null, 1], (z, sum) => (sum ? normal(z) : Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)))) as Fn,
  "NORM.INV": ((a) => withArgs(a, [null, null, null], (p, m, s) => (p <= 0 || p >= 1 || s <= 0 ? err("#NUM!") : m + s * normalInverse(p)))) as Fn,
  "NORM.S.INV": ((a) => withArgs(a, [null], (p) => (p <= 0 || p >= 1 ? err("#NUM!") : normalInverse(p)))) as Fn,
  "CONFIDENCE.NORM": ((a) => withArgs(a, [null, null, null], (alpha, s, n) => (alpha <= 0 || alpha >= 1 || s <= 0 || n < 1 ? err("#NUM!") : (normalInverse(1 - alpha / 2) * s) / Math.sqrt(Math.trunc(n))))) as Fn,

  // Maths
  QUOTIENT: ((a) => withArgs(a, [null, null], (x, y) => (y ? Math.trunc(x / y) : err("#DIV/0!")))) as Fn,
  PERMUT: ((a) => withArgs(a, [null, null], (n, k) => (k < 0 || n < k ? err("#NUM!") : Math.round(factorial(Math.trunc(n)) / factorial(Math.trunc(n) - Math.trunc(k)))))) as Fn,
  COMBINA: ((a) => withArgs(a, [null, null], (n, k) => (n < 0 || k < 0 ? err("#NUM!") : Math.round(factorial(n + k - 1) / (factorial(k) * factorial(n - 1)))))) as Fn,
  FACTDOUBLE: num1Fn((x) => {
    let f = 1;
    for (let i = Math.trunc(x); i > 1; i -= 2) f *= i;
    return x < 0 ? err("#NUM!") : f;
  }),
  MULTINOMIAL: ((a) => withNums(a, (n) => Math.round(factorial(n.reduce((t, x) => t + Math.trunc(x), 0)) / n.reduce((t, x) => t * factorial(Math.trunc(x)), 1)))) as Fn,
  SQRTPI: num1Fn((x) => (x < 0 ? err("#NUM!") : Math.sqrt(x * Math.PI))),
  ASIN: num1Fn(Math.asin),
  ACOS: num1Fn(Math.acos),
  ATAN: num1Fn(Math.atan),
  ATAN2: ((a) => withArgs(a, [null, null], (x, y) => (x || y ? Math.atan2(y, x) : err("#DIV/0!")))) as Fn,
  SINH: num1Fn(Math.sinh),
  COSH: num1Fn(Math.cosh),
  TANH: num1Fn(Math.tanh),
  ASINH: num1Fn(Math.asinh),
  ACOSH: num1Fn(Math.acosh),
  ATANH: num1Fn(Math.atanh),
  SEC: num1Fn((x) => 1 / Math.cos(x)),
  CSC: num1Fn((x) => (x ? 1 / Math.sin(x) : err("#DIV/0!"))),
  COT: num1Fn((x) => (x ? 1 / Math.tan(x) : err("#DIV/0!"))),
  "CEILING.MATH": ((a) => withArgs(a, [null, 1, 0], (x, s, away) => (s ? (x < 0 && away ? -Math.ceil(tidy(-x / Math.abs(s))) : Math.ceil(tidy(x / Math.abs(s)))) * Math.abs(s) || 0 : 0))) as Fn,
  "FLOOR.MATH": ((a) => withArgs(a, [null, 1, 0], (x, s, to) => (s ? (x < 0 && to ? -Math.floor(tidy(-x / Math.abs(s))) : Math.floor(tidy(x / Math.abs(s)))) * Math.abs(s) || 0 : 0))) as Fn,
  BIN2DEC: rebase(2, 10),
  BIN2HEX: rebase(2, 16),
  BIN2OCT: rebase(2, 8),
  DEC2BIN: rebase(10, 2),
  DEC2HEX: rebase(10, 16),
  DEC2OCT: rebase(10, 8),
  HEX2DEC: rebase(16, 10),
  HEX2BIN: rebase(16, 2),
  HEX2OCT: rebase(16, 8),
  OCT2DEC: rebase(8, 10),
  OCT2BIN: rebase(8, 2),
  OCT2HEX: rebase(8, 16),
  BITAND: ((a) => withArgs(a, [null, null], (x, y) => (x < 0 || y < 0 ? err("#NUM!") : Number(BigInt(Math.trunc(x)) & BigInt(Math.trunc(y)))))) as Fn,
  BITOR: ((a) => withArgs(a, [null, null], (x, y) => (x < 0 || y < 0 ? err("#NUM!") : Number(BigInt(Math.trunc(x)) | BigInt(Math.trunc(y)))))) as Fn,
  BITXOR: ((a) => withArgs(a, [null, null], (x, y) => (x < 0 || y < 0 ? err("#NUM!") : Number(BigInt(Math.trunc(x)) ^ BigInt(Math.trunc(y)))))) as Fn,
  DELTA: ((a) => withArgs(a, [null, 0], (x, y) => (x === y ? 1 : 0))) as Fn,
  GESTEP: ((a) => withArgs(a, [null, 0], (x, y) => (x >= y ? 1 : 0))) as Fn,
  ROMAN: ((a) => withArgs(a, [null], (x) => (x < 0 || x > 3999 ? err("#VALUE!") : toRoman(Math.trunc(x))))) as Fn,
  ARABIC: text1Fn((t) => {
    const s = t.trim().toUpperCase();
    let n = 0;
    let rest = s;
    for (const [r, v] of ROMAN)
      while (rest.startsWith(r)) {
        n += v;
        rest = rest.slice(r.length);
      }
    return rest ? err("#VALUE!") : n;
  }),
  SUMX2MY2: ((a) => pairs(a, (x, y) => x.reduce((t, v, i) => t + v * v - y[i]! ** 2, 0))) as Fn,
  SUMX2PY2: ((a) => pairs(a, (x, y) => x.reduce((t, v, i) => t + v * v + y[i]! ** 2, 0))) as Fn,
  SUMXMY2: ((a) => pairs(a, (x, y) => x.reduce((t, v, i) => t + (v - y[i]!) ** 2, 0))) as Fn,

  // Dates
  DATEVALUE: text1Fn((t) => dateIn(t) ?? err("#VALUE!")),
  TIMEVALUE: text1Fn((t) => timeIn(t) ?? err("#VALUE!")),
  ISOWEEKNUM: num1Fn((x) => (x < 0 ? err("#NUM!") : isoWeek(x))),
  WEEKNUM: ((a) =>
    withArgs(a, [null, 1], (x, kind) => {
      if (kind === 21) return isoWeek(x);
      const start = kind === 1 || kind === 17 ? 0 : kind === 2 || kind === 11 ? 1 : kind >= 12 && kind <= 16 ? kind - 10 : -1;
      if (start < 0) return err("#NUM!");
      const first = toSerial(new Date(Date.UTC(fromSerial(x).getUTCFullYear(), 0, 1)));
      const lead = (fromSerial(first).getUTCDay() - start + 7) % 7;
      return Math.floor((Math.floor(x) - first + lead) / 7) + 1;
    })) as Fn,
  DAYS360: ((a) =>
    withArgs(a, [null, null, 0], (from, to, european) => {
      const [s, e] = [fromSerial(from), fromSerial(to)];
      let [d1, d2, m2] = [s.getUTCDate(), e.getUTCDate(), e.getUTCMonth()];
      const endOfMonth = (d: Date) => new Date(d.getTime() + DAY_MS).getUTCDate() === 1;
      if (european) [d1, d2] = [Math.min(d1, 30), Math.min(d2, 30)];
      else {
        if (endOfMonth(s)) d1 = 30;
        if (endOfMonth(e) && d2 === 31) {
          if (d1 < 30) [d2, m2] = [1, m2 + 1];
          else d2 = 30;
        }
      }
      return (e.getUTCFullYear() - s.getUTCFullYear()) * 360 + (m2 - s.getUTCMonth()) * 30 + d2 - d1;
    })) as Fn,

  // Text
  REPLACE: ((a) => {
    const [t, n] = [text1(a, 0), text1(a, 3)];
    if (isErr(t)) return t;
    if (isErr(n)) return n;
    return withArgs(a.slice(1), [null, null], (at, len) => (at < 1 || len < 0 ? err("#VALUE!") : t.slice(0, Math.trunc(at) - 1) + n + t.slice(Math.trunc(at) - 1 + Math.trunc(len))));
  }) as Fn,
  FIXED: ((a) => {
    const x = FUNCTIONS.ROUND!([a[0] ?? null, a[1] ?? 2], [], () => null);
    const d = num1(a, 1, 2);
    const bare = a[2] === undefined ? false : toBool(scalar(a[2]));
    if (typeof x !== "number") return x;
    if (isErr(d)) return d;
    if (isErr(bare)) return bare;
    return x.toLocaleString("en-US", { minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d), useGrouping: !bare });
  }) as Fn,
  NUMBERVALUE: ((a) => {
    const [t, dec, group] = [text1(a, 0), a[1] === undefined ? "." : text1(a, 1), a[2] === undefined ? "," : text1(a, 2)];
    if (isErr(t)) return t;
    if (isErr(dec)) return dec;
    if (isErr(group)) return group;
    const s = t.replace(/\s/g, "").split(group || ",").join("").replace(dec, ".");
    const percent = /%*$/.exec(s)![0].length;
    const n = Number(s.slice(0, s.length - percent));
    return Number.isFinite(n) ? n / 100 ** percent : err("#VALUE!");
  }) as Fn,
  T: ((a) => {
    const v = scalar(a[0] ?? null);
    return isErr(v) || typeof v === "string" ? v : "";
  }) as Fn,
  N: ((a) => {
    const v = scalar(a[0] ?? null);
    return isErr(v) || typeof v === "number" ? v : v === true ? 1 : 0;
  }) as Fn,
  TYPE: ((a) => {
    const v = a[0] ?? null;
    return isGrid(v) ? 64 : isErr(v) ? 16 : typeof v === "string" ? 2 : typeof v === "boolean" ? 4 : 1;
  }) as Fn,
  "ERROR.TYPE": ((a) => {
    const v = scalar(a[0] ?? null);
    const at = isErr(v) ? ["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A"].indexOf(v.err) : -1;
    return at < 0 ? err("#N/A") : at + 1;
  }) as Fn,
  ISNONTEXT: ((a) => typeof scalar(a[0] ?? null) !== "string") as Fn,

  // Looking things up
  LOOKUP: ((a) => {
    const g = gridOf(a[1]);
    if (!g) return err("#N/A");
    const wide = (g[0]?.length ?? 0) > g.length;
    const line = (x: Value[][], last: boolean): Value[] => (x.length === 1 ? x[0]! : (x[0]?.length ?? 0) === 1 ? x.map((r) => r[0]!) : wide ? x[last ? x.length - 1 : 0]! : x.map((r) => r[last ? r.length - 1 : 0]!));
    const at = matchIn(line(g, false), scalar(a[0] ?? null), 1);
    const from = a[2] === undefined ? g : gridOf(a[2])!;
    return at < 0 ? err("#N/A") : (line(from, true)[at] ?? null);
  }) as Fn,
  XMATCH: ((a) => {
    const mode = num1(a, 2, 0);
    const search = num1(a, 3, 1);
    if (isErr(mode)) return mode;
    if (isErr(search)) return search;
    const list = (gridOf(a[1]) ?? []).flat();
    if (search < 0) list.reverse();
    const key = scalar(a[0] ?? null);
    const exact = list.findIndex(mode === 2 ? criterion(key) : (v) => !isErr(v) && !isErr(key) && v !== null && compare(v, key) === 0);
    const at = exact >= 0 || mode === 0 || mode === 2 ? exact : matchIn(list, key, -mode);
    return at < 0 ? err("#N/A") : search < 0 ? list.length - at : at + 1;
  }) as Fn,
  ADDRESS: ((a) => {
    const sheet = a[4] === undefined ? "" : text1(a, 4);
    if (isErr(sheet)) return sheet;
    return withArgs(a, [null, null, 1, 1], (r, c, kind, a1) => {
      if (r < 1 || c < 1) return err("#VALUE!");
      const [fixR, fixC] = [kind === 1 || kind === 2, kind === 1 || kind === 3];
      const at = a1 ? `${fixC ? "$" : ""}${colLetters(c - 1)}${fixR ? "$" : ""}${r}` : `R${fixR ? r : `[${r}]`}C${fixC ? c : `[${c}]`}`;
      return sheet ? `${/^[A-Za-z_][\w.]*$/.test(sheet) ? sheet : `'${sheet.replace(/'/g, "''")}'`}!${at}` : at;
    });
  }) as Fn,
} satisfies Record<string, Fn>);
FUNCTIONS.PEARSON = FUNCTIONS.CORREL!;
FUNCTIONS["FORECAST.LINEAR"] = FUNCTIONS.FORECAST!;
FUNCTIONS.COVAR = FUNCTIONS["COVARIANCE.P"]!;
FUNCTIONS.NORMDIST = FUNCTIONS["NORM.DIST"]!;
FUNCTIONS.NORMSDIST = ((a) => FUNCTIONS["NORM.S.DIST"]!([a[0] ?? null], [], () => null)) as Fn;
FUNCTIONS.NORMINV = FUNCTIONS["NORM.INV"]!;
FUNCTIONS.NORMSINV = FUNCTIONS["NORM.S.INV"]!;
FUNCTIONS.CONFIDENCE = FUNCTIONS["CONFIDENCE.NORM"]!;
FUNCTIONS["PERCENTRANK.INC"] = FUNCTIONS.PERCENTRANK!;

/** Function names the engine calculates, for help text. */
export const SUPPORTED_FUNCTIONS = Object.keys(FUNCTIONS).sort();

const MAX_RANGE = 1_000_000;

function evaluateNode(n: Node, get: (r: number, c: number, sheet?: string) => Value): Result {
  const ev = (x: Node): Result => evaluateNode(x, get);
  switch (n.k) {
    case "lit":
      return n.v;
    case "err":
      return err(n.v);
    case "ref": {
      if (n.r2 === undefined) return get(n.r, n.c, n.sheet);
      const [r1, r2] = [Math.min(n.r, n.r2), Math.max(n.r, n.r2)];
      const [c1, c2] = [Math.min(n.c, n.c2!), Math.max(n.c, n.c2!)];
      if ((r2 - r1 + 1) * (c2 - c1 + 1) > MAX_RANGE) throw new Unsupported("Range too large");
      const grid: Value[][] = [];
      for (let r = r1; r <= r2; r++) {
        const row: Value[] = [];
        for (let c = c1; c <= c2; c++) row.push(get(r, c, n.sheet));
        grid.push(row);
      }
      return { grid };
    }
    case "un": {
      const v = toNum(scalar(ev(n.a)));
      if (isErr(v)) return v;
      return n.op === "-" ? -v : n.op === "%" ? v / 100 : v;
    }
    case "bin": {
      const a = scalar(ev(n.a));
      const b = scalar(ev(n.b));
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      if (n.op === "&") return toText(a) + toText(b);
      if (["=", "<>", "<", ">", "<=", ">="].includes(n.op)) {
        const d = compare(a, b);
        return n.op === "=" ? d === 0 : n.op === "<>" ? d !== 0 : n.op === "<" ? d < 0 : n.op === ">" ? d > 0 : n.op === "<=" ? d <= 0 : d >= 0;
      }
      const x = toNum(a);
      const y = toNum(b);
      if (isErr(x)) return x;
      if (isErr(y)) return y;
      if (n.op === "/" && y === 0) return err("#DIV/0!");
      const r = n.op === "+" ? x + y : n.op === "-" ? x - y : n.op === "*" ? x * y : n.op === "/" ? x / y : x ** y;
      return Number.isFinite(r) ? r : err("#NUM!");
    }
    case "call": {
      const f = FUNCTIONS[n.name];
      if (!f) throw new Unsupported(`${n.name} isn't calculated by Crate`);
      const lazy = n.name === "IF" || n.name === "IFERROR" || n.name === "IFNA" || n.name === "CHOOSE";
      return f(lazy ? [] : n.args.map(ev), n.args, ev);
    }
  }
}

/** Evaluates one formula (without "="). Throws Unsupported for anything it can't calculate. */
/**
 * Parsed formulas, so recalculating a big sheet parses each distinct formula once rather than on
 * every edit. Trees are never changed after parsing, so sharing them is safe. Failures are kept
 * too, so a formula Crate can't read isn't re-tried every time.
 */
const PARSED = new Map<string, Node | Error>();
const PARSED_LIMIT = 50_000;
function parseCached(formula: string): Node {
  let hit = PARSED.get(formula);
  if (hit === undefined) {
    try {
      hit = parse(formula);
    } catch (e) {
      hit = e instanceof Error ? e : new Error(String(e));
    }
    if (PARSED.size >= PARSED_LIMIT) PARSED.clear();
    PARSED.set(formula, hit);
  }
  if (hit instanceof Error) throw hit;
  return hit;
}

export function evaluate(formula: string, get: Getter): Scalar | { err: ErrorCode } {
  const out = scalar(evaluateNode(parseCached(formula), get));
  return typeof out === "number" ? tidy(out) : out;
}

/** True when the formula only uses what the engine supports. */
export function supported(formula: string): boolean {
  try {
    const check = (n: Node): void => {
      if (n.k === "call") {
        if (!FUNCTIONS[n.name]) throw new Unsupported(n.name);
        n.args.forEach(check);
      } else if (n.k === "un") check(n.a);
      else if (n.k === "bin") {
        check(n.a);
        check(n.b);
      }
    };
    check(parse(formula));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Moving references when rows or columns are inserted or deleted

/** "Sheet2" or "'My ''x'' sheet'" as written in a formula, as the sheet's plain name. */
const sheetNameOf = (q: string) => (q.startsWith("'") ? q.slice(1, -1).replace(/''/g, "'") : q);
const SHEET = String.raw`('(?:[^']|'')*'|[A-Z_][\w.]*)!`;
const R1 = String.raw`(\$?)([A-Z]{1,3})(\$?)(\d{1,7})`;

/**
 * Rewrites references in a formula after `count` rows (or columns) are inserted at `at`
 * (count > 0) or deleted from `at` (count < 0). References to deleted cells become #REF!;
 * ranges shrink. Text in quotes is left alone.
 *
 * `where` says which references point at the changed sheet: those naming `sheet` (Sheet2!A1),
 * and plain ones (A1) when `plain` is true, i.e. the formula sits on the changed sheet.
 * Without it, plain references move and references to other sheets don't.
 */
export function shiftFormula(formula: string, axis: "row" | "col", at: number, count: number, where?: { sheet: string; plain: boolean }): string {
  const move = (i: number): number | null => {
    if (count > 0) return i >= at ? i + count : i;
    const gone = -count;
    if (i < at) return i;
    if (i < at + gone) return null;
    return i - gone;
  };
  const one = (col: string, cAbs: string, row: string, rAbs: string) => {
    const c = colIndex(col);
    const r = Number(row) - 1;
    const nc = axis === "col" ? move(c) : c;
    const nr = axis === "row" ? move(r) : r;
    return nc === null || nr === null ? null : `${cAbs}${colLetters(nc)}${rAbs}${nr + 1}`;
  };
  const shiftRef = (ca: string, cl: string, ra: string, rw: string, ca2?: string, cl2?: string, ra2?: string, rw2?: string): string | null => {
    if (cl2 === undefined) return one(cl, ca, rw, ra);
    // A range: delete from the inside shrinks it; only a fully deleted range breaks.
    const lo = axis === "row" ? Number(rw) - 1 : colIndex(cl);
    const hi = axis === "row" ? Number(rw2) - 1 : colIndex(cl2);
    let a = lo;
    let b = hi;
    if (count > 0) {
      if (a >= at) a += count;
      if (b >= at) b += count;
    } else {
      const gone = -count;
      const end = at + gone;
      if (a >= at && b < end) return null;
      a = a < at ? a : a < end ? at : a - gone;
      b = b < at ? b : b < end ? at - 1 : b - gone;
    }
    const start = axis === "row" ? `${ca}${cl}${ra}${a + 1}` : `${ca}${colLetters(a)}${ra}${rw}`;
    const finish = axis === "row" ? `${ca2}${cl2}${ra2}${b + 1}` : `${ca2}${colLetters(b)}${ra2}${rw2}`;
    return `${start}:${finish}`;
  };
  const plain = where ? where.plain : true;
  const target = where?.sheet.toLowerCase();
  const pattern = new RegExp(String.raw`"(?:[^"]|"")*"|${SHEET}${R1}(?::${R1})?|(?<![\w$.'])${R1}(?::${R1})?(?![\w(])`, "gi");
  return formula.replace(pattern, (m: string, ...g: (string | undefined)[]) => {
    if (m.startsWith('"')) return m;
    if (g[0] !== undefined) {
      if (target === undefined || sheetNameOf(g[0]).toLowerCase() !== target) return m;
      const out = shiftRef(...(g.slice(1, 9) as [string, string, string, string, string?, string?, string?, string?]));
      return out === null ? "#REF!" : `${g[0]}!${out}`;
    }
    if (!plain) return m;
    return shiftRef(...(g.slice(9, 17) as [string, string, string, string, string?, string?, string?, string?])) ?? "#REF!";
  });
}

/**
 * The formula as it reads after being copied `dr` rows down and `dc` columns right (fill down,
 * fill right, paste): relative references move, $-anchored parts stay. Off-sheet ends become #REF!.
 */
export function moveFormula(formula: string, dr: number, dc: number): string {
  const step = (ca: string, cl: string, ra: string, rw: string): string | null => {
    const c = colIndex(cl) + (ca ? 0 : dc);
    const r = Number(rw) - 1 + (ra ? 0 : dr);
    return c < 0 || r < 0 ? null : `${ca}${colLetters(c)}${ra}${r + 1}`;
  };
  // References to other sheets move too (as in Excel); the sheet name stays.
  const pattern = new RegExp(String.raw`"(?:[^"]|"")*"|${SHEET}${R1}(?::${R1})?|(?<![\w$.'])${R1}(?![\w(])`, "gi");
  return formula.replace(pattern, (m: string, ...g: (string | undefined)[]) => {
    if (m.startsWith('"')) return m;
    if (g[0] !== undefined) {
      const a = step(...(g.slice(1, 5) as [string, string, string, string]));
      const b = g[6] === undefined ? "" : step(...(g.slice(5, 9) as [string, string, string, string]));
      return a === null || b === null ? "#REF!" : `${g[0]}!${a}${b ? `:${b}` : ""}`;
    }
    return step(...(g.slice(9, 13) as [string, string, string, string])) ?? "#REF!";
  });
}
