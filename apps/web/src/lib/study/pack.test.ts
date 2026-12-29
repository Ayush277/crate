import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reading } from "../ai/reading.ts";
import { checkPart, joinParts, packMarkdown, standing, weakSpots, type Pack } from "./pack.ts";

const notes = { file: { id: "f", name: "Notes.pdf", formatId: "pdf", modifiedAt: 1 }, kind: "lines", lines: [{ n: 1, text: "Water boils at 100 degrees at sea level.", page: 1 }, { n: 2, text: "It freezes at 0 degrees.", page: 2 }], pages: "page" } as Reading;
const got = {
  points: [{ text: "Water boils at 100 degrees.", source: "Water boils at 100 degrees at sea level." }, { text: "Made up.", source: "Nothing in the notes says this at all" }],
  cards: [{ front: "When does water freeze?", back: "At 0 degrees", source: "It freezes at 0 degrees." }, { front: "", back: "x", source: "" }],
  choices: [{ q: "Boils at?", right: "100", wrong: ["100", "50", "50", "70"], why: "", source: "Water boils at 100 degrees at sea level." }, { q: "Too few", right: "1", wrong: ["1"], why: "", source: "" }],
  opens: [{ q: "Why?", answer: "Because", source: "" }],
};
const pack = (over: Partial<Pack> = {}): Pack => ({ id: "p", name: "Notes", at: 1, files: [{ id: "f", name: "Notes.pdf" }], ...checkPart(got, notes, "2026-12-29", () => 0), ...over }) as Pack;

test("a line gets its page only when the notes really say it", () => {
  const p = pack();
  assert.equal(p.points[0]!.proof?.page, 1);
  assert.equal(p.points[1]!.proof, undefined);
  assert.equal(p.cards.length, 1);
});

test("a quiz question keeps one right answer among different wrong ones", () => {
  const [c, ...rest] = pack().choices;
  assert.equal(rest.length, 0);
  assert.equal(c!.options[c!.right], "100");
  assert.deepEqual([...c!.options].sort(), ["100", "50", "70"]);
});

test("the same thing found in two parts is kept once", () => {
  const p = pack();
  assert.equal(joinParts([p, p]).points.length, 2);
});

test("what went wrong points back to its page, and counts as not known", () => {
  const p = pack();
  p.choices[0]!.last = false;
  assert.equal(weakSpots(p)[0]!.proof.page, 1);
  assert.equal(standing(p, "2026-12-29").known, 0);
  assert.equal(standing(p, "2026-12-29").due, 1);
  assert.match(packMarkdown(p), /Water boils/);
});
