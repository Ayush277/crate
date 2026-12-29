/**
 * Connects a Yjs document to a Crate relay (decision 0069). Every change is encrypted and, from
 * an edit link, signed before it leaves the browser. A copy of the document is kept in this
 * browser too, so a live file opens and can be edited offline and merges when the relay is back.
 */
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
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
  /** For rooms that belong to everyone in them: put back, with all that's in them, on a relay that has forgotten them. */
  keep?: CreateRoom;
  /** Keep a copy in this browser (IndexedDB). Off in tests. */
  persist?: boolean;
  /** For tests in Node. */
  WebSocket?: typeof WebSocket;
}

/** Tidy the relay's history once this many separate changes have piled up. */
const COMPACT_AFTER = 200;
const DB = "crate-live";

async function store() {
  const { openDB } = await import("idb");
  return openDB(DB, 1, { upgrade: (db) => db.createObjectStore("docs") });
}
export async function forgetLocalCopy(room: string): Promise<void> {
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

  private ws: WebSocket | null = null;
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
    if (opts.create || opts.keep) this.unsent = true;
  }

  get canEdit(): boolean {
    return Boolean(this.invite.sign);
  }

  /** Loads this browser's copy, then connects. */
  async start(): Promise<void> {
    this.crypto = await RoomCrypto.from(this.invite);
    if (this.opts.persist) {
      const saved = (await (await store()).get("docs", this.invite.room).catch(() => undefined)) as Uint8Array | undefined;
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
    this.set("connecting");
    const WS = this.opts.WebSocket ?? globalThis.WebSocket;
    let ws: WebSocket;
    try {
      ws = new WS(this.invite.relay);
    } catch {
      return this.set("offline", "The relay address isn't valid.");
    }
    this.ws = ws;
    ws.onopen = async () => {
      this.retry = 0;
      const c = this.opts.create ?? this.opts.keep;
      if (c && this.crypto) ws.send(JSON.stringify({ t: "create", room: this.invite.room, verify: c.verify, ownerHash: c.ownerHash, meta: await this.crypto.sealMeta(c.meta) }));
      else ws.send(JSON.stringify({ t: "join", room: this.invite.room }));
    };
    ws.onmessage = (e) => void this.onMessage(typeof e.data === "string" ? e.data : "");
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.destroyed || this.status === "closed" || this.status === "gone" || this.status === "denied") return;
      this.set("offline", this.synced ? null : "Can't reach the relay. Crate will keep trying.");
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
        // The relay started again, or never had something this copy has.
        if (this.opts.keep && !this.unsent) {
          const has = theirs ? Y.decodeStateVector(Y.encodeStateVectorFromUpdate(theirs)) : new Map<number, number>();
          this.unsent = [...Y.decodeStateVector(Y.encodeStateVector(this.doc))].some(([id, n]) => n > (has.get(id) ?? 0));
        }
        this.seen = Number(msg.n) || 0;
        this.epoch = Number(msg.epoch) || 0;
        this.opts.create = undefined;
        this.synced = true;
        this.set("live");
        if (this.canEdit && this.unsent) {
          this.unsent = false;
          await this.sendUpdate(Y.encodeStateAsUpdate(this.doc));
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
        }
        else if (code === "denied" && !this.canEdit) this.set(this.status, "This is a view-only link.");
        else if (code === "slow") setTimeout(() => this.resync(), 1500); // some changes were dropped: send the whole state once things calm down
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
    if (!(this.ws?.readyState === 1 && this.synced)) {
      this.unsent = true; // sent as one full update on reconnecting
      return;
    }
    // Changes made within a moment of each other travel as one message.
    this.pending.push(update);
    this.flushTimer ??= setTimeout(() => {
      this.flushTimer = null;
      const batch = this.pending.splice(0);
      if (batch.length) void this.sendUpdate(batch.length === 1 ? batch[0]! : Y.mergeUpdates(batch));
    }, 40);
  };

  /** Sends everything this copy has; harmless to repeat, since merging is idempotent. */
  private resync() {
    if (this.canEdit && this.ws?.readyState === 1 && this.synced) void this.sendUpdate(Y.encodeStateAsUpdate(this.doc));
  }

  private async sendUpdate(update: Uint8Array) {
    if (!this.crypto) return;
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
    if (!this.crypto || !ids.length || this.ws?.readyState !== 1) return;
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
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
      const batch = this.pending.splice(0);
      if (batch.length) void this.sendUpdate(Y.mergeUpdates(batch));
    }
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
