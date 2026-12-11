/**
 * A small spreadsheet formula engine for the editor: references (A1, $A$1, A1:B9), arithmetic,
 * comparison, "&", and the common functions listed in FUNCTIONS. Anything else (other sheets,
 * named ranges, whole-column references, functions not listed) is reported as unsupported, and
 * the caller keeps that cell's last calculated result instead of guessing.
 *
 * Written for Crate; no formula library is used (the full-featured ones are GPL or paid).
 */

export type Scalar = number | string | boolean | null;
/** Excel error values, kept as their display text. */
export type ErrorCode = "#DIV/0!" | "#VALUE!" | "#REF!" | "#NAME?" | "#NUM!" | "#N/A" | "#CYCLE!";
type Err = { err: ErrorCode };
type Grid = { grid: Value[][] };
type Value = Scalar | Err;
type Result = Value | Grid;

export class Unsupported extends Error {}

const isErr = (v: unknown): v is Err => typeof v === "object" && v !== null && "err" in v;
const isGrid = (v: unknown): v is Grid => typeof v === "object" && v !== null && "grid" in v;

// ---------------------------------------------------------------------------------------------
// Tokens

type Tok =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "bool"; v: boolean }
  | { t: "ref"; r: number; c: number; r2?: number; c2?: number }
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
    if (ch === "'" || /^[A-Z_][\w.]*!/i.test(rest)) throw new Unsupported("References to other sheets aren't calculated");
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest);
    if (num) {
      out.push({ t: "num", v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const fn = /^([A-Z][A-Z0-9.]*)\s*\(/i.exec(rest);
    if (fn) {
      out.push({ t: "fn", name: fn[1]!.toUpperCase() });
      i += fn[0].length;
      continue;
    }
    const ref = REF.exec(rest);
    if (ref && !/^[A-Z0-9_]/i.test(rest.slice(ref[0].length))) {
      const a = { r: Number(ref[2]) - 1, c: colIndex(ref[1]!) };
      i += ref[0].length;
      const tail = src.slice(i);
      const ref2 = tail.startsWith(":") ? REF.exec(tail.slice(1)) : null;
      if (ref2) {
        i += 1 + ref2[0].length;
        out.push({ t: "ref", ...a, r2: Number(ref2[2]) - 1, c2: colIndex(ref2[1]!) });
      } else out.push({ t: "ref", ...a });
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
  | { k: "ref"; r: number; c: number; r2?: number; c2?: number }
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
    if (t.t === "ref") return { k: "ref", r: t.r, c: t.c, ...(t.r2 !== undefined ? { r2: t.r2, c2: t.c2! } : {}) };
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

/** Function names the engine calculates, for help text. */
export const SUPPORTED_FUNCTIONS = Object.keys(FUNCTIONS).sort();

const MAX_RANGE = 1_000_000;

function evaluateNode(n: Node, get: (r: number, c: number) => Value): Result {
  const ev = (x: Node): Result => evaluateNode(x, get);
  switch (n.k) {
    case "lit":
      return n.v;
    case "err":
      return err(n.v);
    case "ref": {
      if (n.r2 === undefined) return get(n.r, n.c);
      const [r1, r2] = [Math.min(n.r, n.r2), Math.max(n.r, n.r2)];
      const [c1, c2] = [Math.min(n.c, n.c2!), Math.max(n.c, n.c2!)];
      if ((r2 - r1 + 1) * (c2 - c1 + 1) > MAX_RANGE) throw new Unsupported("Range too large");
      const grid: Value[][] = [];
      for (let r = r1; r <= r2; r++) {
        const row: Value[] = [];
        for (let c = c1; c <= c2; c++) row.push(get(r, c));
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
      const lazy = n.name === "IF" || n.name === "IFERROR";
      return f(lazy ? [] : n.args.map(ev), n.args, ev);
    }
  }
}

/** Evaluates one formula (without "="). Throws Unsupported for anything it can't calculate. */
export function evaluate(formula: string, get: (r: number, c: number) => Scalar | { err: ErrorCode }): Scalar | { err: ErrorCode } {
  const out = scalar(evaluateNode(parse(formula), get));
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

/**
 * Rewrites references in a formula after `count` rows (or columns) are inserted at `at`
 * (count > 0) or deleted from `at` (count < 0). References to deleted cells become #REF!;
 * ranges shrink. Text in quotes is left alone.
 */
export function shiftFormula(formula: string, axis: "row" | "col", at: number, count: number): string {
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
  const R = String.raw`(\$?)([A-Z]{1,3})(\$?)(\d{1,7})`;
  const pattern = new RegExp(String.raw`"(?:[^"]|"")*"|('[^']*'|[A-Z_][\w.]*)!${R}(?::${R})?|(?<![\w$.])${R}(?::${R})?(?![\w(])`, "gi");
  return formula.replace(pattern, (m: string, ...g: (string | undefined)[]) => {
    if (m.startsWith('"') || g[0] !== undefined) return m; // text, or a reference to another sheet
    const [ca, cl, ra, rw, ca2, cl2, ra2, rw2] = g.slice(9, 17) as string[];
    if (cl2 === undefined) return one(cl!, ca!, rw!, ra!) ?? "#REF!";
    // A range: delete from the inside shrinks it; only a fully deleted range breaks.
    const lo = axis === "row" ? Number(rw) - 1 : colIndex(cl!);
    const hi = axis === "row" ? Number(rw2) - 1 : colIndex(cl2);
    let a = lo;
    let b = hi;
    if (count > 0) {
      if (a >= at) a += count;
      if (b >= at) b += count;
    } else {
      const gone = -count;
      const end = at + gone;
      if (a >= at && b < end) return "#REF!";
      a = a < at ? a : a < end ? at : a - gone;
      b = b < at ? b : b < end ? at - 1 : b - gone;
    }
    const start = axis === "row" ? `${ca}${cl}${ra}${a + 1}` : `${ca}${colLetters(a)}${ra}${rw}`;
    const finish = axis === "row" ? `${ca2}${cl2}${ra2}${b + 1}` : `${ca2}${colLetters(b)}${ra2}${rw2}`;
    return `${start}:${finish}`;
  });
}

/**
 * The formula as it reads after being copied `dr` rows down and `dc` columns right (fill down,
 * fill right, paste): relative references move, $-anchored parts stay. Off-sheet ends become #REF!.
 */
export function moveFormula(formula: string, dr: number, dc: number): string {
  const R = String.raw`(\$?)([A-Z]{1,3})(\$?)(\d{1,7})`;
  const pattern = new RegExp(String.raw`"(?:[^"]|"")*"|('[^']*'|[A-Z_][\w.]*)!${R}|(?<![\w$.])${R}(?![\w(])`, "gi");
  return formula.replace(pattern, (m: string, ...g: (string | undefined)[]) => {
    if (m.startsWith('"') || g[0] !== undefined) return m;
    const [ca, cl, ra, rw] = g.slice(5, 9) as string[];
    const c = colIndex(cl!) + (ca ? 0 : dc);
    const r = Number(rw) - 1 + (ra ? 0 : dr);
    return c < 0 || r < 0 ? "#REF!" : `${ca}${colLetters(c)}${ra}${r + 1}`;
  });
}
