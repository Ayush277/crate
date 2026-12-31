import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

/** A relay that's asleep: no to everything until `ms` have gone by. */
async function asleep(ms: number, own = "wss://relay.test") {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_RELAY_URL", "wss://relay.test");
  const up = Date.now() + ms;
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    if (Date.now() < up) throw new TypeError("Failed to fetch");
    return new Response("Crate relay: ok.");
  });
  vi.stubGlobal(
    "WebSocket",
    class {
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        setTimeout(() => (Date.now() < up ? this.onerror?.() : this.onopen?.()), 10);
      }
      close() {}
    },
  );
  const { reachRelay } = await import("./default-relay");
  const ctl = new AbortController();
  let answer: boolean | undefined;
  void reachRelay(own, ctl.signal).then((a) => (answer = a));
  return { asked, ctl, after: async (t: number) => (await vi.advanceTimersByTimeAsync(t), answer) };
}

describe("reaching a relay", () => {
  it("waits for Crate's own to wake up", async () => {
    const r = await asleep(50_000);
    expect(await r.after(40_000)).toBeUndefined();
    expect(await r.after(15_000)).toBe(true);
    expect(r.asked[0]).toBe("https://relay.test/health");
  });

  it("isn't fooled by the host's own page while it starts", async () => {
    const r = await asleep(50_000);
    vi.stubGlobal("fetch", async () => new Response("<html>Service waking up</html>"));
    expect(await r.after(40_000)).toBeUndefined();
    vi.stubGlobal("fetch", async () => new Response("Crate relay: ok."));
    expect(await r.after(15_000)).toBe(true);
  });

  it("gives up in the end, and at once when it's cancelled", async () => {
    expect(await (await asleep(1e9)).after(95_000)).toBe(false);
    vi.resetModules();
    const r = await asleep(1e9);
    await r.after(5000);
    r.ctl.abort();
    expect(await r.after(0)).toBe(false);
  });

  it("doesn't keep somebody waiting for an address that isn't a relay", async () => {
    expect(await (await asleep(1e9, "ws://localhost:9")).after(15_000)).toBe(false);
  });

  it("knows the address the page must be allowed to ask", async () => {
    const { relayOrigin } = await import("./default-relay");
    expect(relayOrigin("wss://relay.test/path")).toBe("https://relay.test");
    expect(relayOrigin("ws://localhost:8787")).toBe("");
    expect(relayOrigin("")).toBe("");
  });
});
