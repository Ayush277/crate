import { expect, it } from "vitest";
import { wordsIn } from "../ai/video";
import { wordsUnder } from "./marked-text";

it("takes only the words under a mark", () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, w: 40, h: 12 });
  const words = [word("Rent", 0, 100), word("is", 50, 100), word("due", 100, 100), word("Later", 0, 60)];
  expect(wordsUnder(words, { from: { x: 48, y: 98 }, to: { x: 142, y: 114 } }, false).trim()).toBe("is due");
});
it("finds the words in an answer however it's wrapped", () => {
  expect(wordsIn({ steps: [{ content: [{ type: "text", text: "Hello " }] }, { content: [{ type: "text", text: "there" }] }] })).toBe("Hello there");
  expect(wordsIn(null)).toBe("");
});
