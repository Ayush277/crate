import { describe, expect, it } from "vitest";
import { addMoney, changeMoney, readMoney, removeMoney, type NewEntry } from "@/lib/tools/money";
import { answerMoney } from "./answer";
import { readBill } from "./bill";
import { looksLikeMessage, readMessages } from "./message";
import { groupSums, grouped, monthReport, moveSpan, nextDue, rangeOf } from "./month";
import { readSpending, soundsLikeMoney } from "./say";
import { alreadyIn, fromGrid, readStatement } from "./statement";

const T = "2026-12-29";
const entry = (over: Partial<NewEntry>): NewEntry => ({ date: T, type: "Spent", category: "Travel", sub: "", amount: 1000, shop: "", note: "", source: "", bill: "", ...over });

describe("saying it", () => {
  it("finds the amount, the group and the shop", () => {
    expect(readSpending("I ate burger 390 rupees at McDonald's", T)).toMatchObject([{ amount: 39000, category: "Food and drinks", sub: "Eating out", shop: "McDonald's", date: T }]);
    expect(readSpending("Monday petrol 500, Tuesday groceries 1,200", T).map((s) => [s.date, s.amount])).toEqual([["2026-12-28", 50000], [T, 120000]]);
  });
  it("leaves plans alone", () => {
    for (const s of ["call Rahul tomorrow", "book flight 5 pm", "how much is 500?"]) expect(soundsLikeMoney(s, T), s).toBe(false);
  });
});

describe("payment messages", () => {
  const debit = "Rs.390.00 debited from A/c XX1234 on 24-12-26 to VPA mcdonalds.42@ybl. UPI Ref 436512345678. Avl Bal Rs 12,000.50";
  it("reads what went out, not the balance", () => {
    expect(looksLikeMessage(debit)).toBe(true);
    expect(readMessages(debit, T)).toMatchObject([{ date: "2026-12-24", type: "Spent", amount: 39000, shop: "McDonald's" }]);
  });
  it("ignores codes and bills to come", () => {
    expect(readMessages("123456 is the OTP for Rs 500 purchase at Flipkart.", T)).toEqual([]);
    expect(readMessages("Your bill of Rs 1840 is due on 31 Dec", T)).toEqual([]);
  });
});

describe("statements", () => {
  const rows = [["Date", "Narration", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"], ["01/12/26", "NEFT CR-ACME PVT LTD-SALARY", "", "50,000.00", "62,000.00"], ["03/12/26", "UPI-MCDONALDS-MCD.42@YBL-436512345678", "390.00", "", "61,610.00"]];
  it("tells in from out by the columns", () => {
    expect(readStatement(fromGrid(rows), T).list.map((p) => [p.date, p.type, p.amount])).toEqual([["2026-12-01", "Received", 5000000], ["2026-12-03", "Spent", 39000]]);
  });
  it("tells them apart by the balance when there are no headings", () => {
    const r = readStatement(fromGrid([["12 Dec 2026", "UBER", "220.00", "9,780.00"], ["13 Dec 2026", "AMIT KUMAR", "300.00", "10,080.00"]]), T);
    expect(r.list[1]).toMatchObject({ type: "Received", amount: 30000 });
  });
  it("knows what's in the diary already, once each", () => {
    const p = { date: "2026-12-03", type: "Spent" as const, amount: 39000 };
    expect(alreadyIn([p, p], [{ ...p, date: "2026-12-02" }])).toEqual([true, false]);
  });
});

it("takes the grand total off a bill", () => {
  expect(readBill("SHARMA MEDICAL STORE\nDate: 20-12-26\nSub Total 352.00\nGrand Total 370.00", T)).toMatchObject({ amount: 37000, date: "2026-12-20", category: "Health" });
});

describe("the file", () => {
  const old = "Date,Type,Category,Amount,Note\n2026-12-01,Spent,Groceries,120,Milk\n";
  it("keeps older files and adds the new columns at the end", () => {
    const next = addMoney(old, entry({ shop: "Uber", sub: "Cab and auto" }));
    expect(next.split("\n")[0]).toBe("Date,Type,Category,Amount,Note,Subcategory,Shop,Source,Bill");
    expect(readMoney(next).entries).toHaveLength(2);
    expect(grouped(readMoney(old).entries)[0]).toMatchObject({ category: "Food and drinks", sub: "Groceries" });
  });
  it("changes and removes the entry that was meant", () => {
    const text = addMoney(addMoney("", entry({ note: "one" })), entry({ note: "two" }));
    const two = readMoney(text).entries[1]!;
    expect(readMoney(changeMoney(text, two, { amount: 2500 })).entries.map((e) => e.amount)).toEqual([1000, 2500]);
    expect(readMoney(removeMoney(text, two)).entries.map((e) => e.note)).toEqual(["one"]);
  });
  it("never lets a note run as a formula", () => expect(addMoney("", entry({ note: "=1+1" }))).toContain("'=1+1"));
});

describe("sums", () => {
  const list = readMoney(addMoney("", entry({ category: "Food and drinks", sub: "Eating out", amount: 3000 }), entry({ category: "Food and drinks", sub: "Groceries", amount: 7000, date: "2026-12-02" }), entry({ amount: 500, date: "2026-11-05" }))).entries;
  it("adds up groups and what's inside them", () => expect(groupSums(list)[0]).toMatchObject({ name: "Food and drinks", amount: 10000, subs: [{ name: "Groceries", amount: 7000 }, { name: "Eating out", amount: 3000 }] }));
  it("compares with the same days of the month before", () => expect(monthReport(list, "2026-12", T, 20000, {})).toMatchObject({ spent: 10000, before: 500, left: Math.floor(10000 / 3) }));
  it("answers questions exactly", () => expect(answerMoney("how much did I spend on food this month?", list, T)).toMatchObject({ amount: 10000, count: 2 }));
  it("keeps the 31st after a short month", () => {
    const b = { id: "a", name: "Rent", amount: 1, due: "2027-01-31", repeat: "monthly" as const, category: "", sub: "" };
    expect(nextDue(b)).toBe("2027-02-28");
    expect(nextDue({ ...b, due: "2027-02-28" }, 31)).toBe("2027-03-31");
  });
  it("starts weeks on Monday", () => {
    expect(rangeOf("week", T)).toEqual(["2026-12-28", "2027-01-03"]);
    expect(moveSpan("month", "2027-01-31", 1)).toBe("2027-02-28");
  });
});
