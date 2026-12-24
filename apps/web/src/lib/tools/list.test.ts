import { describe, expect, it } from "vitest";
import { mostUsed, TOOL_GROUPS, TOOLS } from "./list";

describe("tools", () => {
  it("are each in exactly one group", () => {
    expect(TOOL_GROUPS.flatMap((g) => g.tools).sort()).toEqual(TOOLS.map((t) => t.id).sort());
  });
  it("come most used first, once there's something to go on", () => {
    expect(mostUsed({})).toEqual([]);
    expect(mostUsed({ scan: 1 })).toEqual([]);
    expect(mostUsed({ scan: 2, qr: 5, gone: 9 })).toEqual(["qr", "scan"]);
  });
});
