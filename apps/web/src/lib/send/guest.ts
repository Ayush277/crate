/** The sending side: a page anyone can open from a link or a QR code, without Crate or an account. */
import { guestId, joined, makeKeys, Seal, type Bytes, type SendLink } from "./code";
import { Line, type LineState } from "./line";
import { Peer, type Ask } from "./peer";

export type GuestState = "finding" | "together" | "away" | "busy";
const AWAY = 26_000;

export class Sender {
  state: GuestState = "finding";
  line: LineState = "waking";
  title = "";
  /** What they are asking for, when they made a list. */
  asks: Ask[] = [];
  peer: Peer | null = null;
  /** Files that came the other way, for this page to offer. */
  readonly received: File[] = [];
  private wire: Line | null = null;
  private hello: (() => Promise<void>) | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<() => void>();
  private version = 0;
  private name = "";
  private typing: ReturnType<typeof setTimeout> | null = null;
  private ended = false;

  constructor(private readonly link: SendLink) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.version;
  private changed = () => {
    this.version++;
    this.listeners.forEach((l) => l());
  };

  async start(): Promise<void> {
    const keys = await makeKeys();
    const [id, seal] = await Promise.all([guestId(keys.pub), Seal.between(keys.priv, this.link.host, this.link.room, "guest")]);
    if (this.ended) return;
    const enc = new TextEncoder();
    this.hello = async () => {
      const box = await seal.close(enc.encode(JSON.stringify({ t: "hello", name: this.name })) as Bytes);
      this.wire?.send(joined(new Uint8Array([0]), keys.pub, box), true);
    };
    const peer = new Peer(
      seal,
      (box, first) => this.wire?.send(joined(new Uint8Array([2]), id, box), first),
      {
        change: this.changed,
        said: (m) => {
          if (m.t === "welcome") {
            this.title = String(m.title).slice(0, 80);
            this.asks = Array.isArray(m.asks) ? m.asks.slice(0, 40).map((a) => ({ text: String(a.text).slice(0, 80), note: String(a.note ?? "").slice(0, 120), got: a.got === true })) : [];
            const before = this.state;
            this.state = "together";
            if (before !== "together" || peer.way === "relay") void peer.reach();
            peer.pause(false);
          } else if (m.t === "bye") {
            this.state = this.state === "finding" || this.state === "busy" ? "busy" : "away";
            peer.pause(true);
          }
          this.changed();
        },
        may: () => (this.link.mode === "pair" ? null : "This link only collects files."),
        file: async (f) => {
          this.received.unshift(f);
          this.changed();
        },
      },
      true,
    );
    peer.pause(true); // Until the other side has answered.
    this.peer = peer;
    this.wire = new Line(this.link.relay, this.link.room, null, {
      frame: (b) => {
        if (b[0] === 3) return void this.hello?.();
        if (b[0] !== 1 || !id.every((x, i) => b[1 + i] === x)) return;
        peer.take(b.slice(1 + id.length));
      },
      state: (s) => {
        this.line = s;
        this.changed();
      },
      joined: () => void this.hello?.(),
    });
    this.wire.start();
    this.tick = setInterval(() => {
      if (this.state === "together") {
        if (peer.way === "relay" && Date.now() - peer.heard > AWAY) {
          this.state = "away";
          peer.pause(true);
          this.changed();
        } else void peer.say({ t: "ping" });
      } else void this.hello?.();
    }, 6000);
    this.changed();
  }

  /** Who the files are from, shown to the person collecting them. */
  call(name: string): void {
    this.name = name.slice(0, 40);
    if (this.typing) clearTimeout(this.typing);
    this.typing = setTimeout(() => this.state === "together" && void this.hello?.(), 400);
  }

  end(): void {
    this.ended = true;
    if (this.tick) clearInterval(this.tick);
    this.peer?.end();
    const wire = this.wire;
    setTimeout(() => wire?.end(), 100);
    this.listeners.clear();
  }
}
