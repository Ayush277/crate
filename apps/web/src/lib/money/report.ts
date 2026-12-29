/** The month on paper: a PDF to read and an Excel file to work with. Every sum is Crate's own. */
import type { Entry } from "@/lib/tools/money";
import type { MonthReport } from "./month";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const monthTitle = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/** One plain sentence on how the month compares. */
export function verdict(r: MonthReport, show: (n: number) => string, current: boolean): string {
  const parts: string[] = [];
  if (r.limit) parts.push(r.spent > r.limit ? `${show(r.spent - r.limit)} over the limit of ${show(r.limit)}` : `${show(r.limit - r.spent)} left of the ${show(r.limit)} limit`);
  if (r.before) {
    const d = r.spent - r.before;
    parts.push(d === 0 ? "the same as the month before" : `${show(Math.abs(d))} ${d > 0 ? "more" : "less"} than ${current ? "by this day last month" : "the month before"}`);
  }
  const text = parts.join(", ");
  return text ? `${text[0]!.toUpperCase()}${text.slice(1)}.` : "";
}

export function reportHtml(r: MonthReport, entries: readonly Entry[], show: (n: number) => string, current: boolean): string {
  const rows = (cells: string[][], head: string[]) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${cells.map((c) => `<tr>${c.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const list = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
  return [
    `<h1>Money in ${esc(monthTitle(r.month))}</h1>`,
    `<p><strong>Spent ${show(r.spent)}</strong> · Received ${show(r.got)} · ${show(r.average)} a day</p>`,
    `<p>${esc(verdict(r, show, current))}</p>`,
    r.groups.length
      ? `<h2>Where it went</h2>${rows(
          r.groups.flatMap((g) => [[`<strong>${esc(g.name)}</strong>`, `<strong>${show(g.amount)}</strong>`, `${Math.round((g.amount / r.spent) * 100)}%`, g.limit ? (g.amount > g.limit ? `${show(g.amount - g.limit)} over` : `${show(g.limit - g.amount)} left`) : ""], ...g.subs.map((s) => [`&nbsp;&nbsp;&nbsp;${esc(s.name)}`, show(s.amount), "", ""])]),
          ["Group", "Spent", "Share", "Limit"],
        )}`
      : "",
    r.moved.length ? `<h2>What changed</h2>${rows(r.moved.map((m) => [esc(m.name), show(m.before), show(m.now), `${m.now > m.before ? "+" : "−"}${show(Math.abs(m.now - m.before))}`]), ["Group", "Before", "Now", "Difference"])}` : "",
    list.length ? `<h2>Every entry</h2>${rows(list.map((e) => [e.date, e.type, esc([e.category, e.sub].filter(Boolean).join(" › ")), esc([e.shop, e.note].filter(Boolean).join(", ")), show(e.amount)]), ["Date", "Type", "Group", "Where and what", "Amount"])}` : "",
  ].join("\n");
}

export async function reportBook(r: MonthReport, entries: readonly Entry[]): Promise<Blob> {
  const XLSX = await import("xlsx");
  const list = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
  const all = XLSX.utils.aoa_to_sheet([["Date", "Type", "Group", "Inside it", "Amount", "Shop", "Note"], ...list.map((e) => [new Date(`${e.date}T12:00Z`), e.type, e.category, e.sub, e.amount / 100, e.shop, e.note])], { cellDates: false, dateNF: "yyyy-mm-dd" });
  all["!cols"] = [11, 10, 18, 20, 12, 22, 30].map((wch) => ({ wch }));
  const last = list.length + 1;
  // Live formulas over the entries, so changing one there changes the summary.
  const f = (formula: string, v: number) => ({ t: "n", f: formula, v, z: "#,##0.00" });
  const sumIf = (type: string, group?: string) => (group ? `SUMIFS(Entries!E2:E${last},Entries!B2:B${last},"${type}",Entries!C2:C${last},"${group.replace(/"/g, '""')}")` : `SUMIFS(Entries!E2:E${last},Entries!B2:B${last},"${type}")`);
  const top = XLSX.utils.aoa_to_sheet([[`Money in ${monthTitle(r.month)}`], [], ["Spent"], ["Received"], ...(r.limit ? [["Limit", r.limit / 100]] : []), [], ["Group", "Spent", "Limit"], ...r.groups.map((g) => [g.name, null, g.limit ? g.limit / 100 : null])]);
  top.B3 = f(sumIf("Spent"), r.spent / 100);
  top.B4 = f(sumIf("Received"), r.got / 100);
  const start = r.limit ? 8 : 7;
  r.groups.forEach((g, i) => (top[`B${start + i}`] = f(sumIf("Spent", g.name), g.amount / 100)));
  top["!cols"] = [{ wch: 24 }, { wch: 14 }, { wch: 14 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, top, "Summary");
  XLSX.utils.book_append_sheet(book, all, "Entries");
  return new Blob([XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
