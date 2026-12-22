/** Bills with GST: the sums, the amount in words and the page the PDF is made from. */
export interface Party {
  name: string;
  address: string;
  gstin: string;
  phone: string;
}
export interface Line {
  what: string;
  hsn: string;
  qty: string;
  rate: string;
  gst: string;
}
export interface Invoice {
  number: string;
  date: string;
  due: string;
  from: Party;
  to: Party;
  lines: Line[];
  gst: boolean;
  /** Seller and buyer are in different states, so the tax is IGST instead of CGST + SGST. */
  outside: boolean;
  discount: string;
  upi: string;
  notes: string;
}

/** A typed number as a whole count of 1/10^places, or null. */
export function scaled(s: string, places: number): number | null {
  const t = s.replace(/[,\s₹]/g, "");
  if (!t) return 0;
  const m = /^(\d{0,10})(?:\.(\d*))?$/.exec(t);
  if (!m || (m[2] ?? "").length > places) return null;
  return Number(m[1] || "0") * 10 ** places + Number((m[2] ?? "").padEnd(places, "0") || "0");
}

export interface Sums {
  lines: { amount: number; taxable: number }[];
  /** All in paise. */
  subtotal: number;
  discount: number;
  taxable: number;
  /** Tax by rate, for the summary. */
  rates: { rate: number; taxable: number; tax: number; cgst: number; sgst: number }[];
  tax: number;
  round: number;
  total: number;
}

const roundDiv = (a: number, b: number) => Math.floor((a + b / 2) / b);

export function sums(inv: Pick<Invoice, "lines" | "gst" | "discount" | "outside">): Sums | { error: string } {
  const amounts: number[] = [];
  const rates: number[] = [];
  for (const [i, l] of inv.lines.entries()) {
    const qty = scaled(l.qty, 3);
    const rate = scaled(l.rate, 2);
    const gst = scaled(l.gst, 2);
    if (qty === null || rate === null || gst === null || gst > 10000) return { error: `Check the numbers in line ${i + 1}.` };
    // Whole-number arithmetic throughout: large bills must not pick up rounding errors.
    const exact = (BigInt(qty) * BigInt(rate) + 500n) / 1000n;
    if (exact > 10n ** 14n) return { error: `The amount in line ${i + 1} is too large.` };
    amounts.push(Number(exact));
    rates.push(inv.gst ? gst : 0);
  }
  const subtotal = amounts.reduce((a, b) => a + b, 0);
  const discount = scaled(inv.discount, 2);
  if (discount === null || discount > subtotal) return { error: "The discount has to be an amount no larger than the bill." };
  // The discount is shared over the lines by size; the last line takes the odd paisa.
  let left = discount;
  const last = amounts.findLastIndex((a) => a > 0);
  const lines = amounts.map((amount, i) => {
    const off = i === last ? left : subtotal ? Math.min(left, Number((BigInt(discount) * BigInt(amount)) / BigInt(subtotal))) : 0;
    left -= off;
    return { amount, taxable: amount - off };
  });
  const by = new Map<number, number>();
  lines.forEach((l, i) => by.set(rates[i]!, (by.get(rates[i]!) ?? 0) + l.taxable));
  const summary = [...by]
    .filter(([r, t]) => r > 0 && t > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([rate, taxable]) => {
      const half = Number((BigInt(taxable) * BigInt(rate) + 10000n) / 20000n);
      const whole = Number((BigInt(taxable) * BigInt(rate) + 5000n) / 10000n);
      return { rate: rate / 100, taxable, cgst: half, sgst: half, tax: inv.outside ? whole : half * 2 };
    });
  const taxable = subtotal - discount;
  const tax = summary.reduce((n, r) => n + r.tax, 0);
  const total = roundDiv(taxable + tax, 100) * 100;
  return { lines, subtotal, discount, taxable, rates: summary, tax, round: total - taxable - tax, total };
}

const ONES = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const TENS = "  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");
/** A whole number in words, the Indian way: lakh and crore. */
export function words(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : "");
  for (const [size, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"], [100, "Hundred"]] as const) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ""}`;
  }
  return "";
}
export const rupeesInWords = (paise: number) => `Rupees ${words(Math.floor(paise / 100))}${paise % 100 ? ` and ${words(paise % 100)} Paise` : ""} Only`;

/** Checks a GST number: two digits, a PAN, and the check character at the end. */
export function gstinOk(s: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  const set = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const p = set.indexOf(s[i]!) * (i % 2 ? 2 : 1);
    total += Math.floor(p / 36) + (p % 36);
  }
  return set[(36 - (total % 36)) % 36] === s[14];
}
export const upiOk = (s: string) => /^[\w.-]{2,256}@[a-z][a-z0-9.-]{1,63}$/i.test(s);
export const upiLink = (id: string, name: string, paise?: number, note?: string) =>
  `upi://pay?pa=${encodeURIComponent(id).replace("%40", "@")}&pn=${encodeURIComponent(name || id)}${paise ? `&am=${(paise / 100).toFixed(2)}` : ""}&cu=INR${note ? `&tn=${encodeURIComponent(note)}` : ""}`;

/** The next number after "INV-009" is "INV-010". */
export const nextNumber = (n: string) => (/\d+$/.test(n) ? n.replace(/\d+$/, (d) => String(Number(d) + 1).padStart(d.length, "0")) : n);

const inr = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (paise: number) => inr.format(paise / 100);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "");

export function invoiceHtml(inv: Invoice, s: Sums, qr: string | null): string {
  const party = (p: Party) => `<p style="margin:0;font-weight:bold">${esc(p.name)}</p>${p.address.trim() ? `<p style="margin:2px 0 0">${esc(p.address.trim()).replace(/\n/g, "<br>")}</p>` : ""}${inv.gst && p.gstin ? `<p style="margin:2px 0 0">GSTIN: ${esc(p.gstin)}</p>` : ""}${p.phone ? `<p style="margin:2px 0 0">Phone: ${esc(p.phone)}</p>` : ""}`;
  const hsn = inv.lines.some((l) => l.hsn.trim());
  const cell = "border:1px solid #bbb;padding:5px 7px";
  const num = `${cell};text-align:right;white-space:nowrap`;
  const head = ["#", "Description", ...(hsn ? ["HSN/SAC"] : []), "Qty", "Rate", ...(inv.gst ? ["GST"] : []), "Amount"];
  const lines = inv.lines
    .map((l, i) => `<tr><td style="${cell}">${i + 1}</td><td style="${cell}">${esc(l.what)}</td>${hsn ? `<td style="${cell}">${esc(l.hsn)}</td>` : ""}<td style="${num}">${esc(l.qty || "0")}</td><td style="${num}">${money(scaled(l.rate, 2) ?? 0)}</td>${inv.gst ? `<td style="${num}">${esc(l.gst || "0")}%</td>` : ""}<td style="${num}">${money(s.lines[i]!.amount)}</td></tr>`)
    .join("");
  const sumRow = (label: string, value: string, strong = false) => `<tr><td style="border:0;padding:3px 7px;${strong ? "font-weight:bold;border-top:1px solid #111" : ""}">${label}</td><td style="border:0;padding:3px 7px;text-align:right;white-space:nowrap;${strong ? "font-weight:bold;border-top:1px solid #111" : ""}">${value}</td></tr>`;
  const taxes = s.rates.flatMap((r) => (inv.outside ? [sumRow(`IGST ${r.rate}% on ${money(r.taxable)}`, money(r.tax))] : [sumRow(`CGST ${r.rate / 2}% on ${money(r.taxable)}`, money(r.cgst)), sumRow(`SGST ${r.rate / 2}% on ${money(r.taxable)}`, money(r.sgst))])).join("");
  return `<div style="font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:1.45">
<table style="width:100%"><tr><td style="border:0;padding:0">${party(inv.from)}</td><td style="border:0;padding:0;text-align:right"><p style="margin:0;font-size:22px;font-weight:bold">${inv.gst ? "TAX INVOICE" : "INVOICE"}</p><p style="margin:4px 0 0">No. ${esc(inv.number)}</p><p style="margin:0">Date: ${day(inv.date)}</p>${day(inv.due) ? `<p style="margin:0">Due: ${day(inv.due)}</p>` : ""}</td></tr></table>
<p style="margin:22px 0 2px;color:#666;font-size:11px">BILL TO</p>${party(inv.to)}
<table style="width:100%;margin-top:20px"><tr>${head.map((h, i) => `<th style="${i > 1 && h !== "HSN/SAC" ? num : cell};background:#f1efea">${h}</th>`).join("")}</tr>${lines}</table>
<table style="width:100%;margin-top:12px"><tr><td style="border:0;padding:0;width:48%">${qr ? `<img src="${qr}" width="120" height="120" alt="UPI QR code"><p style="margin:2px 0 0;font-size:11px">Scan to pay by UPI<br>${esc(inv.upi)}</p>` : ""}</td><td style="border:0;padding:0"><table style="width:100%">
${sumRow("Subtotal", money(s.subtotal))}${s.discount ? sumRow("Discount", `- ${money(s.discount)}`) : ""}${taxes}${s.round ? sumRow("Rounding", `${s.round < 0 ? "- " : ""}${money(Math.abs(s.round))}`) : ""}${sumRow("Total (Rs.)", money(s.total), true)}</table></td></tr></table>
<p style="margin:14px 0 0"><b>In words:</b> ${rupeesInWords(s.total)}</p>
${inv.notes.trim() ? `<p style="margin:14px 0 0">${esc(inv.notes.trim()).replace(/\n/g, "<br>")}</p>` : ""}
<p style="margin:60px 0 0;text-align:right">For ${esc(inv.from.name)}<br><br><br>Authorised signature</p></div>`;
}
