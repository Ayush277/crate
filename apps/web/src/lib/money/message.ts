/**
 * Payment messages from banks and UPI apps: how much, to or from whom, and when. Read on the device,
 * and only the message the person pastes or shares: Crate can't open a phone's messages itself.
 */
import { shopIn, sortInto, type Taught } from "./groups.ts";
import { dayIn, type Said } from "./say.ts";

const MONEY = /(?:₹|\brs\.?|\binr|\b(?:debited|credited)\s+(?:by|with|for)(?=\s*\d))\s*([\d,]+(?:\.\d{1,2})?)/gi;
const OUT = /\b(debited|debit|spent|paid|sent|withdrawn|withdrawal|purchase|deducted|charged|transferred|payment of)\b/i;
const IN = /\b(credited|received|deposited|refund(?:ed)?|cashback|added to)\b/i;
/** Codes, offers and bills to come aren't payments. */
const NOT = /\b(otp|one[- ]time password|verification code|is due|due date|will be debited|requested|request(?:ed)? (?:money|payment)|pre-?approved|apply now|failed|declined|unsuccessful|reversed)\b/i;

/** Names in payment messages come in capitals with codes around them. */
export function tidyName(raw: string): string {
  const known = shopIn(raw);
  if (known) return known.name;
  const t = raw
    .replace(/@[\w.-]+/g, " ")
    .replace(/\b(?:vpa|upi|p2m|p2a|mob|pvt|ltd|limited|private|india)\b/gi, " ")
    .replace(/[_*/|]+/g, " ")
    .replace(/\b[\w-]*\d{4,}[\w-]*\b/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.,:-]+|[\s.,:-]+$/g, "");
  if (!/\p{L}{2}/u.test(t)) return "";
  return t === t.toUpperCase() || t === t.toLowerCase() ? t.toLowerCase().replace(/(^|[\s.&-])\p{L}/gu, (c) => c.toUpperCase()) : t;
}

export function readMessage(message: string, today: string, taught: Taught = {}): Said | null {
  const text = message.replace(/\s+/g, " ").trim();
  if (!text || NOT.test(text)) return null;
  // The balance left in the account isn't what was paid.
  const cut = text.replace(/\b(?:avl|avail(?:able)?|a\/c|account|closing|total|clear)?\.?\s*(?:bal(?:ance)?|limit|lmt)\b[^₹\d]{0,20}(?:₹|rs\.?|inr)?\s*[\d,]+(?:\.\d+)?/gi, " ");
  const amounts = [...cut.matchAll(MONEY)];
  const first = amounts[0];
  if (!first) return null;
  const amount = Math.round(Number(first[1]!.replace(/,/g, "")) * 100);
  if (!(amount > 0)) return null;
  const out = cut.search(OUT);
  const into = cut.search(IN);
  if (out < 0 && into < 0) return null;
  // "debited from A/c X and credited to Y": the first one is what happened to this person's account.
  const type: Said["type"] = out >= 0 && (into < 0 || out < into) ? "Spent" : "Received";
  const day = dayIn(cut.replace(/(\d{1,2})([A-Za-z]{3})(\d{2,4})/g, "$1 $2 $3"), today).day ?? today;
  const NAME = "([A-Za-z0-9][\\w .&'@*-]{1,60}?)";
  const END = "(?=\\s+(?:on|via|using|ref|refno|upi|for|dated|info|avl|bal|not|if|call|at|from|to|in|into|linked|refno)\\b|\\s*[.;,(]|\\s*$)";
  const by = type === "Spent" ? [`\\bat\\s+${NAME}${END}`, `\\b(?:trf\\s+)?to\\s+(?:vpa\\s+)?(?!a\\/c|ac\\b|your|block|[x*]+\\d)${NAME}${END}`, `;\\s*${NAME}\\s+credited`, `\\binfo[: ]+(?:upi[/-])?${NAME}${END}`, `\\btowards\\s+${NAME}${END}`] : [`\\bfrom\\s+(?:vpa\\s+)?(?!a\\/c|ac\\b|your|[x*]+\\d)${NAME}${END}`, `\\bby\\s+(?!a\\/c|upi|neft|imps|cash)${NAME}${END}`];
  let shop = "";
  for (const re of by) {
    const m = new RegExp(re, "i").exec(cut);
    shop = m ? tidyName(m[1]!) : "";
    if (shop) break;
  }
  if (/\batm\b/i.test(cut) && type === "Spent" && /withdraw/i.test(cut)) return { date: day, type, category: "Other", sub: "", shop: "", amount, note: "Cash from an ATM" };
  const place = type === "Spent" ? sortInto(shop, shop, taught) : { category: /refund|cashback|reversal/i.test(cut) ? "Refund" : /salary|\bsal\b/i.test(cut) ? "Salary" : "Other", sub: "" };
  return { date: day, type, category: place.category, sub: place.sub, shop: shop.slice(0, 60), amount, note: "" };
}

/** Whether pasted text reads like bank or UPI messages. */
export const looksLikeMessage = (text: string) => text.search(MONEY) >= 0 && (OUT.test(text) || IN.test(text)) && /\b(a\/c|acct?|account|upi|card|bank|vpa|ref|txn|neft|imps|wallet)\b/i.test(text);

/** One message, or several pasted together: a blank line or a line of its own starts the next. */
export function readMessages(text: string, today: string, taught: Taught = {}): Said[] {
  const blocks = text.split(/\n\s*\n/).flatMap((b) => {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.length > 1 && lines.every((l) => readMessage(l, today, taught)) ? lines : [b];
  });
  return blocks.flatMap((b) => readMessage(b, today, taught) ?? []);
}
