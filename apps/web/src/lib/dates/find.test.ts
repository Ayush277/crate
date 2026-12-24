import { describe, expect, it } from "vitest";
import { calendarFile } from "./ics";
import { findDates } from "./find";

const find = (...lines: string[]) => findDates([lines.join("\n")]).map((d) => `${d.day} ${d.what}`);

describe("dates that ask something of you", () => {
  it.each([
    ["Due Date: 15 January 2027", "2027-01-15 Payment due"],
    ["Pay by 05/02/2027 to avoid a late fee", "2027-02-05 Payment due"],
    ["Last date for submission of form: 12-Mar-27", "2027-03-12 Last date"],
    ["Apply on or before March 5, 2027", "2027-03-05 Last date"],
    ["Valid until 2027-06-30", "2027-06-30 Expires"],
    ["Date of Expiry 01.09.2031", "2031-09-01 Expires"],
    ["Departure: 9 Feb 2027 06:40", "2027-02-09 Journey"],
  ])("%s", (line, out) => expect(find(line)).toEqual([out]));

  it("matches labels to the dates in the line below", () => expect(find("Bill Date Due Date Amount", "01/01/2027 18/01/2027 900.00")).toEqual(["2027-01-18 Payment due"]));
  it("skips a line below it can't match up", () => expect(find("Due Date Amount", "01/01/2027 18/01/2027")).toEqual([]));
  it("knows when a policy ends", () => expect(find("Policy period: 1 April 2026 to 31 March 2027")).toEqual(["2027-03-31 Ends"]));
  it("works out the end of a rental agreement", () => expect(find("RENTAL AGREEMENT", "The tenancy is for a period of 11 (eleven) months", "commencing from 1st day of August 2026.")).toEqual(["2027-06-30 Ends"]));
  it("leaves other dates alone", () => {
    expect(find("Date of Birth: 12/05/2003", "Issued on 4 June 2024", "Statement from 1 May 2026 to 31 May 2026")).toEqual([]);
    expect(find("Due Date and Invoice Date: 4 June 2027")).toEqual([]);
    expect(find("Due date: 31 February 2027")).toEqual([]);
  });
});

it("writes a calendar file", async () => {
  const text = await calendarFile([{ key: "a|2027-01-31", day: "2027-01-31", title: "Payment due: Power, water", note: "x" }], new Date(0)).text();
  expect(text).toContain("DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201");
  expect(text).toContain("SUMMARY:Payment due: Power\\, water");
});
