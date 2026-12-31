import { describe, expect, it } from "vitest";
import { linkEnded, type LiveFile } from "./rooms";

const rec = (more: Partial<LiveFile>): LiveFile => ({ fileId: "f", relay: "", room: "r", key: "k", role: "owner", name: "Plan.txt", kind: "txt", since: 0, ...more });

describe("whether an Edit link has ended", () => {
  it("goes by its end date", () => {
    expect(linkEnded(rec({ via: "link", expires: 100 }), 99)).toBe(false);
    expect(linkEnded(rec({ via: "link", expires: 100 }), 100)).toBe(true);
  });
  it("never says so of a live file, or when the end isn't known", () => {
    expect(linkEnded(rec({ expires: 100 }), 200)).toBe(false);
    expect(linkEnded(rec({ via: "link", expires: null }), 200)).toBe(false);
    expect(linkEnded(rec({ via: "link" }), 200)).toBe(false);
  });
});
