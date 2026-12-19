import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { macAppLink } from "@/lib/account/mac-sign-in";
import { checkForUpdate, installUpdate, resetUpdates } from "./updates";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

const update = { version: "bbbbbbb2", title: "Better tables", size: 12_000_000, needsApp: false };

describe("Mac app updates", () => {
  beforeEach(() => {
    resetUpdates();
    invoke.mockReset();
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "update_check" ? update : null));
  });
  afterEach(() => vi.useRealTimers());

  it("finds an update and installs it before reloading", async () => {
    expect(await checkForUpdate(true)).toBe(true);
    const reload = vi.fn();
    await installUpdate(reload);
    expect(invoke).toHaveBeenLastCalledWith("update_install", undefined, undefined);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("waits for an editor to save before reloading, and never reloads over unsaved changes", async () => {
    vi.useFakeTimers();
    let pending = true;
    const warn = (e: Event) => pending && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    const reload = vi.fn();
    const done = installUpdate(reload);
    await vi.advanceTimersByTimeAsync(1000);
    expect(reload).not.toHaveBeenCalled();
    pending = false;
    await vi.advanceTimersByTimeAsync(500);
    await done;
    expect(reload).toHaveBeenCalledOnce();

    resetUpdates();
    pending = true;
    const stuck = expect(installUpdate(reload)).rejects.toThrow(/unsaved changes/);
    await vi.advanceTimersByTimeAsync(15_000);
    await stuck;
    expect(reload).toHaveBeenCalledOnce();
    window.removeEventListener("beforeunload", warn);
  });

  it("keeps the current version when an install fails", async () => {
    invoke.mockRejectedValue({ kind: "failed", message: "The update didn't download properly." });
    const reload = vi.fn();
    await expect(installUpdate(reload)).rejects.toThrow("download properly");
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("returning from sign-in to the Mac app", () => {
  it("hands over only a well-formed code", () => {
    expect(macAppLink("?code=0a1b2c3d-4e5f")).toEqual({ link: "io.github.ayush277.crate://auth?code=0a1b2c3d-4e5f", ok: true });
    expect(macAppLink("?error=access_denied")?.ok).toBe(false);
    expect(macAppLink("", "#error=access_denied")?.ok).toBe(false);
    expect(macAppLink("?code=javascript:alert(1)")).toBeNull();
    expect(macAppLink("")).toBeNull();
  });
});
