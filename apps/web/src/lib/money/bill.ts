/** What a bill or receipt says, out of its text (usually read from a photo): the shop, the day and the total. */
import { shopIn, sortInto, type Place, type Taught } from "./groups.ts";
import { dayIn } from "./say.ts";

export interface BillRead extends Place {
  shop: string;
  date: string | null;
  /** In paise. Null when no total was found. */
  amount: number | null;
}

const TOTALS: RegExp[] = [/\b(?:grand|net|final)\s*(?:total|amount|payable)\b/i, /\b(?:amount|total)\s*(?:payable|due|to pay|paid)\b/i, /\b(?:bill|invoice)\s*(?:amount|total|value)\b/i, /\btotal\s*(?:amount|amt)?\b(?!\s*(?:qty|quantity|items?|tax|gst|savings?|discount))/i];
const MONEY = /(?<![\d/-])\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|(?<![\d/-])\d+(?:\.\d{1,2})?(?![\d/-])/g;
const numbers = (s: string) => [...s.matchAll(MONEY)].map((m) => Math.round(Number(m[0].replace(/,/g, "")) * 100)).filter((n) => n > 0 && n < 1e11);

export function readBill(text: string, today: string, taught: Taught = {}): BillRead {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  let amount: number | null = null;
  for (const re of TOTALS) {
    const hits = lines.flatMap((l, i) => {
      const m = re.exec(l);
      if (!m || /sub\s*-?\s*total/i.test(l)) return [];
      const here = numbers(l.slice(m.index + m[0].length));
      return [here.at(-1) ?? numbers(lines[i + 1] ?? "")[0] ?? 0].filter(Boolean);
    });
    if (hits.length) {
      amount = Math.max(...hits);
      break;
    }
  }
  if (amount === null) {
    const marked = [...text.matchAll(/(?:₹|\brs\.?|\binr)\s*([\d,]+(?:\.\d{1,2})?)/gi)].map((m) => Math.round(Number(m[1]!.replace(/,/g, "")) * 100)).filter((n) => n > 0);
    amount = marked.length ? Math.max(...marked) : null;
  }
  const known = shopIn(lines.slice(0, 12).join(" "));
  const first = lines.slice(0, 6).find((l) => (l.match(/\p{L}/gu)?.length ?? 0) >= 4 && !/\b(?:tax invoice|invoice|receipt|cash memo|bill of supply|original|duplicate|gstin|phone|tel|date|welcome|www|http)\b/i.test(l));
  const shop = known?.name ?? (first ?? "").replace(/[^\p{L}\p{M}\p{N}&'’. -]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 50);
  const dates = [...lines.filter((l) => /date|dt\b/i.test(l)), ...lines].map((l) => (/\d/.test(l) ? dayIn(l.replace(/\d{1,2}:\d{2}.*/, ""), today).day : null));
  const date = dates.find((d) => d !== null && d <= today && d > `${Number(today.slice(0, 4)) - 3}`) ?? null;
  return { shop, date, amount, ...sortInto(lines.slice(0, 40).join(" "), shop, taught) };
}
