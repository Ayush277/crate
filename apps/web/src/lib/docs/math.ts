/**
 * A small, safe calculator for documents: + − × ÷ ^ %, brackets, and sqrt, abs, round, floor,
 * ceil, sin, cos, tan, log (base 10), ln, pi and e. Never runs code.
 */
const FNS: Record<string, (x: number) => number> = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, exp: Math.exp };
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export function calculate(input: string): number | null {
  const src = input.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,(?=\d{3}\b)/g, "").replace(/=\s*$/, "").trim();
  if (!src || src.length > 500 || !/\d/.test(src)) return null;
  let i = 0;
  const peek = () => src[i];
  const skip = () => {
    while (src[i] === " ") i++;
  };
  const expr = (): number => {
    let v = term();
    for (skip(); peek() === "+" || peek() === "-"; skip()) v = src[i++] === "+" ? v + term() : v - term();
    return v;
  };
  const term = (): number => {
    let v = power();
    for (skip(); peek() === "*" || peek() === "/" || peek() === "%"; skip()) {
      const op = src[i++];
      const r = power();
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  };
  const power = (): number => {
    const b = unary();
    skip();
    if (peek() === "^") {
      i++;
      return b ** power();
    }
    return b;
  };
  const unary = (): number => {
    skip();
    if (peek() === "-") return (i++, -power()); // −3^2 is −9: the power comes first
    if (peek() === "+") return (i++, unary());
    return atom();
  };
  const atom = (): number => {
    skip();
    if (peek() === "(") {
      i++;
      const v = expr();
      skip();
      if (src[i++] !== ")") throw new Error("bracket");
      return v;
    }
    const num = /^(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i));
    if (num) {
      i += num[0].length;
      skip();
      if (peek() === "%" && !/[\d(.]/.test(src.slice(i + 1).trim()[0] ?? "")) {
        i++;
        return Number(num[0]) / 100;
      }
      return Number(num[0]);
    }
    const word = /^[a-z]+/i.exec(src.slice(i));
    if (word) {
      const w = word[0].toLowerCase();
      i += word[0].length;
      if (w in CONSTS) return CONSTS[w]!;
      if (w in FNS) {
        skip();
        if (src[i++] !== "(") throw new Error("call");
        const v = expr();
        skip();
        if (src[i++] !== ")") throw new Error("bracket");
        return FNS[w]!(v);
      }
    }
    throw new Error("unexpected");
  };
  try {
    const v = expr();
    skip();
    if (i !== src.length || !Number.isFinite(v)) return null;
    return v;
  } catch {
    return null;
  }
}

export function formatResult(v: number): string {
  if (Number.isInteger(v)) return v.toLocaleString("en-US", { useGrouping: false });
  return String(Number(v.toPrecision(12)));
}

/** The maths just before a typed "=", e.g. "12 × 4 =" → "12 × 4". Needs an operator so dates and plain numbers are left alone. */
export function trailingExpression(text: string): string | null {
  const m = /([\d.(][\d\s.,+\-*/×÷−^%()a-z]*[\d)])\s*$/i.exec(text);
  if (!m) return null;
  const expr = m[1]!.trim();
  if (!/[+\-*/×÷−^%]|\b(sqrt|abs|round|floor|ceil|sin|cos|tan|log|ln|exp)\(/.test(expr.replace(/^-/, ""))) return null;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(expr)) return null;
  return calculate(expr) === null ? null : expr;
}
