import { describe, expect, it } from "vitest";
import { calculate, formatResult } from "./math";

describe("document calculator", () => {
  it("does arithmetic with precedence, powers, percent and functions", () => {
    expect(calculate("2 + 3 × 4")).toBe(14);
    expect(calculate("(2+3)*4 =")).toBe(20);
    expect(calculate("2^3^2")).toBe(512);
    expect(calculate("-3^2")).toBe(-9);
    expect(calculate("50% * 80")).toBe(40);
    expect(calculate("sqrt(16) + round(2.6)")).toBe(7);
    expect(formatResult(calculate("0.1+0.2")!)).toBe("0.3");
    expect(calculate("1,200 / 4")).toBe(300);
  });
  it("refuses anything that isn't maths", () => {
    expect(calculate("alert(1)")).toBeNull();
    expect(calculate("hello")).toBeNull();
    expect(calculate("2 +")).toBeNull();
    expect(calculate("1/0")).toBeNull();
  });
});

import { trailingExpression } from "./math";
describe("trailing expression", () => {
  it("finds maths before =, and ignores dates and plain numbers", () => {
    expect(trailingExpression("Total is 1250 × 12")).toBe("1250 × 12");
    expect(trailingExpression("2024-12-13")).toBeNull();
    expect(trailingExpression("42")).toBeNull();
  });
});
