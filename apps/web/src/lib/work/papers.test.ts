import { describe, expect, it } from "vitest";
import { askText, LISTS, monthsIn, newClient, nextMonth, paperKind, place, tellPaper, waPhone } from "./papers";

const gst = () => newClient("Kiran Books", "98765 43210", LISTS[0]!, "2026-12", "2027-01-10");
const itr = () => newClient("Asha Rao", "", LISTS[1]!, null, null);
const need = (c: ReturnType<typeof gst>, id: string | null) => c.needs.find((n) => n.id === id)?.name ?? null;

describe("papers a client sends", () => {
  it("knows the common ones by their words", () => {
    expect(paperKind("INCOME TAX DEPARTMENT Permanent Account Number ABCPE1234F")?.id).toBe("pan");
    expect(paperKind("Government of India 2345 6789 0123")?.id).toBe("aadhaar");
    expect(paperKind("Statement of account. Opening balance 200")?.id).toBe("statement");
    expect(paperKind("Hello")).toBeNull();
  });
  it("ticks off the right one, and asks when the month or the name is wrong", () => {
    const c = gst();
    const right = tellPaper(c, "dec.pdf", "Kiran Books\nAccount statement 01/12/2026 to 31/12/2026\nOpening balance 200");
    expect([need(c, right.needId), right.state]).toEqual(["Bank statement", "got"]);
    const old = tellPaper(c, "nov.pdf", "Kiran Books\nAccount statement 01/11/2026 to 30/11/2026\nOpening balance 200");
    expect([old.state, old.why]).toEqual(["check", "Bank statement, but it's of November 2026, not December 2026."]);
    const pan = tellPaper(itr(), "pan.jpg", "INCOME TAX DEPARTMENT\nRavi Kumar\nPermanent Account Number\nABCPE1234F");
    expect(pan.why).toContain("doesn't show the name Asha Rao");
  });
  it("tells a bill they gave from one they got", () => {
    const c = gst();
    expect(need(c, tellPaper(c, "a.pdf", "Kiran Books\nTax invoice\nBill to: Lake Cafe\nDate 04/12/2026\nTotal 500").needId)).toBe("Sales bills");
    expect(need(c, tellPaper(c, "b.pdf", "Paper House\nTax invoice\nBill to:\nKiran Books\nDate 04/12/2026\nTotal 500").needId)).toBe("Purchase bills");
  });
  it("leaves alone what it can't tell", () => {
    expect(tellPaper(gst(), "IMG_1.jpg", "holiday in Goa").needId).toBeNull();
  });
  it("puts a file in one place only, and starts a month again", () => {
    const c = gst();
    const [a, b] = [c.needs[0]!.id, c.needs[1]!.id];
    const one = place(c, "f1", { needId: a, state: "check", why: "" });
    const two = place(one, "f1", { needId: b, state: "check", why: "" });
    expect(two.needs.map((n) => n.files.length)).toEqual([0, 1, 0, 0]);
    expect(two.needs[0]!.state).toBe("waiting");
    const next = nextMonth({ ...two, due: "2027-01-31" });
    expect([next.period, next.due, next.needs[1]!.files.length]).toEqual(["2027-01", "2027-02-28", 0]);
  });
  it("keeps what's right when a doubtful second one comes", () => {
    const c = gst();
    const st = c.needs[2]!.id;
    const one = place(c, "right", { needId: st, state: "got", why: "" });
    const two = place(one, "old", { needId: st, state: "check", why: "Of November" });
    expect([two.needs[2]!.state, two.needs[2]!.files.length, two.notes.old]).toEqual(["got", 1, "Of November"]);
  });
  it("asks only for what's missing", () => {
    const c = gst();
    c.needs[0]!.state = "got";
    const text = askText(c, "https://x/#k");
    expect(text).not.toContain("Sales bills");
    expect(text).toContain("still need");
    expect(text).toContain("10 January");
    expect(waPhone(c.phone)).toBe("919876543210");
  });
  it("reads months", () => {
    expect([...monthsIn("04/12/2026, 5 Nov 2026, 2026-10-01")].sort()).toEqual(["2026-10", "2026-11", "2026-12"]);
  });
});
