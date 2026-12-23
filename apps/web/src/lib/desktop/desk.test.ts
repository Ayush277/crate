import { describe, expect, it } from "vitest";
import { keyNames, keysPressed } from "./desk";

const press = (code: string, held: Partial<Record<"metaKey" | "altKey" | "ctrlKey" | "shiftKey", boolean>> = {}) => keysPressed({ code, metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, ...held });

describe("keys for search", () => {
  it("names a combination the way the Mac app reads it", () => {
    expect(press("Space", { altKey: true })).toBe("Alt+Space");
    expect(press("KeyK", { metaKey: true, shiftKey: true })).toBe("Shift+Super+KeyK");
    expect(press("F5")).toBe("F5");
  });
  it("doesn't take ordinary typing away", () => {
    expect(press("KeyK")).toBeNull();
    expect(press("KeyK", { shiftKey: true })).toBeNull();
    expect(press("AltLeft", { altKey: true })).toBeNull();
  });
  it("shows them as the Mac does", () => {
    expect(keyNames("Shift+Super+KeyK")).toEqual(["⇧", "⌘", "K"]);
    expect(keyNames("Alt+Space")).toEqual(["⌥", "Space"]);
  });
});
