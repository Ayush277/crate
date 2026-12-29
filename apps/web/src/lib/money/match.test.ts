import assert from "node:assert/strict";
import { test } from "vitest";
import { matchBills, nameMatch, type MatchBill, type MatchPay } from "./match.ts";

const bill = (id: string, seller: string, rupees: number, date: string | null = "2026-06-01", more: Partial<MatchBill> = {}): MatchBill => ({ id, seller, number: "", date, amount: rupees * 100, before: null, ...more });
const pay = (id: string, line: string, rupees: number, date = "2026-06-05"): MatchPay => ({ id, date, amount: rupees * 100, line, shop: "" });

test("a bank's cut-short name still counts, and words every shop has don't", () => {
  assert.equal(nameMatch("Kiran Stationery Pvt Ltd", "UPI/DR/123/KIRAN STATIO/YESB"), 1);
  assert.equal(nameMatch("Asha Traders", "NEFT OM TRADERS"), 0);
});

test("same amount and name is sure; the amount alone is not", () => {
  const m = matchBills([bill("a", "Kiran Books", 500), bill("b", "Asha Traders", 700)], [pay("1", "UPI KIRAN BOOKS", 500), pay("2", "UPI 998877", 700)]);
  assert.deepEqual(m.pairs.map((p) => [p.bills[0], p.pays[0], p.sure]), [["a", "1", true], ["b", "2", false]]);
});

test("of two equal bills, each payment goes to its own seller", () => {
  const m = matchBills([bill("a", "Kiran Books", 500), bill("b", "Lake Cafe", 500)], [pay("1", "LAKE CAFE", 500), pay("2", "KIRAN BOOKS", 500)]);
  assert.deepEqual(new Set(m.pairs.map((p) => p.bills[0]! + p.pays[0]!)), new Set(["a2", "b1"]));
});

test("one payment for several bills, and one bill in parts", () => {
  const m = matchBills([bill("a", "Kiran Books", 500), bill("b", "Kiran Books", 300), bill("c", "Lake Cafe", 1000)], [pay("1", "KIRAN BOOKS", 800), pay("2", "LAKE CAFE", 600), pay("3", "LAKE CAFE", 400)]);
  assert.equal(m.pairs.length, 2);
  assert.deepEqual([m.noBill.length, m.unpaid.length], [0, 0]);
});

test("tax held back is named, and is never called sure without the bill's number", () => {
  const m = matchBills([bill("a", "Kiran Design", 11800, "2026-06-01", { before: 10000_00 })], [pay("1", "NEFT KIRAN DESIGN", 10800)]);
  assert.match(m.pairs[0]!.why, /10%.*TDS/);
  assert.equal(m.pairs[0]!.sure, false);
});

test("a payment made twice is pointed out, and what's left is listed", () => {
  const m = matchBills([bill("a", "Kiran Books", 500), bill("z", "Nobody Paid", 90)], [pay("1", "KIRAN BOOKS", 500), pay("2", "KIRAN BOOKS", 500, "2026-06-09")]);
  assert.equal(m.noBill[0]!.twice, m.pairs[0]!.pays[0]);
  assert.deepEqual(m.unpaid, ["z"]);
});

test("a payment long before the bill isn't for it", () => {
  assert.equal(matchBills([bill("a", "Kiran Books", 500, "2026-06-30")], [pay("1", "KIRAN BOOKS", 500, "2026-05-01")]).pairs.length, 0);
});
