import { lineColAt } from "@crate/file-core";
import Papa from "papaparse";
import { parseDocument } from "yaml";

/** Parsers for the data viewers. Each returns a value or a specific, located error. */

export interface ParseError {
  message: string;
  line?: number;
  column?: number;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: ParseError };

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** JSON.parse, plus our own scan to locate and describe the first error the same way in every browser. */
export function parseJson(text: string): Parsed<unknown> {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    if (text.trim() === "") return { ok: false, error: { message: "The file is empty." } };
    const found = locateJsonError(text);
    return { ok: false, error: found ? { message: found.message, ...lineColAt(text, found.offset) } : { message: "Not valid JSON." } };
  }
}

/** A small strict JSON scanner used only after JSON.parse fails, to find where and why. */
export function locateJsonError(src: string): { offset: number; message: string } | null {
  let i = 0;
  const fail = (message: string): never => {
    throw { offset: i, message };
  };
  const ws = () => {
    while (i < src.length && " \t\n\r".includes(src[i]!)) i++;
  };
  const describe = () => (i >= src.length ? "the end of the file" : `“${src[i]}”`);
  const value = (): void => {
    ws();
    const c = src[i];
    if (c === "{") {
      i++;
      ws();
      if (src[i] === "}") return void i++;
      for (;;) {
        ws();
        if (src[i] !== '"') fail(src[i] === "}" ? "Trailing comma before “}”." : `Expected a property name in double quotes, found ${describe()}.`);
        string();
        ws();
        if (src[i] !== ":") fail(`Expected “:” after the property name, found ${describe()}.`);
        i++;
        value();
        ws();
        if (src[i] === ",") {
          i++;
          continue;
        }
        if (src[i] === "}") return void i++;
        fail(`Expected “,” or “}”, found ${describe()}.`);
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (src[i] === "]") return void i++;
      for (;;) {
        ws();
        if (src[i] === "]") fail("Trailing comma before “]”.");
        value();
        ws();
        if (src[i] === ",") {
          i++;
          continue;
        }
        if (src[i] === "]") return void i++;
        fail(`Expected “,” or “]”, found ${describe()}.`);
      }
    }
    if (c === '"') return string();
    if (c === "-" || (c !== undefined && c >= "0" && c <= "9")) return number();
    for (const lit of ["true", "false", "null"]) if (src.startsWith(lit, i)) return void (i += lit.length);
    if (c === "'") fail("Strings must use double quotes.");
    fail(`Expected a value, found ${describe()}.`);
  };
  const string = () => {
    i++;
    while (i < src.length) {
      const c = src[i]!;
      if (c === '"') return void i++;
      if (c === "\\") {
        i++;
        if (!'"\\/bfnrtu'.includes(src[i] ?? "")) fail("Invalid escape in string.");
        if (src[i] === "u" && !/^[0-9a-fA-F]{4}$/.test(src.slice(i + 1, i + 5))) fail("Invalid \\u escape in string.");
      } else if (c.charCodeAt(0) < 0x20) fail("Unescaped line break or control character in string.");
      i++;
    }
    fail("Unterminated string.");
  };
  const number = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i));
    if (!m) fail("Invalid number.");
    i += m![0].length;
  };
  try {
    value();
    ws();
    if (i < src.length) fail(`Unexpected ${describe()} after the end of the data.`);
    return null;
  } catch (e) {
    if (e && typeof e === "object" && "offset" in e) return e as { offset: number; message: string };
    throw e;
  }
}

/** YAML with alias expansion capped (protects against "billion laughs" files). */
export function parseYaml(text: string): Parsed<unknown> {
  const doc = parseDocument(text, { prettyErrors: true, uniqueKeys: false });
  const err = doc.errors[0];
  if (err) {
    const pos = err.linePos?.[0];
    const message = err.message.split("\n")[0]!.replace(/ at line \d+, column \d+:?$/, "");
    return { ok: false, error: { message: message.endsWith(".") ? message : `${message}.`, ...(pos ? { line: pos.line, column: pos.col } : {}) } };
  }
  try {
    return { ok: true, value: doc.toJS({ maxAliasCount: 100 }) };
  } catch (e) {
    return { ok: false, error: { message: e instanceof Error ? e.message : "Not valid YAML." } };
  }
}

/** XML via the browser's parser, which never fetches external entities or DTDs. */
export function parseXml(text: string): Parsed<Document> {
  if (text.trim() === "") return { ok: false, error: { message: "The file is empty." } };
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const pe = doc.getElementsByTagName("parsererror")[0];
  if (!pe) return { ok: true, value: doc };
  const raw = pe.textContent ?? "";
  const chrome = /error on line (\d+) at column (\d+):\s*(.+)/i.exec(raw);
  if (chrome) return { ok: false, error: { line: Number(chrome[1]), column: Number(chrome[2]), message: chrome[3]!.split("\n")[0]!.trim() } };
  const firefox = /XML Parsing Error:\s*(.+?)\n[\s\S]*?Line Number (\d+), Column (\d+)/i.exec(raw);
  if (firefox) return { ok: false, error: { message: capitalise(firefox[1]!.trim()), line: Number(firefox[2]), column: Number(firefox[3]) } };
  const webkit = /line (\d+) at column (\d+)/i.exec(raw);
  return { ok: false, error: { message: raw.split("\n").find((l) => l.trim() && !/following errors/i.test(l))?.trim() ?? "Not well-formed XML.", ...(webkit ? { line: Number(webkit[1]), column: Number(webkit[2]) } : {}) } };
}

export interface Table {
  rows: string[][];
  delimiter: string;
  columns: number;
  /** Rows whose column count differs from the most common count. */
  ragged: number;
  /** Parser warnings, e.g. an unclosed quote, with 1-based row numbers. */
  warnings: string[];
}

/** CSV/TSV with delimiter detection. Never throws; problems become warnings. */
export function parseDelimited(text: string, hint?: "\t"): Table {
  const result = Papa.parse<string[]>(text, { delimiter: hint ?? "", skipEmptyLines: "greedy", delimitersToGuess: [",", "\t", ";", "|"] });
  const rows = result.data;
  const counts = new Map<number, number>();
  for (const r of rows) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
  let columns = 0;
  let best = -1;
  for (const [len, n] of counts) if (n > best || (n === best && len > columns)) [columns, best] = [len, n];
  const widest = Math.max(0, ...rows.map((r) => r.length));
  const warnings = result.errors.slice(0, 5).map((e) => (e.row !== undefined ? `Row ${e.row + 1}: ${e.message}` : e.message));
  if (result.errors.length > 5) warnings.push(`…and ${result.errors.length - 5} more.`);
  return { rows, delimiter: result.meta.delimiter, columns: widest, ragged: rows.length - Math.max(best, 0), warnings };
}

export const delimiterLabel = (d: string) => ({ ",": "Comma", "\t": "Tab", ";": "Semicolon", "|": "Pipe" })[d] ?? JSON.stringify(d);
