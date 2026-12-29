/**
 * Crate's live collaboration relay (decision 0069).
 *
 * People editing the same file together send their changes here and the relay passes them on.
 * Everything a client sends is encrypted with a key that lives only in the invite link's
 * fragment, which browsers never send to a server, so the relay stores and forwards bytes it
 * can't read. What it does check:
 *  - edits must be signed with the room's edit key, so a view-only link can't change anything;
 *  - only the person who started the room (holding its owner token) can close it for everyone.
 * Rooms are kept in memory, and on disk when a data folder is given. Idle rooms expire.
 * One person can't use it all up: what one address holds is limited, and so is everything together.
 * Addresses are only counted while in use, never written down.
 */
import { createHash, timingSafeEqual, webcrypto } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { join } from "node:path";
import { WebSocketServer, type RawData, type WebSocket } from "ws";

const subtle = webcrypto.subtle;
type Key = webcrypto.CryptoKey;

export interface RelayOptions {
  port?: number;
  host?: string;
  /** Keep rooms in this folder so they survive a restart. */
  dataDir?: string;
  /** Web origins allowed to connect, e.g. https://crate.example. Empty allows any. */
  origins?: string[];
  maxMessageBytes?: number;
  maxRoomBytes?: number;
  maxRooms?: number;
  /** What all rooms may hold together. When it's reached, rooms nobody is in go first, the oldest before the others. */
  maxTotalBytes?: number;
  /** What one address may hold: in the rooms it started, how many of those, and connections at once. */
  maxPersonBytes?: number;
  maxPersonRooms?: number;
  maxPersonConnections?: number;
  /**
   * The request header a proxy in front puts the visitor's address in, e.g. "cf-connecting-ip". Only
   * name one that visitors can't set themselves. Without it, the connection's own address counts.
   */
  addressHeader?: string;
  /** Rooms nobody has opened for this long are removed. */
  idleDays?: number;
}

interface Entry {
  data: string;
  sig: string;
}
interface Room {
  id: string;
  verifyJwk: webcrypto.JsonWebKey;
  verify: Key;
  ownerHash: string;
  meta: string;
  log: Entry[];
  bytes: number;
  epoch: number;
  lastActive: number;
  clients: Set<WebSocket>;
  /** The address that started it, while the relay runs. */
  by: string | null;
}
interface Client {
  room: Room | null;
  aware: string | null;
  budget: number;
  by: string | null;
}

const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;
const B64 = /^[A-Za-z0-9+/=_-]*$/;
const enc = new TextEncoder();

const b64 = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(s, "base64url"));
const sha256 = (s: string) => createHash("sha256").update(s).digest("base64url");
const entryBytes = (e: Entry) => e.data.length + e.sig.length;
const MB = 1024 * 1024;

/** An address as one person's: IPv6 by its network, since each device there has countless addresses. */
export function person(address: string | undefined): string | null {
  const v4 = address?.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i)?.[1];
  if (v4) return v4.startsWith("127.") ? null : v4;
  if (!address?.includes(":") || address === "::1") return null;
  const [left = "", right] = address.toLowerCase().split("%")[0]!.split("::");
  const a = left ? left.split(":") : [];
  const b = right ? right.split(":") : [];
  const all = right === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return all.slice(0, 4).join(":");
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** What an edit's signature covers: compactions also name the room's epoch and how much they replace, so an old one can't be replayed. */
export function signedBytes(kind: "update" | "compact", data: Uint8Array, epoch = 0, upto = 0): Uint8Array<ArrayBuffer> {
  return kind === "update" ? concat(enc.encode("update:"), data) : concat(enc.encode(`compact:${epoch}:${upto}:`), data);
}

export function startRelay(opts: RelayOptions = {}): Promise<{ server: Server; port: number; close: () => Promise<void> }> {
  const maxMessage = opts.maxMessageBytes ?? 32 * 1024 * 1024;
  // The free host has 512 MB of memory. The largest thing passed on is a 50 MB file, 67 MB once written as text.
  const maxRoom = opts.maxRoomBytes ?? 96 * MB;
  const maxRooms = opts.maxRooms ?? 10_000;
  const maxTotal = opts.maxTotalBytes ?? 160 * MB;
  const maxPerson = { bytes: opts.maxPersonBytes ?? 112 * MB, rooms: opts.maxPersonRooms ?? 1000, connections: opts.maxPersonConnections ?? 500 };
  const idleMs = (opts.idleDays ?? 30) * 86_400_000;
  const rooms = new Map<string, Room>();
  const clients = new WeakMap<WebSocket, Client>();
  const saving = new Map<string, ReturnType<typeof setTimeout>>();

  let total = 0;
  const held = new Map<string, { bytes: number; rooms: number; connections: number }>();
  const heldBy = (by: string | null) => (by && held.get(by)) || { bytes: 0, rooms: 0, connections: 0 };
  function count(by: string | null, what: "bytes" | "rooms" | "connections", change: number) {
    if (!by) return;
    const h = heldBy(by);
    h[what] += change;
    if (h.bytes || h.rooms || h.connections) held.set(by, h);
    else held.delete(by);
  }
  const visitor = (req: IncomingMessage) => {
    const from = opts.addressHeader ? req.headers[opts.addressHeader] : req.socket.remoteAddress;
    return person(typeof from === "string" ? from : undefined);
  };
  function resize(room: Room, bytes: number) {
    total += bytes - room.bytes;
    count(room.by, "bytes", bytes - room.bytes);
    room.bytes = bytes;
  }
  function keep(room: Room) {
    rooms.set(room.id, room);
    total += room.bytes;
    count(room.by, "rooms", 1);
    count(room.by, "bytes", room.bytes);
  }
  function forget(room: Room) {
    if (rooms.get(room.id) !== room) return;
    rooms.delete(room.id);
    total -= room.bytes;
    count(room.by, "rooms", -1);
    count(room.by, "bytes", -room.bytes);
  }
  /** Makes space by letting go of rooms nobody is in. Whoever comes back to one puts it there again. */
  function space(bytes: number, more = 0): boolean {
    let over = total + bytes - maxTotal;
    let many = rooms.size + more - maxRooms;
    if (over <= 0 && many <= 0) return true;
    const go: Room[] = [];
    for (const r of [...rooms.values()].filter((x) => !x.clients.size && !saving.has(x.id)).sort((a, b) => a.lastActive - b.lastActive)) {
      go.push(r);
      over -= r.bytes;
      many--;
      if (over <= 0 && many <= 0) {
        go.forEach(forget);
        return true;
      }
    }
    return false;
  }
  /** Why a room can't grow by this much, or null when it can. */
  function tooMuch(room: Room, bytes: number): string | null {
    if (bytes <= 0) return null;
    if (room.bytes + bytes > maxRoom) return "This live file has grown too large for the relay. Ask its owner to start a new one.";
    if (room.by && heldBy(room.by).bytes + bytes > maxPerson.bytes) return "The person who shared this has as much on the relay as it holds for one person. Stop sharing another file first.";
    return space(bytes) ? null : "The relay is full right now. Your copy is safe; try again in a little while.";
  }

  const server = createServer((req, res) => {
    // A plain page so people can check the address works.
    res.writeHead(req.url === "/" || req.url === "/health" ? 200 : 404, {
      "content-type": "text/plain; charset=utf-8",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      // Whether it can tell people apart here, or only the limits for everyone together apply.
      "x-crate-limits": visitor(req) ? "each" : "all",
    });
    res.end(req.url === "/" || req.url === "/health" ? "Crate relay: ok. It passes encrypted edits between people and can't read them.\n" : "Not found\n");
  });
  const wss = new WebSocketServer({
    server,
    maxPayload: maxMessage,
    verifyClient: ({ origin, req }: { origin: string; req: IncomingMessage }, done: (ok: boolean, code?: number, why?: string) => void) => {
      if (opts.origins?.length && !opts.origins.includes(origin)) return done(false, 401, "Unauthorized");
      if (heldBy(visitor(req)).connections >= maxPerson.connections) return done(false, 429, "Too Many Requests");
      done(true);
    },
  });

  const send = (ws: WebSocket, msg: object) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };
  const others = (room: Room, from: WebSocket, msg: object) => {
    const text = JSON.stringify(msg);
    for (const c of room.clients) {
      if (c === from || c.readyState !== c.OPEN) continue;
      // Someone who has stopped taking anything in would pile it up here. They can connect again.
      if (c.bufferedAmount > maxRoom) c.terminate();
      else c.send(text);
    }
  };
  const peers = (room: Room) => {
    for (const c of room.clients) send(c, { t: "peers", n: room.clients.size });
  };

  const file = (id: string) => join(opts.dataDir!, `${id}.json`);
  function persist(room: Room) {
    if (!opts.dataDir) return;
    clearTimeout(saving.get(room.id));
    saving.set(
      room.id,
      setTimeout(() => {
        saving.delete(room.id);
        if (!rooms.has(room.id)) return;
        const { id, verifyJwk, ownerHash, meta, log, epoch, lastActive } = room;
        void writeFile(file(id), JSON.stringify({ id, verifyJwk, ownerHash, meta, log, epoch, lastActive })).catch(() => {});
      }, 1000),
    );
  }

  async function load(id: string): Promise<Room | null> {
    const have = rooms.get(id);
    if (have) return have;
    if (!opts.dataDir) return null;
    try {
      const raw = JSON.parse(await readFile(file(id), "utf8")) as Omit<Room, "verify" | "clients" | "bytes" | "by">;
      if (Date.now() - raw.lastActive > idleMs) {
        await rm(file(id), { force: true });
        return null;
      }
      const room: Room = { ...raw, verify: await importVerify(raw.verifyJwk), clients: new Set(), bytes: raw.log.reduce((n, e) => n + entryBytes(e), 0), by: null };
      if (!rooms.has(id)) {
        space(room.bytes, 1);
        keep(room);
      }
      return rooms.get(id)!;
    } catch {
      return null;
    }
  }

  const importVerify = (jwk: webcrypto.JsonWebKey) => subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const verify = (room: Room, sig: string, bytes: Uint8Array<ArrayBuffer>) => subtle.verify({ name: "ECDSA", hash: "SHA-256" }, room.verify, b64(sig), bytes).catch(() => false);

  const fail = (ws: WebSocket, code: string, message: string) => send(ws, { t: "error", code, message });

  async function handle(ws: WebSocket, c: Client, msg: Record<string, unknown>) {
    const t = msg.t;
    const str = (k: string, max = maxMessage) => (typeof msg[k] === "string" && (msg[k] as string).length <= max && B64.test(msg[k] as string) ? (msg[k] as string) : null);

    if (t === "create" || t === "join") {
      const id = typeof msg.room === "string" && ROOM_ID.test(msg.room) ? msg.room : null;
      if (!id) return fail(ws, "bad", "That isn't a valid room.");
      if (c.room) return fail(ws, "bad", "Already in a room.");
      let room = await load(id);
      if (t === "create" && !room) {
        if (heldBy(c.by).rooms >= maxPerson.rooms || !space(0, 1)) return fail(ws, "full", "This relay has no room for more shared files.");
        const ownerHash = str("ownerHash", 64);
        const meta = str("meta", 4096);
        const jwk = msg.verify as webcrypto.JsonWebKey | undefined;
        if (!ownerHash || meta === null || !jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || jwk.d) return fail(ws, "bad", "The room's keys are missing.");
        let key: Key;
        try {
          key = await importVerify({ kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true });
        } catch {
          return fail(ws, "bad", "The room's keys are damaged.");
        }
        room = rooms.get(id) ?? null;
        if (!room) {
          room = { id, verifyJwk: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true }, verify: key, ownerHash, meta, log: [], bytes: 0, epoch: 0, lastActive: Date.now(), clients: new Set(), by: c.by };
          keep(room);
        }
        persist(room);
      }
      if (!room) return fail(ws, "gone", "This live file has ended or never existed on this relay.");
      // What's still on its way out takes memory too, so large rooms are handed out one after another.
      let waiting = 0;
      for (const o of wss.clients) waiting += o.bufferedAmount;
      if (waiting && waiting + room.bytes > maxRoom) return ws.close(1013, "busy");
      c.room = room;
      room.clients.add(ws);
      room.lastActive = Date.now();
      send(ws, { t: "joined", meta: room.meta, verify: room.verifyJwk, epoch: room.epoch, log: room.log, n: room.log.length });
      for (const other of room.clients) {
        const a = clients.get(other)?.aware;
        if (other !== ws && a) send(ws, { t: "aware", data: a });
      }
      peers(room);
      return;
    }

    const room = c.room;
    if (!room || !rooms.has(room.id)) return fail(ws, "bad", "Join a room first.");
    room.lastActive = Date.now();

    if (t === "update") {
      const data = str("data");
      const sig = str("sig", 200);
      if (!data || !sig) return fail(ws, "bad", "Damaged edit.");
      if (!(await verify(room, sig, signedBytes("update", b64(data))))) return fail(ws, "denied", "This link can only view the file, so the change wasn't sent.");
      if (rooms.get(room.id) !== room) return; // ended while the edit was being checked
      const why = tooMuch(room, data.length + sig.length);
      if (why) return fail(ws, "full", why);
      room.log.push({ data, sig });
      resize(room, room.bytes + data.length + sig.length);
      const n = room.log.length;
      others(room, ws, { t: "update", data, n });
      send(ws, { t: "ack", n });
      persist(room);
    } else if (t === "compact") {
      // An editor replaces the first `upto` changes with one encrypted snapshot of them.
      const data = str("data");
      const sig = str("sig", 200);
      const upto = typeof msg.upto === "number" && Number.isInteger(msg.upto) ? msg.upto : -1;
      if (!data || !sig || upto < 1 || upto > room.log.length) return fail(ws, "bad", "Damaged snapshot.");
      // Another editor tidied first; this snapshot is still fine to skip, nothing is lost.
      if (msg.epoch !== room.epoch) return fail(ws, "stale", "The history was already tidied.");
      if (!(await verify(room, sig, signedBytes("compact", b64(data), room.epoch, upto)))) return fail(ws, "denied", "Only editors can tidy the history.");
      if (rooms.get(room.id) !== room || msg.epoch !== room.epoch || upto > room.log.length) return fail(ws, "stale", "The history was already tidied.");
      const log = [{ data, sig }, ...room.log.slice(upto)];
      const bytes = log.reduce((n, e) => n + entryBytes(e), 0);
      if (tooMuch(room, bytes - room.bytes)) return fail(ws, "stale", "There's no space for the tidied history; the old one stays.");
      room.log = log;
      resize(room, bytes);
      room.epoch++;
      for (const c2 of room.clients) send(c2, { t: "compacted", upto, epoch: room.epoch });
      persist(room);
    } else if (t === "aware") {
      const data = str("data", 16 * 1024);
      if (!data) return;
      c.aware = data;
      others(room, ws, { t: "aware", data });
    } else if (t === "close") {
      const token = typeof msg.owner === "string" ? msg.owner : "";
      const a = Buffer.from(sha256(token));
      const b = Buffer.from(room.ownerHash);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return fail(ws, "denied", "Only the person who started sharing can stop it.");
      forget(room);
      clearTimeout(saving.get(room.id));
      saving.delete(room.id);
      if (opts.dataDir) await rm(file(room.id), { force: true });
      for (const c2 of room.clients) {
        send(c2, { t: "closed" });
        c2.close(1000, "closed");
      }
    }
  }

  wss.on("connection", (ws, req) => {
    const c: Client = { room: null, aware: null, budget: 200, by: visitor(req) };
    count(c.by, "connections", 1);
    clients.set(ws, c);
    // A simple leaky bucket: about 50 messages a second, bursts of 200.
    const refill = setInterval(() => (c.budget = Math.min(200, c.budget + 50)), 1000);
    let chain = Promise.resolve();
    ws.on("message", (raw: RawData) => {
      if (--c.budget < 0) return fail(ws, "slow", "Too many changes at once; some weren't sent.");
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return fail(ws, "bad", "Damaged message.");
      }
      if (typeof msg !== "object" || msg === null) return;
      // One at a time per connection, so changes keep their order.
      chain = chain.then(() => handle(ws, c, msg)).catch(() => fail(ws, "bad", "The relay couldn't handle that."));
    });
    ws.on("close", () => {
      clearInterval(refill);
      count(c.by, "connections", -1);
      const room = c.room;
      if (!room) return;
      room.clients.delete(ws);
      if (c.aware) others(room, ws, { t: "left" });
      peers(room); // An empty room stays until it has been idle for idleDays.
    });
  });

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, room] of rooms) {
      if (!room.clients.size && now - room.lastActive > idleMs) {
        forget(room);
        if (opts.dataDir) void rm(file(id), { force: true });
      }
    }
  }, 3_600_000);
  sweep.unref();

  return (async () => {
    if (opts.dataDir) await mkdir(opts.dataDir, { recursive: true });
    await new Promise<void>((resolve) => server.listen(opts.port ?? 0, opts.host ?? "0.0.0.0", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return {
      server,
      port,
      close: async () => {
        clearInterval(sweep);
        for (const ws of wss.clients) ws.terminate();
        await new Promise<void>((r) => wss.close(() => r()));
        await new Promise<void>((r) => server.close(() => r()));
      },
    };
  })();
}
