import { describe, expect, it } from "vitest";
import { applyVoiceCommands, joinSpoken } from "./voice";

describe("voice typing", () => {
  it("turns spoken punctuation into marks", () => {
    expect(applyVoiceCommands("hello comma world full stop next line thanks")).toBe("hello, world.\nThanks");
  });
  it("inserts at the cursor with spacing", () => {
    expect(joinSpoken("Hi", "there", "!")).toEqual({ text: "Hi there!", caret: 8 });
    expect(joinSpoken("", "hello", "world")).toEqual({ text: "hello world", caret: 5 });
  });
});
