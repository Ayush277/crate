/**
 * Tools for JSON (and YAML, once parsed): a JSONPath-style query, sorted keys, TypeScript types and
 * a structural summary. Pure functions over plain values; nothing is evaluated as code.
 */

type Json = unknown;

export type QueryResult = { ok: true; values: Json[]; paths: string[] } | { ok: false; error: string };

type Step =
  | { kind: "key"; name: string }
  | { kind: "index"; at: number }
  | { kind: "slice"; start?: number; end?: number }
  | { kind: "union"; keys: Array<string | number> }
  | { kind: "all" }
  | { kind: "deep"; name: string | null }
  | { kind: "filter"; field: string[]; op: string | null; value: Json };

const isObj = (v: Json): v is Record<string, Json> => typeof v === "object" && v !== null && !Array.isArray(v);

function literal(s: string): Json {
  const t = s.trim();
  if (/^'.*'$/.test(t) || /^".*"$/.test(t)) return t.slice(1, -1);
  if (t === "true") return true;
  if (t === "false") return false;
  if (t === "null") return null;
  if (t !== "" && !Number.isNaN(Number(t))) return Number(t);
  throw new Error(`“${t}” isn't a number, quoted text, true, false or null.`);
}

function parsePath(src: string): Step[] {
  let p = src.trim();
  if (p.startsWith("$")) p = p.slice(1);
  const steps: Step[] = [];
  let i = 0;
  const ident = () => {
    const m = p.slice(i).match(/^[A-Za-z_$À-￿][\w$À-￿-]*/);
    if (!m) return null;
    i += m[0].length;
    return m[0];
  };
  while (i < p.length) {
    if (p.startsWith("..", i)) {
      i += 2;
      if (p[i] === "*") {
        i++;
        steps.push({ kind: "deep", name: null });
      } else {
        const name = ident();
        if (!name) throw new Error("Write a key name after “..”.");
        steps.push({ kind: "deep", name });
      }
    } else if (p[i] === ".") {
      i++;
      if (p[i] === "*") {
        i++;
        steps.push({ kind: "all" });
      } else {
        const name = ident();
        if (!name) throw new Error(`Expected a key name after “.” at position ${i + 1}.`);
        steps.push({ kind: "key", name });
      }
    } else if (p[i] === "[") {
      const close = findClose(p, i);
      const inner = p.slice(i + 1, close).trim();
      i = close + 1;
      if (inner === "*") steps.push({ kind: "all" });
      else if (inner.startsWith("?")) steps.push(parseFilter(inner.slice(1).trim()));
      else if (/^-?\d*:-?\d*$/.test(inner)) {
        const [a, b] = inner.split(":");
        steps.push({ kind: "slice", ...(a ? { start: Number(a) } : {}), ...(b ? { end: Number(b) } : {}) });
      } else if (inner.includes(",")) steps.push({ kind: "union", keys: inner.split(",").map((k) => key(k)) });
      else {
        const k = key(inner);
        steps.push(typeof k === "number" ? { kind: "index", at: k } : { kind: "key", name: k });
      }
    } else if (steps.length === 0 && i === 0) {
      const name = ident();
      if (!name) throw new Error("Start with $ (the whole document), then .key or [0].");
      steps.push({ kind: "key", name });
    } else throw new Error(`Unexpected “${p[i]}” at position ${i + 1}.`);
  }
  return steps;
}

function findClose(p: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let j = open; j < p.length; j++) {
    const c = p[j]!;
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") {
      depth--;
      if (depth === 0 && c === "]") return j;
    }
  }
  throw new Error("A “[” is missing its “]”.");
}

function key(s: string): string | number {
  const t = s.trim();
  if (/^-?\d+$/.test(t)) return Number(t);
  if (/^'.*'$/.test(t) || /^".*"$/.test(t)) return t.slice(1, -1);
  return t;
}

function parseFilter(s: string): Step {
  const body = s.replace(/^\(\s*|\s*\)$/g, "");
  const m = body.match(/^@((?:\.[\w$-]+|\[['"][^'"]+['"]\])*)\s*(==|!=|>=|<=|>|<|=~)?\s*(.*)$/);
  if (!m) throw new Error("Filters look like [?(@.price < 10)] or [?(@.name == 'Ana')].");
  const field = [...m[1]!.matchAll(/\.([\w$-]+)|\[['"]([^'"]+)['"]\]/g)].map((x) => x[1] ?? x[2]!);
  const op = m[2] ?? null;
  if (op && !m[3]) throw new Error("Write a value after the comparison.");
  return { kind: "filter", field, op, value: op ? (op === "=~" ? m[3]!.trim().replace(/^\/|\/[a-z]*$/g, "") : literal(m[3]!)) : null };
}

function get(v: Json, field: string[]): Json {
  let cur = v;
  for (const f of field) cur = isObj(cur) ? cur[f] : Array.isArray(cur) && /^\d+$/.test(f) ? cur[Number(f)] : undefined;
  return cur;
}

function test(v: Json, step: Extract<Step, { kind: "filter" }>): boolean {
  const x = get(v, step.field);
  if (!step.op) return x !== undefined && x !== null && x !== false;
  const y = step.value;
  switch (step.op) {
    case "==":
      return x === y;
    case "!=":
      return x !== y;
    case ">":
      return typeof x === typeof y && (x as number) > (y as number);
    case "<":
      return typeof x === typeof y && (x as number) < (y as number);
    case ">=":
      return typeof x === typeof y && (x as number) >= (y as number);
    case "<=":
      return typeof x === typeof y && (x as number) <= (y as number);
    case "=~":
      try {
        return typeof x === "string" && new RegExp(String(y), "i").test(x);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

const seg = (k: string | number) => (typeof k === "number" ? `[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `['${k.replace(/'/g, "\\'")}']`);

type Hit = [Json, string];

function children(v: Json, path: string): Hit[] {
  if (Array.isArray(v)) return v.map((x, i) => [x, path + seg(i)]);
  if (isObj(v)) return Object.entries(v).map(([k, x]) => [x, path + seg(k)]);
  return [];
}

function deep(v: Json, path: string, name: string | null, out: Hit[], limit: { n: number }) {
  if (--limit.n < 0) return;
  if (Array.isArray(v))
    v.forEach((x, i) => {
      if (name === null) out.push([x, path + seg(i)]);
      deep(x, path + seg(i), name, out, limit);
    });
  else if (isObj(v))
    for (const [k, x] of Object.entries(v)) {
      if (name === null || k === name) out.push([x, path + seg(k)]);
      deep(x, path + seg(k), name, out, limit);
    }
}

/** Runs a JSONPath-style query: $.a.b, $['a b'], [0], [-1], [1:3], [*], .*, ..key, [a,b], [?(@.x > 1)], [?(@.name =~ /ana/)]. */
export function query(value: Json, path: string): QueryResult {
  if (!path.trim() || path.trim() === "$") return { ok: true, values: [value], paths: ["$"] };
  let steps: Step[];
  try {
    steps = parsePath(path);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  let hits: Hit[] = [[value, "$"]];
  for (const s of steps) {
    const next: Hit[] = [];
    for (const [v, p] of hits) {
      if (s.kind === "key") {
        if (isObj(v) && s.name in v) next.push([v[s.name], p + seg(s.name)]);
      } else if (s.kind === "index") {
        if (Array.isArray(v)) {
          const at = s.at < 0 ? v.length + s.at : s.at;
          if (at >= 0 && at < v.length) next.push([v[at], p + seg(at)]);
        }
      } else if (s.kind === "slice") {
        if (Array.isArray(v)) {
          const norm = (n: number | undefined, d: number) => (n === undefined ? d : n < 0 ? Math.max(0, v.length + n) : Math.min(n, v.length));
          for (let k = norm(s.start, 0); k < norm(s.end, v.length); k++) next.push([v[k], p + seg(k)]);
        }
      } else if (s.kind === "union") {
        for (const k of s.keys) {
          if (typeof k === "number" && Array.isArray(v) && v[k < 0 ? v.length + k : k] !== undefined) next.push([v[k < 0 ? v.length + k : k], p + seg(k)]);
          else if (typeof k === "string" && isObj(v) && k in v) next.push([v[k], p + seg(k)]);
        }
      } else if (s.kind === "all") next.push(...children(v, p));
      else if (s.kind === "deep") deep(v, p, s.name, next, { n: 200_000 });
      else for (const [x, xp] of children(v, p)) if (test(x, s)) next.push([x, xp]);
    }
    hits = next;
  }
  return { ok: true, values: hits.map((h) => h[0]), paths: hits.map((h) => h[1]) };
}

/** A copy with every object's keys in alphabetical order, at every depth. */
export function sortKeys(v: Json): Json {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (isObj(v)) return Object.fromEntries(Object.keys(v).sort((a, b) => a.localeCompare(b)).map((k) => [k, sortKeys(v[k])]));
  return v;
}

/** Counts, depth and the kinds of values, for the summary line. */
export function summary(v: Json): { objects: number; arrays: number; values: number; depth: number } {
  const s = { objects: 0, arrays: 0, values: 0, depth: 0 };
  const walk = (x: Json, d: number) => {
    s.depth = Math.max(s.depth, d);
    if (Array.isArray(x)) {
      s.arrays++;
      x.forEach((y) => walk(y, d + 1));
    } else if (isObj(x)) {
      s.objects++;
      Object.values(x).forEach((y) => walk(y, d + 1));
    } else s.values++;
  };
  walk(v, 0);
  return s;
}

const pascal = (s: string) => s.replace(/(^|[^A-Za-z0-9]+)([A-Za-z0-9])/g, (_m, _a, c: string) => c.toUpperCase()).replace(/^(\d)/, "_$1") || "Item";
const prop = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

/** TypeScript types that describe the value; arrays of objects merge their keys, and keys missing from some items become optional. */
export function typescript(v: Json, root = "Root"): string {
  const decls: string[] = [];
  const names = new Set<string>();
  const unique = (n: string) => {
    let name = pascal(n);
    let i = 2;
    while (names.has(name)) name = `${pascal(n)}${i++}`;
    names.add(name);
    return name;
  };
  const typeOf = (x: Json, hint: string): string => {
    if (x === null) return "null";
    if (Array.isArray(x)) {
      if (!x.length) return "unknown[]";
      const objs = x.filter(isObj);
      const others = [...new Set(x.filter((y) => !isObj(y)).map((y) => typeOf(y, hint)))];
      const parts = [...(objs.length ? [objectType(objs, hint.replace(/s$/, "") || "Item")] : []), ...others];
      return parts.length === 1 ? `${parts[0]}[]` : `Array<${parts.join(" | ")}>`;
    }
    if (isObj(x)) return objectType([x], hint);
    return typeof x === "number" || typeof x === "string" || typeof x === "boolean" ? typeof x : "unknown";
  };
  const objectType = (objs: Record<string, Json>[], hint: string): string => {
    const name = unique(hint);
    const keys = [...new Set(objs.flatMap((o) => Object.keys(o)))];
    const lines = keys.map((k) => {
      const present = objs.filter((o) => k in o);
      const types = [...new Set(present.map((o) => typeOf(o[k], k)))];
      return `  ${prop(k)}${present.length < objs.length ? "?" : ""}: ${types.join(" | ")};`;
    });
    decls.push(`export interface ${name} {\n${lines.join("\n")}\n}`);
    return name;
  };
  const top = typeOf(v, root);
  const out = decls.reverse();
  if (!isObj(v)) out.unshift(`export type ${unique(root)} = ${top};`);
  return out.join("\n\n") + "\n";
}
