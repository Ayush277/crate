import { describe, expect, it } from "vitest";
import type { Reading } from "../ai/reading";
import { checkTerms, decideBy, nextTerm, noticeDays, stateOf, termsByCrate, yearly, type Renewal } from "./renewals";

const T = "2026-12-29";
const reading = (text: string, name = "Shop lease.pdf"): Reading => ({ file: { id: "f", name, formatId: "pdf", modifiedAt: 1 }, kind: "lines", lines: text.split("\n").map((t, i) => ({ n: i + 1, text: t, page: 1 })) });
const LEASE = `Lease agreement
The lease is valid from 1 March 2026 to 28 February 2027.
The monthly rent is Rs 18,500, payable by the 5th.
A deposit of Rs 55,500 has been paid.
Either side may end it with two months' written notice.
It shall be automatically renewed for a further term unless notice is given.
The rent will increase by 10% at each renewal.`;

describe("papers with a day that costs money", () => {
  it("reads a plain lease by itself", () => {
    const r = termsByCrate(reading(LEASE), T);
    expect([r.kind, r.end, r.notice, r.amount, r.every, r.auto, r.rise]).toEqual(["Rent", "2027-02-28", 60, 1850000, "month", true, "10%"]);
    expect(r.from.notice?.text).toContain("two months");
    expect(decideBy(r)).toBe("2026-12-30");
    expect(stateOf(r, T)).toBe("now");
    expect(yearly(r)).toBe(22200000);
  });
  it("reads lengths of notice", () => {
    expect(["sixty (60) days", "2 months", "one week", "soon"].map(noticeDays)).toEqual([60, 60, 7, null]);
  });
  it("drops an amount that isn't on the line it points at, and a name the paper doesn't have", () => {
    const none = { value: "", line: 0 };
    const own = { ...termsByCrate(reading(LEASE), T), amount: null, from: {} } as Renewal;
    const r = checkTerms({ name: "Shop rent", kind: "Rent", other_side: "Mr Nobody", last_day: { value: "28 February 2027", line: 2 }, notice: none, amount: { value: "99999", line: 3 }, every: "month", renews_by_itself: none, price_rise: none }, reading(LEASE), own, T);
    expect([r.amount, r.who, r.end]).toEqual([null, "", "2027-02-28"]);
  });
  it("moves on by one term, and stops asking when it's over", () => {
    const r = termsByCrate(reading(LEASE), T);
    expect(nextTerm({ ...r, kind: "Insurance" }).end).toBe("2028-02-28");
    expect(stateOf({ ...r, over: true }, T)).toBe("over");
    expect(stateOf({ ...r, end: "2026-12-01" }, T)).toBe("passed");
  });
});
