/**
 * Pairs what the bank says with the bills. No AI: the amount, the name, the bill's number and the days
 * between decide, and each pair says why. A pair resting on the amount alone is marked to be looked at.
 */
export interface MatchBill {
  id: string;
  seller: string;
  number: string;
  /** YYYY-MM-DD, or null when the bill doesn't say. */
  date: string | null;
  /** In paise. */
  amount: number;
  /** Before tax, in paise. Tax held back is worked out on it. */
  before: number | null;
}
export interface MatchPay {
  id: string;
  date: string;
  amount: number;
  /** The words on the statement, and who was paid. */
  line: string;
  shop: string;
}
export interface Pair {
  bills: string[];
  pays: string[];
  /** False when it should be looked at. */
  sure: boolean;
  why: string;
}
export interface Matched {
  pairs: Pair[];
  /** Payments with no bill. `twice` names a payment just like it that has one. */
  noBill: { id: string; twice?: string }[];
  /** Bills nobody has paid. */
  unpaid: string[];
}

const PLAIN = /^(?:the|and|pvt|private|ltd|limited|llp|inc|co|company|corp|corporation|india|indian|enterprises?|traders?|trading|stores?|shop|services?|solutions?|industries|agency|agencies|sons|bros|brothers|group|bank|payment|online|m\/?s|mr|mrs|ms|shri|smt)$/;
const wordsOf = (s: string) => s.toLowerCase().normalize("NFKD").split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 2 && !/^\d+$/.test(w));
/** How much of the seller's own name is on the statement line, 0 to 1. Banks cut names short, so a beginning counts. */
export function nameMatch(seller: string, line: string): number {
  const all = wordsOf(seller);
  const own = all.filter((w) => !PLAIN.test(w));
  const want = own.length ? own : all;
  if (!want.length) return 0;
  const have = wordsOf(line);
  const flat = have.join("");
  const hit = want.filter((w) => have.some((h) => h === w || (h.length >= 4 && w.startsWith(h)) || (w.length >= 4 && h.startsWith(w))) || (w.length >= 5 && flat.includes(w)));
  return hit.length / want.length;
}
const flatNumber = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** The bill's number, when it's long enough not to be there by chance. */
const numberIn = (number: string, line: string) => {
  const n = flatNumber(number);
  return n.length >= 4 && /\d/.test(n) && flatNumber(line).includes(n);
};
const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** A bill is paid from a few days before its date to some months after. */
const inTime = (b: MatchBill, p: MatchPay) => b.date === null || (days(b.date, p.date) >= -7 && days(b.date, p.date) <= 200);
const NEAR = 100;
const rs = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;
const TDS = [1, 2, 5, 10];

/** Up to `most` of these that add up to `want`. The first found, oldest first. */
function addsUp<T extends { amount: number }>(list: readonly T[], want: number, most: number): T[] | null {
  const look = (from: number, left: number, took: T[]): T[] | null => {
    if (took.length > 1 && Math.abs(left) <= NEAR) return took;
    if (took.length === most || left < -NEAR) return null;
    for (let i = from; i < list.length; i++) {
      const got = look(i + 1, left - list[i]!.amount, [...took, list[i]!]);
      if (got) return got;
    }
    return null;
  };
  return list.length < 2 ? null : look(0, want, []);
}

export function matchBills(bills: readonly MatchBill[], pays: readonly MatchPay[]): Matched {
  const pairs: Pair[] = [];
  const billLeft = new Map(bills.filter((b) => b.amount > 0).map((b) => [b.id, b]));
  const payLeft = new Map(pays.map((p) => [p.id, p]));
  const take = (bs: MatchBill[], ps: MatchPay[], sure: boolean, why: string) => {
    bs.forEach((b) => billLeft.delete(b.id));
    ps.forEach((p) => payLeft.delete(p.id));
    pairs.push({ bills: bs.map((b) => b.id), pays: ps.map((p) => p.id), sure, why });
  };

  // One payment for one bill, the most certain first.
  const near: { b: MatchBill; p: MatchPay; score: number; sure: boolean; why: string }[] = [];
  for (const b of billLeft.values())
    for (const p of payLeft.values()) {
      const line = `${p.line} ${p.shop}`;
      const number = numberIn(b.number, line);
      const same = Math.abs(b.amount - p.amount) <= NEAR;
      if (!number && !inTime(b, p)) continue;
      const name = nameMatch(b.seller, line);
      const gap = b.date ? Math.abs(days(b.date, p.date)) : 60;
      if (same) near.push({ b, p, score: 100 + (number ? 60 : 0) + name * 40 - gap / 5, sure: number || name >= 0.5, why: number ? "Same amount, and the bill's number is on the statement." : name >= 0.5 ? "Same amount and name." : "Same amount, but the statement doesn't show this name." });
      else if ((number || name >= 0.5) && p.amount < b.amount) {
        // Tax held back by the one who pays: a round part of the amount before tax.
        const rate = TDS.find((r) => [b.before, b.amount].some((base) => base && Math.abs((base * r) / 100 - (b.amount - p.amount)) <= NEAR));
        if (rate) near.push({ b, p, score: 50 + (number ? 60 : 0) + name * 40 - gap / 5, sure: number, why: `Paid ${rs(b.amount - p.amount)} less than the bill. That is ${rate}%, which looks like TDS.` });
      }
    }
  near.sort((x, y) => y.score - x.score);
  for (const n of near) if (billLeft.has(n.b.id) && payLeft.has(n.p.id)) take([n.b], [n.p], n.sure, n.why);

  // One payment for several bills of the same seller, and one bill paid in parts.
  const old = <T extends { date: string | null }>(list: T[]) => list.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")).slice(0, 14);
  for (const p of [...payLeft.values()]) {
    const theirs = old([...billLeft.values()].filter((b) => inTime(b, p) && nameMatch(b.seller, `${p.line} ${p.shop}`) >= 0.5));
    const got = addsUp(theirs, p.amount, 6);
    if (got) take(got, [p], true, `One payment for ${got.length} bills that add up to it.`);
  }
  for (const b of [...billLeft.values()]) {
    const theirs = old([...payLeft.values()].filter((p) => inTime(b, p) && (numberIn(b.number, p.line) || nameMatch(b.seller, `${p.line} ${p.shop}`) >= 0.5)));
    const got = addsUp(theirs, b.amount, 4);
    if (got) take([b], got, true, `Paid in ${got.length} parts that add up to it.`);
  }

  const paid = new Map(pays.filter((p) => !payLeft.has(p.id)).map((p) => [p.id, p]));
  const noBill = [...payLeft.values()].map((p) => {
    const like = [...paid.values()].find((q) => q.amount === p.amount && Math.abs(days(q.date, p.date)) <= 45 && (nameMatch(q.shop || q.line, `${p.line} ${p.shop}`) >= 0.5 || (q.shop !== "" && q.shop === p.shop)));
    return { id: p.id, ...(like ? { twice: like.id } : {}) };
  });
  return { pairs, noBill, unpaid: [...billLeft.keys()] };
}
