import assert from "node:assert/strict";
import { test } from "vitest";
import type { Reading } from "../ai/reading.ts";
import { checkTasks, meetingDay, tasksByCrate, whenSaid } from "./meeting.ts";

// 2026-12-29 is a Tuesday.
const T = "2026-12-29";
test("words for a day become that day", () => {
  const cases: [string, string | null][] = [["by Friday", "2027-01-01"], ["next Friday", "2027-01-08"], ["next Monday", "2027-01-04"], ["tomorrow", "2026-12-30"], ["in two weeks", "2027-01-12"], ["15 Jan", "2027-01-15"], ["January 5th, 2027", "2027-01-05"], ["end of the month", "2026-12-31"], ["05/02/2027", "2027-02-05"], ["within 3 working days", "2027-01-01"], ["end of week", "2027-01-01"], ["the 10th", "2027-01-10"], ["soon", null], ["31 Feb", null]];
  for (const [said, day] of cases) assert.equal(whenSaid(said, T), day, said);
});

const lines = ["Asha to send the price list by Friday.", "We talked about the weather.", "- [ ] Ravi: call the printer (15 Jan)", "- [x] Ravi: book the hall", "Action: order new chairs", "[12:04] Meera will check the lease tomorrow"].map((text, i) => ({ n: i + 1, text }));
test("plain notes give up their tasks without an AI", () => {
  const got = tasksByCrate(lines, T);
  assert.deepEqual(got.map((t) => [t.who, t.title, t.date, t.line?.n]), [["Asha", "Send the price list", "2027-01-01", 1], ["Ravi", "Call the printer", "2027-01-15", 3], ["", "Order new chairs", null, 5], ["Meera", "Check the lease", "2026-12-30", 6]]);
});

test("a person the notes never name is left out, and a wrong line is put right", () => {
  const r = { kind: "lines", lines, file: { id: "f", name: "n", formatId: "md", modifiedAt: 1 } } as Reading;
  const [t] = checkTasks([{ task: "Order new chairs", person: "Suresh", when: "", line: 2 }], r, T);
  assert.equal(t!.who, "");
  assert.equal(t!.line?.n, 5);
});

test("the day of the meeting comes from the file's name", () => {
  assert.equal(meetingDay("Weekly sync — 2026-12-13 — 14-30.md", []), "2026-12-13");
  assert.equal(meetingDay("Notes.md", [{ n: 1, text: "Held on 4 December 2026" }]), "2026-12-04");
});
