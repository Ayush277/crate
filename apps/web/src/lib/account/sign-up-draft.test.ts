// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { dropDraft, keepDraft, readDraft } from "./sign-up-draft";

describe("what's typed on the sign-up page", () => {
  beforeEach(() => window.localStorage.clear());

  it("comes back tidied, once signing in has finished", () => {
    keepDraft({ display_name: "  Asha Rao ", role: "Designer" }, 1000);
    expect(readDraft(2000)).toEqual({ display_name: "Asha Rao", role: "Designer" });
    dropDraft();
    expect(readDraft(2000)).toBeNull();
  });

  it("keeps nothing when nothing was typed, and forgets an old attempt", () => {
    keepDraft({ display_name: "Asha", role: "" }, 1000);
    expect(readDraft(1000 + 31 * 60_000)).toBeNull();
    keepDraft({ display_name: " ", role: "" }, 1000);
    expect(readDraft(1000)).toBeNull();
  });

  it("isn't thrown by something else under the same key, and keeps to the profile's limits", () => {
    window.localStorage.setItem("crate.signup", "{");
    expect(readDraft()).toBeNull();
    window.localStorage.setItem("crate.signup", JSON.stringify({ display_name: 5, role: "x".repeat(200), at: 1000 }));
    expect(readDraft(1000)).toEqual({ display_name: "", role: "x".repeat(80) });
  });
});
