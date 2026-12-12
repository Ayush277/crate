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
 */
import { createHash, timingSafeEqual, webcrypto } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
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
}
interface Client {
  room: Room | null;
  aware: string | null;
  budget: number;
}

const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;
const B64 = /^[A-Za-z0-9+/=_-]*$/;
const enc = new TextEncoder();

const b64 = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(s, "base64url"));
const sha256 = (s: string) => createHash("sha256").update(s).digest("base64url");
const entryBytes = (e: Entry) => e.data.length + e.sig.length;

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
  const maxRoom = opts.maxRoomBytes ?? 256 * 1024 * 1024;
  const maxRooms = opts.maxRooms ?? 10_000;
  const idleMs = (opts.idleDays ?? 30) * 86_400_000;
  const rooms = new Map<string, Room>();
  const clients = new WeakMap<WebSocket, Client>();
  const saving = new Map<string, ReturnType<typeof setTimeout>>();

  const server = createServer((req, res) => {
    // A plain page so people can check the address works.
    res.writeHead(req.url === "/" || req.url === "/health" ? 200 : 404, { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*" });
    res.end(req.url === "/" || req.url === "/health" ? "Crate relay: ok. It passes encrypted edits between people and can't read them.\n" : "Not found\n");
  });
  const wss = new WebSocketServer({
    server,
    maxPayload: maxMessage,
    verifyClient: ({ origin }: { origin: string }) => !opts.origins?.length || opts.origins.includes(origin),
  });

  const send = (ws: WebSocket, msg: object) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };
  const others = (room: Room, from: WebSocket, msg: object) => {
    const text = JSON.stringify(msg);
    for (const c of room.clients) if (c !== from && c.readyState === c.OPEN) c.send(text);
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
      const raw = JSON.parse(await readFile(file(id), "utf8")) as Omit<Room, "verify" | "clients" | "bytes">;
      if (Date.now() - raw.lastActive > idleMs) {
        await rm(file(id), { force: true });
        return null;
      }
      const room: Room = { ...raw, verify: await importVerify(raw.verifyJwk), clients: new Set(), bytes: raw.log.reduce((n, e) => n + entryBytes(e), 0) };
      rooms.set(id, rooms.get(id) ?? room);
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
        if (rooms.size >= maxRooms) return fail(ws, "full", "This relay has no room for more shared files.");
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
        room = rooms.get(id) ?? { id, verifyJwk: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true }, verify: key, ownerHash, meta, log: [], bytes: 0, epoch: 0, lastActive: Date.now(), clients: new Set() };
        rooms.set(id, room);
        persist(room);
      }
      if (!room) return fail(ws, "gone", "This live file has ended or never existed on this relay.");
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
      if (room.bytes + data.length > maxRoom) return fail(ws, "full", "This live file has grown too large for the relay. Ask its owner to start a new one.");
      room.log.push({ data, sig });
      room.bytes += data.length + sig.length;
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
      const rest = room.log.slice(upto);
      room.log = [{ data, sig }, ...rest];
      room.bytes = room.log.reduce((n, e) => n + entryBytes(e), 0);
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
      rooms.delete(room.id);
      clearTimeout(saving.get(room.id));
      if (opts.dataDir) await rm(file(room.id), { force: true });
      for (const c2 of room.clients) {
        send(c2, { t: "closed" });
        c2.close(1000, "closed");
      }
    }
  }

  wss.on("connection", (ws) => {
    const c: Client = { room: null, aware: null, budget: 200 };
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
        rooms.delete(id);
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
