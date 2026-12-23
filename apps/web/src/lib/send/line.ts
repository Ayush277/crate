/**
 * The way through the relay (apps/relay), used to find the other device and, when the two can't reach
 * each other directly, to carry the files. Everything goes as the relay's "aware" messages, which it
 * hands to whoever is in the room and doesn't store, apart from each device's latest one.
 */
import { fromB64, toB64 } from "@/lib/live/keys";
import { wakeRelay } from "@/lib/live/default-relay";
import type { Bytes } from "./code";

export type LineState = "waking" | "connecting" | "open" | "lost";

/** The relay takes 16 KB of text in one of these messages, which is this many bytes. */
export const LINE_MAX = 12_288;
/** It allows 50 messages a second; a few are left for the other side's answers. */
const PACE = 24;

export interface RoomKeys {
  verify: JsonWebKey;
  ownerHash: string;
}

export class Line {
  state: LineState = "waking";
  private ws: WebSocket | null = null;
  private queue: string[] = [];
  private pump: ReturnType<typeof setInterval> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tries = 0;
  private ended = false;
  private awake = false;
  private last = 0;

  constructor(
    private readonly relay: string,
    private readonly room: string,
    /** The host makes the room; guests only join it. */
    private readonly make: RoomKeys | null,
    private readonly on: { frame: (b: Bytes) => void; state: (s: LineState) => void; joined: () => void },
  ) {}

  start(): void {
    void wakeRelay(this.relay).then(() => {
      this.awake = true;
      this.connect();
    });
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.back);
  }

  /** A phone cuts the connection of a page that isn't showing: join again the moment it does. */
  private back = () => {
    if (document.visibilityState !== "visible" || this.ended || !this.awake || this.ws) return;
    if (this.timer) clearTimeout(this.timer);
    this.tries = 0;
    this.connect();
  };

  private set(s: LineState) {
    if (this.state === s) return;
    this.state = s;
    this.on.state(s);
  }

  private connect() {
    if (this.ended || this.ws) return;
    this.set("connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.relay);
    } catch {
      return this.again();
    }
    this.ws = ws;
    const enter = () => ws.send(JSON.stringify(this.make ? { t: "create", room: this.room, verify: this.make.verify, ownerHash: this.make.ownerHash, meta: "" } : { t: "join", room: this.room }));
    ws.onopen = enter;
    ws.onmessage = (e) => {
      let m: { t?: string; data?: string; code?: string };
      try {
        m = JSON.parse(String(e.data)) as typeof m;
      } catch {
        return;
      }
      if (m.t === "aware" && typeof m.data === "string") {
        try {
          this.on.frame(fromB64(m.data));
        } catch {
          /* not one of ours */
        }
      } else if (m.t === "joined") {
        this.tries = 0;
        this.set("open");
        this.on.joined();
      } else if (m.t === "error" && m.code === "gone") {
        // The other device hasn't opened the room yet, or the relay started afresh. Ask again shortly.
        setTimeout(() => ws.readyState === 1 && enter(), 3000);
      } else if (m.t === "closed") {
        this.ended = true;
        this.set("lost");
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.queue = [];
      this.again();
    };
  }

  private again() {
    if (this.ended) return;
    this.set("lost");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), Math.min(15_000, 1000 * 2 ** this.tries++));
  }

  /** What's waiting to go, so files don't pile up in front of short messages. */
  get waiting(): number {
    return this.queue.length;
  }

  /** `first` puts a short message ahead of a file's pieces. */
  send(b: Bytes, first = false): void {
    if (this.ws?.readyState !== 1 || this.state !== "open") return;
    // Straight away when there's room: a page in the background only gets to its timers once a second.
    if (!this.pump && Date.now() - this.last >= PACE) {
      this.last = Date.now();
      this.ws.send(JSON.stringify({ t: "aware", data: toB64(b) }));
      return;
    }
    if (first) this.queue.unshift(toB64(b));
    else this.queue.push(toB64(b));
    this.pump ??= setInterval(() => {
      const next = this.queue.shift();
      this.last = Date.now();
      if (next !== undefined && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: "aware", data: next }));
      if (!this.queue.length && this.pump) {
        clearInterval(this.pump);
        this.pump = null;
      }
    }, PACE);
  }

  /** `owner` also ends the room, for a link that shouldn't work any more. */
  end(owner?: string): void {
    this.ended = true;
    if (this.timer) clearTimeout(this.timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.back);
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    // What was said last still goes out.
    setTimeout(() => {
      if (owner && ws.readyState === 1) ws.send(JSON.stringify({ t: "close", owner }));
      setTimeout(() => ws.close(), 100);
    }, 200);
    const last = this.queue.splice(0, 4);
    if (this.pump) clearInterval(this.pump);
    if (ws.readyState === 1) for (const data of last) ws.send(JSON.stringify({ t: "aware", data }));
  }
}
