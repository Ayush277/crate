// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { reveal } from "./reveal";

describe("a new look spreading from its button", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("just changes in a browser without view transitions, or with reduced motion", () => {
    const change = vi.fn();
    reveal(document.body, change, () => true);
    expect(change).toHaveBeenCalledTimes(1);

    const start = vi.fn();
    Object.assign(document, { startViewTransition: start });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    reveal(document.body, change, () => true);
    expect(change).toHaveBeenCalledTimes(2);
    expect(start).not.toHaveBeenCalled();
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    expect(document.documentElement.dataset.reveal).toBeUndefined();
  });
});
