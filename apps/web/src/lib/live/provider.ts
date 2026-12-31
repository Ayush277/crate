/**
 * Connects a Yjs document to a Crate relay (decision 0069). Every change is encrypted and, from
 * an edit link, signed before it leaves the browser. A copy of the document is kept in this
 * browser too, so a live file opens and can be edited offline and merges when the relay is back.
 */
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import { EditSocket, sawEdits, setCameIn } from "./edit-socket";
import { fromB64, RoomCrypto, signedBytes, toB64, type Invite, type Meta } from "./keys";

export type LiveStatus = "connecting" | "live" | "offline" | "closed" | "gone" | "denied";

export interface Person {
  id: number;
  name: string;
  color: string;
  /** Their profile picture, when they're signed in and have one. */
  picture: string | null;
  me: boolean;
}

export interface CreateRoom {
  verify: JsonWebKey;
  ownerHash: string;
  meta: Meta;
}

interface Options {
  /** Set when starting a room: the relay creates it on first contact. */
  create?: CreateRoom;
  /**
   * For whoever may put the room back, with all that's in it, on a relay that has forgotten it: everyone
   * in a team's room, and a live file's owner. As a function, it's worked out when connecting.
   */
  keep?: CreateRoom | (() => Promise<CreateRoom>);
  /** Keep a copy in this browser (IndexedDB). Off in tests. */
  persist?: boolean;
  /** For tests in Node. */
  WebSocket?: typeof WebSocket;
}

/** Tidy the relay's history once this many separate changes have piled up. */
const COMPACT_AFTER = 200;
const DB = "crate-live";
/** How long changes are gathered before they're sent: hardly at all to a relay, a moment to an Edit link. */
const GATHER_MS = { relay: 40, link: 500 };
/** A live file its relay doesn't know comes back when its owner opens it, so it's asked for again, for a while. */
const ASK_AGAIN_MS = 15_000;
const ASK_AGAIN = 60;
const unsentKey = (room: string) => `crate.unsent.${room}`;

async function store() {
  const { openDB } = await import("idb");
  return openDB(DB, 1, { upgrade: (db) => db.createObjectStore("docs") });
}
/** Puts a room's contents in this browser before it's first opened, so it opens at once. */
export async function keepLocalCopy(room: string, state: Uint8Array): Promise<void> {
  await store().then((db) => db.put("docs", state, room)).catch(() => {});
}
/** What this browser has of a room: the file with everyone's changes that have reached it. */
export async function localCopy(room: string): Promise<Uint8Array | undefined> {
  return (await (await store()).get("docs", room).catch(() => undefined)) as Uint8Array | undefined;
}
export async function forgetLocalCopy(room: string): Promise<void> {
  try {
    localStorage.removeItem(unsentKey(room));
  } catch {
    /* storage blocked */
  }
  sawEdits(room, null);
  setCameIn(room, false);
  await (await store()).delete("docs", room).catch(() => {});
}

export class LiveProvider {
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  status: LiveStatus = "connecting";
  /** People connected to the room, including you. */
  peers = 1;
  /** True once the relay's copy has been received at least once. */
  synced = false;
  meta: Meta | null = null;
  error: string | null = null;

  private ws: WebSocket | EditSocket | null = null;
  private keep: CreateRoom | null = null;
  /** Messages are taken one after another, since opening each one takes a moment. */
  private line: Promise<unknown> = Promise.resolve();
  /** Changes made here that the others' copy doesn't have yet. Remembered, so closing the tab loses none. */
  private dirty = false;
  /** Changes sent that haven't been confirmed. */
  private out = 0;
  private asked = 0;
  private crypto: RoomCrypto | null = null;
  private seen = 0;
  private epoch = 0;
  private unsent = false;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: Uint8Array[] = [];
  private destroyed = false;
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(
    private readonly invite: Invite,
    private readonly opts: Options = {},
    doc?: Y.Doc,
  ) {
    this.doc = doc ?? new Y.Doc();
    this.awareness = new Awareness(this.doc);
    this.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwareness);
    this.awareness.on("change", this.emit);
    // A new room's first content (the file being shared) still has to reach the relay.
    if (opts.create || typeof opts.keep === "object") this.unsent = true;
    if (opts.persist && this.canEdit) {
      try {
        this.dirty = localStorage.getItem(unsentKey(invite.room)) !== null;
      } catch {
        /* storage blocked */
      }
    }
    if (this.link && typeof document !== "undefined") document.addEventListener("visibilitychange", this.onHide);
  }

  get room(): string {
    return this.invite.room;
  }
  get canEdit(): boolean {
    return Boolean(this.invite.sign);
  }
  /** Whether this is an Edit link's file, kept by the account service, rather than a live one. */
  get link(): boolean {
    return this.invite.via === "link";
  }
  /** Whether something typed here is still on its way to the others' copy. */
  get saving(): boolean {
    return this.dirty;
  }
  private mark(dirty: boolean) {
    if (this.dirty === dirty) return;
    this.dirty = dirty;
    if (this.opts.persist) {
      try {
        if (dirty) localStorage.setItem(unsentKey(this.invite.room), "1");
        else localStorage.removeItem(unsentKey(this.invite.room));
      } catch {
        /* storage blocked: remembered while it's open */
      }
    }
    if (!this.destroyed) this.emit();
  }

  /** Loads this browser's copy, then connects. */
  async start(): Promise<void> {
    this.crypto = await RoomCrypto.from(this.invite);
    this.keep = typeof this.opts.keep === "function" ? await this.opts.keep().catch(() => null) : (this.opts.keep ?? null);
    if (this.opts.persist) {
      const saved = await localCopy(this.invite.room);
      if (saved) Y.applyUpdate(this.doc, saved, this);
    }
    this.connect();
  }

  /** For React's useSyncExternalStore. */
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  snapshot = (): number => this.version;
  private emit = () => {
    this.version++;
    for (const fn of this.listeners) fn();
  };

  people(): Person[] {
    const out: Person[] = [];
    for (const [id, s] of this.awareness.getStates()) {
      const u = (s as { user?: { name?: unknown; color?: unknown; picture?: unknown } }).user;
      if (u && typeof u.name === "string")
        out.push({
          id,
          name: u.name.slice(0, 60),
          color: typeof u.color === "string" && /^#[0-9a-f]{6}$/i.test(u.color) ? u.color : "#888888",
          // Shown only if it's a profile picture address (checked again where it's drawn).
          picture: typeof u.picture === "string" && u.picture.length <= 500 && u.picture.startsWith("http") ? u.picture : null,
          me: id === this.doc.clientID,
        });
    }
    return out.sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name));
  }

  setUser(name: string, color: string, picture: string | null = null): void {
    this.awareness.setLocalStateField("user", picture ? { name, color, picture } : { name, color });
  }

  private set(status: LiveStatus, error: string | null = null) {
    this.status = status;
    this.error = error;
    this.emit();
  }

  private connect() {
    if (this.destroyed) return;
    if (this.status !== "gone") this.set("connecting");
    const WS = this.opts.WebSocket ?? globalThis.WebSocket;
    let ws: WebSocket | EditSocket;
    try {
      ws = this.link ? new EditSocket(this.invite.room, this.invite.sign ?? null) : new WS(this.invite.relay);
    } catch {
      return this.set("offline", "The relay address isn't valid.");
    }
    this.ws = ws;
    ws.onopen = async () => {
      this.retry = 0;
      const c = this.opts.create ?? this.keep;
      if (c && this.crypto) ws.send(JSON.stringify({ t: "create", room: this.invite.room, verify: c.verify, ownerHash: c.ownerHash, meta: await this.crypto.sealMeta(c.meta) }));
      else ws.send(JSON.stringify({ t: "join", room: this.invite.room }));
    };
    ws.onmessage = (e: { data: unknown }) => {
      const text = typeof e.data === "string" ? e.data : "";
      this.line = this.line.then(() => this.onMessage(text)).catch(() => undefined);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.destroyed || this.status === "closed" || this.status === "denied") return;
      if (this.status === "gone") {
        if (!this.link && this.asked < ASK_AGAIN) this.timer = setTimeout(() => this.connect(), ASK_AGAIN_MS);
        return;
      }
      this.set("offline", this.synced ? null : this.link ? "Can't reach Crate's storage. Crate will keep trying." : "Can't reach the relay. Crate will keep trying.");
      // Back off up to 30 seconds between tries.
      this.timer = setTimeout(() => this.connect(), Math.min(30_000, 1000 * 2 ** this.retry++));
    };
  }

  private send(msg: object) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  private async onMessage(text: string) {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
    const crypto = this.crypto;
    if (!crypto) return;
    switch (msg.t) {
      case "joined": {
        this.meta = await crypto.openMeta(String(msg.meta));
        if (!this.meta) return this.set("denied", "This link's key doesn't match the file. The link may be incomplete.");
        const log = (msg.log as { data: string }[]) ?? [];
        const updates: Uint8Array[] = [];
        for (const e of log) {
          try {
            updates.push(await crypto.decrypt(fromB64(e.data)));
          } catch {
            // A change this key can't open is skipped rather than breaking the file.
          }
        }
        const theirs = updates.length ? Y.mergeUpdates(updates) : null;
        if (theirs) Y.applyUpdate(this.doc, theirs, this);
        const theirState = theirs ? Y.encodeStateVectorFromUpdate(theirs) : undefined;
        this.out = 0;
        // The relay started again, or never had something this copy has: typed offline, or as the tab closed.
        if (this.canEdit && !this.unsent) {
          const has = theirState ? Y.decodeStateVector(theirState) : new Map<number, number>();
          this.unsent = this.dirty || [...Y.decodeStateVector(Y.encodeStateVector(this.doc))].some(([id, n]) => n > (has.get(id) ?? 0));
        }
        this.seen = Number(msg.n) || 0;
        this.epoch = Number(msg.epoch) || 0;
        this.opts.create = undefined;
        this.synced = true;
        this.asked = 0;
        this.set("live");
        if (this.canEdit && this.unsent) {
          this.unsent = false;
          await this.sendUpdate(Y.encodeStateAsUpdate(this.doc, theirState));
        }
        this.sendAwareness([this.doc.clientID]);
        if (this.canEdit && this.seen > COMPACT_AFTER) await this.compact();
        return;
      }
      case "update": {
        try {
          Y.applyUpdate(this.doc, await crypto.decrypt(fromB64(String(msg.data))), this);
        } catch {
          /* unreadable change: skipped */
        }
        this.seen = Number(msg.n) || this.seen;
        return;
      }
      case "ack":
        this.seen = Number(msg.n) || this.seen;
        this.out = Math.max(0, this.out - 1);
        if (!this.out && !this.pending.length && !this.unsent) this.mark(false);
        if (this.canEdit && this.seen > COMPACT_AFTER && this.seen % 50 === 0) await this.compact();
        return;
      case "compacted": {
        const upto = Number(msg.upto);
        if (this.seen >= upto) this.seen = this.seen - upto + 1;
        this.epoch = Number(msg.epoch) || this.epoch + 1;
        return;
      }
      case "aware":
        try {
          applyAwarenessUpdate(this.awareness, await crypto.decrypt(fromB64(String(msg.data))), this);
        } catch {
          /* unreadable presence: skipped */
        }
        return;
      case "peers":
        this.peers = Number(msg.n) || 1;
        // Someone left: forget presence that's no longer renewed sooner than the 30-second default.
        this.emit();
        return;
      case "closed":
        this.forgetOthers();
        this.set("closed", "The owner stopped sharing this file. Your copy stays in your library.");
        this.ws?.close();
        return;
      case "error": {
        const code = String(msg.code);
        if (code === "gone") {
          this.forgetOthers();
          this.set("gone", String(msg.message));
          if (!this.link && ++this.asked < ASK_AGAIN) this.timer = setTimeout(() => this.send({ t: "join", room: this.invite.room }), ASK_AGAIN_MS);
        }
        else if (code === "denied" && !this.canEdit) this.set(this.status, "This is a view-only link.");
        else if (code === "slow") setTimeout(() => ((this.out = 0), this.resync()), 1500); // some changes were dropped: send the whole state once things calm down
        else if (code !== "stale") this.set(this.status, String(msg.message));
        return;
      }
    }
  }

  /** Once a room has ended, nobody else is here any more. */
  private forgetOthers() {
    removeAwarenessStates(this.awareness, [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID), this);
  }

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    this.scheduleSave();
    if (origin === this || !this.canEdit) return;
    this.mark(true);
    if (!(this.ws?.readyState === 1 && this.synced)) {
      this.unsent = true; // sent as one full update on reconnecting
      return;
    }
    // Changes made within a moment of each other travel as one message.
    this.pending.push(update);
    this.flushTimer ??= setTimeout(this.flush, this.link ? GATHER_MS.link : GATHER_MS.relay);
  };
  private flush = () => {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const batch = this.pending.splice(0);
    if (batch.length) void this.sendUpdate(batch.length === 1 ? batch[0]! : Y.mergeUpdates(batch));
  };
  /** The tab is being left or closed: what was typed goes now. */
  private onHide = () => {
    if (document.visibilityState === "hidden") this.flush();
  };

  /** Sends everything this copy has; harmless to repeat, since merging is idempotent. */
  private resync() {
    if (this.canEdit && this.ws?.readyState === 1 && this.synced) void this.sendUpdate(Y.encodeStateAsUpdate(this.doc));
  }

  private async sendUpdate(update: Uint8Array) {
    if (!this.crypto) return;
    this.out++;
    const data = await this.crypto.encrypt(new Uint8Array(update));
    this.send({ t: "update", data: toB64(data), sig: await this.crypto.sign(signedBytes("update", data)) });
  }

  private async compact() {
    if (!this.crypto) return;
    const upto = this.seen;
    const epoch = this.epoch;
    const data = await this.crypto.encrypt(new Uint8Array(Y.encodeStateAsUpdate(this.doc)));
    this.send({ t: "compact", data: toB64(data), sig: await this.crypto.sign(signedBytes("compact", data, epoch, upto)), upto, epoch });
  }

  private onAwareness = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin === this) return;
    void this.sendAwareness([...added, ...updated, ...removed]);
  };

  private async sendAwareness(ids: number[]) {
    if (!this.crypto || !ids.length || this.link || this.ws?.readyState !== 1) return;
    const data = await this.crypto.encrypt(new Uint8Array(encodeAwarenessUpdate(this.awareness, ids)));
    this.send({ t: "aware", data: toB64(data) });
  }

  private scheduleSave() {
    if (!this.opts.persist || this.saveTimer) return;
    this.saveTimer = setTimeout(async () => {
      this.saveTimer = null;
      await (await store()).put("docs", Y.encodeStateAsUpdate(this.doc), this.invite.room).catch(() => {});
    }, 800);
  }

  /** Ends the room for everyone. Only works with the owner's token. */
  closeRoom(ownerToken: string): void {
    this.send({ t: "close", owner: ownerToken });
  }

  destroy(): void {
    this.destroyed = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      if (this.opts.persist) void store().then((db) => db.put("docs", Y.encodeStateAsUpdate(this.doc), this.invite.room)).catch(() => {});
    }
    if (this.flushTimer) this.flush();
    if (this.link && typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onHide);
    // Tell the others you've left, then close once that has gone out.
    const ws = this.ws;
    removeAwarenessStates(this.awareness, [this.doc.clientID], "destroy");
    setTimeout(() => {
      ws?.close();
      if (this.ws === ws) this.ws = null;
    }, 250);
    this.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwareness);
    this.awareness.off("change", this.emit);
    this.listeners.clear();
  }
}
