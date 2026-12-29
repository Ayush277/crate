import { describe, expect, it } from "vitest";
import { modelName, seconds, short, tokensIn, totalOf } from "./tokens";

describe("tokens", () => {
  it("are estimated by the script the words are in", () => {
    expect(tokensIn("")).toBe(0);
    expect(tokensIn("The deposit is returned in thirty days.")).toBe(10);
    expect(tokensIn("जमा राशि तीस दिन में")).toBeGreaterThan(tokensIn("deposit in thirty da"));
    expect(tokensIn("押金三十天内退还")).toBe(8);
  });

  it("are written short", () => {
    expect([940, 3210, 9960, 64_200, 1_240_000].map(short)).toEqual(["940", "3.2k", "10k", "64k", "1.2M"]);
    expect([2430, 41_000, 125_000].map(seconds)).toEqual(["2.4 s", "41 s", "2 min 5 s"]);
  });

  it("add up, and name the model plainly", () => {
    expect(totalOf([{ id: "rules", tokens: 900 }, { id: "question", tokens: 12 }])).toBe(912);
    expect(modelName("google/gemini-3-flash:free")).toBe("gemini-3-flash");
    expect(modelName("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5");
  });
});
