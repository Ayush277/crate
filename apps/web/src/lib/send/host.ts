/** The receiving side: Crate, open on this device, waiting for whoever opens its link. */
import { newRoom, toB64 } from "@/lib/live/keys";
import { guestId, ID, joined, makeKeys, PUB, Seal, type Bytes, type Keys, type SendLink, type SendMode } from "./code";
import { Line, type LineState, type RoomKeys } from "./line";
import { Peer, type Arriving, type Way, type Ask } from "./peer";

const QUIET = 30_000;
const FORGET = 5 * 60_000;
const MOST = 40;

export interface RoomInfo {
  mode: SendMode;
  relay: string;
  room: string;
  keys: Keys;
  make: RoomKeys;
  ownerToken: string;
}

export async function makeRoom(mode: SendMode, relay: string): Promise<RoomInfo> {
  const [{ invite, verify, ownerHash, ownerToken }, keys] = await Promise.all([newRoom(relay), makeKeys(mode === "collect")]);
  return { mode, relay, room: invite.room, keys, make: { verify, ownerHash }, ownerToken };
}

interface Guest {
  name: string;
  peer: Peer;
}
export interface GuestView {
  id: string;
  name: string;
  here: boolean;
  way: Way;
  arriving: Arriving[];
}

/** Frames on the relay start with who they're for: 0 a guest's first words, 1 to a guest, 2 to the host, 3 the host is here. */
export class Host {
  line: LineState = "waking";
  private readonly guests = new Map<string, Guest>();
  private readonly wire: Line;
  private readonly listeners = new Set<() => void>();
  private version = 0;
  private readonly tick: ReturnType<typeof setInterval>;
  private inbox: Promise<unknown> = Promise.resolve();

  constructor(
    readonly info: RoomInfo,
    private readonly on: {
      title: () => string;
      /** A list of what to send, for links that have one. */
      asks?: () => Ask[] | undefined;
      may: (name: string, size: number) => string | null;
      file: (f: File, from: string) => Promise<void>;
    },
  ) {
    this.wire = new Line(info.relay, info.room, info.make, {
      frame: (b) => {
        this.inbox = this.inbox.then(() => this.frame(b)).catch(() => undefined);
      },
      state: (s) => {
        this.line = s;
        this.changed();
      },
      joined: () => this.wire.send(new Uint8Array([3]), true),
    });
    this.wire.start();
    this.tick = setInterval(() => {
      for (const [id, g] of this.guests) if (Date.now() - g.peer.heard > FORGET) this.drop(id, g);
      this.changed();
    }, 5000);
  }

  get link(): SendLink {
    return { mode: this.info.mode, relay: this.info.relay, room: this.info.room, host: this.info.keys.pub };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.version;
  private changed = () => {
    this.version++;
    this.listeners.forEach((l) => l());
  };

  private here = (g: Guest) => g.peer.way === "direct" || Date.now() - g.peer.heard < QUIET;
  view(): GuestView[] {
    return [...this.guests].map(([id, g]) => ({ id, name: g.name, here: this.here(g), way: g.peer.way, arriving: [...g.peer.arriving.values()] }));
  }
  /** The one device on the other end of "Phone to computer". */
  get only(): Peer | null {
    return [...this.guests.values()].find(this.here)?.peer ?? null;
  }

  private drop(id: string, g: Guest) {
    g.peer.end();
    this.guests.delete(id);
  }

  private async frame(b: Bytes) {
    if (b[0] === 2 && b.length > 1 + ID) return this.guests.get(toB64(b.slice(1, 1 + ID)))?.peer.take(b.slice(1 + ID));
    if (b[0] !== 0 || b.length <= 1 + PUB) return;
    const pub = b.slice(1, 1 + PUB);
    const raw = await guestId(pub);
    const id = toB64(raw);
    const known = this.guests.get(id);
    if (known) return known.peer.take(b.slice(1 + PUB));
    const seal = await Seal.between(this.info.keys.priv, pub, this.info.room, "host");
    // It has to have been sealed for this link before anything is kept about it.
    if (!(await seal.open(b.slice(1 + PUB)))) return;
    const post = (box: Bytes, first: boolean) => this.wire.send(joined(new Uint8Array([1]), raw, box), first);
    const full = this.info.mode === "pair" ? this.only !== null : this.guests.size >= MOST;
    const guest: Guest = {
      name: "",
      peer: new Peer(
        seal,
        post,
        {
          change: this.changed,
          said: (m) => {
            if (m.t === "hello") {
              guest.name = String(m.name).replace(/\s+/g, " ").trim().slice(0, 40);
              void this.greet(guest);
              guest.peer.pause(false);
            } else if (m.t === "bye") this.guests.delete(id);
            this.changed();
          },
          may: this.on.may,
          file: (f) => this.on.file(f, guest.name),
        },
        false,
      ),
    };
    if (full) return guest.peer.end(); // Says goodbye without a welcome: someone else is using it.
    if (this.info.mode === "pair") for (const [old, g] of this.guests) this.drop(old, g);
    this.guests.set(id, guest);
    guest.peer.take(b.slice(1 + PUB));
    this.changed();
  }

  private greet(g: Guest) {
    const asks = this.on.asks?.();
    return g.peer.say({ t: "welcome", title: this.on.title(), from: "", ...(asks?.length ? { asks } : {}) });
  }
  /** Says again what's asked for, after it has changed. */
  tell(): void {
    for (const g of this.guests.values()) if (this.here(g)) void this.greet(g);
  }

  /** `forGood` makes the link stop working everywhere. */
  end(forGood: boolean): void {
    clearInterval(this.tick);
    for (const [id, g] of this.guests) this.drop(id, g);
    setTimeout(() => this.wire.end(forGood ? this.info.ownerToken : undefined), 120);
    this.listeners.clear();
  }
}
