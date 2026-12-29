/**
 * One device talking to another: messages, and files in both directions. Files go straight across when
 * the two can reach each other (usually on the same Wi-Fi), otherwise through the relay. No outside
 * service is asked for help in finding a direct way, so nobody else learns the devices' addresses.
 *
 * A file goes in numbered pieces. The receiver says how far it has got; if that stops moving, the sender
 * goes back to there and carries on, so a lost piece or a changed connection doesn't spoil the file.
 */
import { joined, type Bytes, type Seal } from "./code";
import { LINE_MAX } from "./line";

/** Through the relay, which is a small shared one. */
export const RELAY_MAX = 50 * 1024 * 1024;
export const DIRECT_MAX = 1024 * 1024 * 1024;

const RELAY_PIECE = LINE_MAX - 64;
const DIRECT_PIECE = 48 * 1024;
const RELAY_AHEAD = 48;
const DIRECT_AHEAD = 128;
const STALLED = 6000;
const GIVE_UP = 90_000;
/** How long the first file waits for a direct way before it goes through the relay. */
const PATIENCE = 2500;

export type Way = "direct" | "relay";
export interface Sending {
  id: number;
  name: string;
  size: number;
  sent: number;
  state: "waiting" | "going" | "done" | "failed";
  why?: string;
}
export interface Arriving {
  id: number;
  name: string;
  size: number;
  got: number;
}

/** One thing a collecting link asks for. */
export interface Ask {
  text: string;
  note: string;
  got: boolean;
}

type Msg =
  | { t: "sdp"; kind: "offer" | "answer"; sdp: string }
  | { t: "file"; id: number; name: string; size: number; type: string; piece: number }
  | { t: "got"; id: number; n: number }
  | { t: "kept"; id: number }
  | { t: "no"; id: number; why: string }
  | { t: "ping" }
  | { t: "pong" }
  | { t: "bye" }
  | { t: "hello"; name: string }
  | { t: "welcome"; title: string; from: string; asks?: Ask[] };
export type Said = Extract<Msg, { t: "hello" | "welcome" | "bye" }>;

interface In extends Arriving {
  type: string;
  piece: number;
  next: number;
  parts: Bytes[];
  kept: Blob[];
  loose: number;
  ending: boolean;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const SPILL = 4 * 1024 * 1024;

export class Peer {
  readonly sending: Sending[] = [];
  readonly arriving = new Map<number, In>();
  heard = Date.now();
  private files = new Map<number, File>();
  private closed = new Set<number>();
  private rtc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private busy = false;
  private ended = false;
  private nextId = 1;
  private readonly born = Date.now();
  private acked = new Map<number, number>();
  private wake: (() => void) | null = null;
  private inbox: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly seal: Seal,
    /** Puts sealed bytes on the relay, addressed to the other side. */
    private readonly post: (b: Bytes, first: boolean) => void,
    private readonly on: {
      change: () => void;
      said: (m: Said) => void;
      /** Decides whether a file may come. A reason means no. */
      may: (name: string, size: number) => string | null;
      file: (f: File) => Promise<void>;
    },
    /** The guest looks for a direct way; the host answers. */
    private readonly caller: boolean,
  ) {}

  get way(): Way {
    return this.channel?.readyState === "open" ? "direct" : "relay";
  }

  // ---- Talking ---------------------------------------------------------------------------------

  async say(m: Msg): Promise<void> {
    this.post(await this.seal.close(enc.encode(JSON.stringify(m)) as Bytes), true);
  }

  /** Sealed bytes from the relay or straight from the other device, in the order they came. */
  take(box: Bytes): void {
    this.inbox = this.inbox.then(async () => {
      if (this.ended) return;
      const plain = await this.seal.open(box);
      if (!plain?.length) return;
      this.heard = Date.now();
      if (plain[0] === 1) return this.piece(plain);
      let m: Msg;
      try {
        m = JSON.parse(dec.decode(plain)) as Msg;
      } catch {
        return;
      }
      await this.hear(m);
    }).catch(() => undefined);
  }

  private async hear(m: Msg) {
    switch (m.t) {
      case "ping":
        return this.say({ t: "pong" });
      case "hello":
      case "welcome":
      case "bye":
        return this.on.said(m);
      case "sdp":
        return this.meet(m);
      case "file":
        return this.offered(m);
      case "got":
        // Nothing at all, after there was something: the other side was closed and opened again.
        if (typeof m.n === "number" && (m.n > (this.acked.get(m.id) ?? -1) || m.n === 0)) this.acked.set(m.id, m.n);
        this.wake?.();
        return;
      case "kept":
        return this.settle(m.id, "done");
      case "no":
        return this.settle(m.id, "failed", String(m.why).slice(0, 200));
    }
  }

  // ---- A direct way ----------------------------------------------------------------------------

  /** Only for the caller, once the two have met. Failing is fine: the relay goes on working. */
  async reach(): Promise<void> {
    if (!this.caller || typeof RTCPeerConnection === "undefined" || this.channel?.readyState === "open" || this.ended) return;
    try {
      this.rtc?.close();
      const pc = (this.rtc = this.connection());
      this.adopt(pc.createDataChannel("files"));
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (pc.localDescription && this.rtc === pc) await this.say({ t: "sdp", kind: "offer", sdp: pc.localDescription.sdp });
    } catch {
      this.rtc = null;
    }
  }

  /** When the direct way breaks (one of them left the Wi-Fi), files go on through the relay. */
  private connection(): RTCPeerConnection {
    const pc = new RTCPeerConnection();
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState !== "failed" || this.rtc !== pc) return;
      this.rtc = null;
      this.channel = null;
      pc.close();
      this.on.change();
      this.wake?.();
    });
    return pc;
  }

  private async meet(m: Extract<Msg, { t: "sdp" }>) {
    if (typeof RTCPeerConnection === "undefined" || typeof m.sdp !== "string") return;
    try {
      if (m.kind === "answer") {
        if (this.rtc?.signalingState === "have-local-offer") await this.rtc.setRemoteDescription({ type: "answer", sdp: m.sdp });
        return;
      }
      if (this.caller) return;
      this.rtc?.close();
      const pc = (this.rtc = this.connection());
      pc.ondatachannel = (e) => this.adopt(e.channel);
      await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (pc.localDescription && this.rtc === pc) await this.say({ t: "sdp", kind: "answer", sdp: pc.localDescription.sdp });
    } catch {
      this.rtc = null;
    }
  }

  private adopt(ch: RTCDataChannel) {
    ch.binaryType = "arraybuffer";
    ch.bufferedAmountLowThreshold = 1024 * 1024;
    this.channel = ch;
    ch.onopen = () => {
      this.on.change();
      this.wake?.();
    };
    ch.onclose = () => {
      if (this.channel === ch) this.channel = null;
      this.on.change();
      this.wake?.();
    };
    ch.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) this.take(new Uint8Array(e.data));
    };
  }

  // ---- Sending files ---------------------------------------------------------------------------

  add(files: readonly File[]): void {
    for (const f of files) {
      const id = this.nextId++;
      this.files.set(id, f);
      this.sending.push({ id, name: f.name, size: f.size, sent: 0, state: "waiting" });
    }
    this.on.change();
    void this.work();
  }

  /** Tries the ones that didn't make it again. */
  retry(id: number): void {
    const s = this.sending.find((x) => x.id === id);
    const f = this.files.get(id);
    if (!s || !f || s.state !== "failed") return;
    this.sending.splice(this.sending.indexOf(s), 1);
    this.files.delete(id);
    this.add([f]);
  }

  /** Set while the other side isn't there; files wait rather than fail. */
  pause(on: boolean): void {
    this.stopped = on;
    if (!on) void this.work();
  }

  private async work() {
    if (this.busy) return;
    this.busy = true;
    try {
      const early = PATIENCE - (Date.now() - this.born);
      if (this.caller && this.rtc && this.way === "relay" && early > 0) await this.rest(early);
      for (;;) {
        const next = this.sending.find((s) => s.state === "waiting");
        if (!next || this.stopped || this.ended) return;
        next.state = "going";
        this.on.change();
        await this.push(next).catch(() => this.settle(next.id, "failed", "That file couldn't be read. It may have been moved or deleted."));
      }
    } finally {
      this.busy = false;
    }
  }

  /** Waits, but less if something happens meanwhile. */
  private rest(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        if (this.wake === done) this.wake = null;
        resolve();
      };
      const t = setTimeout(done, ms);
      this.wake = done;
    });
  }

  private async push(s: Sending) {
    const file = this.files.get(s.id)!;
    if (this.way === "relay" && file.size > RELAY_MAX) return this.settle(s.id, "failed", "Over 50 MB, so both devices need to be on the same Wi-Fi.");
    if (file.size > DIRECT_MAX) return this.settle(s.id, "failed", "Files can be up to 1 GB.");
    // The piece size is fixed for the whole file, so it can move between the two ways.
    const piece = this.way === "direct" && file.size > RELAY_MAX ? DIRECT_PIECE : RELAY_PIECE;
    const total = Math.max(1, Math.ceil(file.size / piece));
    const offer = () => this.say({ t: "file", id: s.id, name: file.name, size: file.size, type: file.type, piece });
    await offer();
    let at = 0;
    let seen = -1;
    let moved = Date.now();
    let retried = Date.now();
    while (s.state === "going" && !this.ended) {
      const have = this.acked.get(s.id) ?? -1;
      const now = Date.now();
      if (have !== seen) {
        if (have < seen) at = 0;
        seen = have;
        moved = retried = now;
        s.sent = Math.min(file.size, have * piece);
        this.on.change();
      }
      if (this.stopped) {
        moved = retried = now;
        await this.rest(1000);
        continue;
      }
      if (now - moved > GIVE_UP) return this.settle(s.id, "failed", "The connection was lost.");
      if (now - retried > STALLED) {
        retried = now;
        at = Math.max(0, seen);
        await offer(); // The other side answers with how far it has got.
      }
      // Nothing goes before the other side has said it wants the file.
      const ahead = this.way === "direct" ? DIRECT_AHEAD * (piece === RELAY_PIECE ? 4 : 1) : RELAY_AHEAD;
      if (seen < 0 || at >= total || at - seen >= ahead || (this.channel?.bufferedAmount ?? 0) > 8 * 1024 * 1024) {
        await this.rest(250);
        continue;
      }
      const body = new Uint8Array(await file.slice(at * piece, (at + 1) * piece).arrayBuffer());
      const head = new Uint8Array(9);
      const v = new DataView(head.buffer);
      head[0] = 1;
      v.setUint32(1, s.id);
      v.setUint32(5, at);
      const box = await this.seal.close(joined(head, body));
      if (this.way === "direct") this.channel!.send(box);
      else if (box.length <= LINE_MAX) this.post(box, false);
      else return this.settle(s.id, "failed", "The devices are no longer on the same Wi-Fi.");
      at++;
    }
  }

  private settle(id: number, state: "done" | "failed", why?: string) {
    const s = this.sending.find((x) => x.id === id);
    if (!s || s.state === "done" || s.state === "failed") return;
    s.state = state;
    if (state === "done") {
      s.sent = s.size;
      this.files.delete(id);
    } else if (why) s.why = why;
    this.acked.delete(id);
    this.on.change();
    this.wake?.();
  }

  // ---- Receiving files -------------------------------------------------------------------------

  private async offered(m: Extract<Msg, { t: "file" }>) {
    const { id, size, piece } = m;
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(piece) || piece < 1024 || piece > 65_536) return;
    if (this.closed.has(id)) return this.say({ t: "kept", id }); // Our last answer didn't arrive.
    const have = this.arriving.get(id);
    if (have) return this.say({ t: "got", id, n: have.next });
    const name = String(m.name).slice(0, 255) || "File";
    const why = size > DIRECT_MAX ? "Files can be up to 1 GB." : this.on.may(name, size);
    if (why) return this.say({ t: "no", id, why });
    this.arriving.set(id, { id, name, size, type: String(m.type).slice(0, 120), piece, got: 0, next: 0, parts: [], kept: [], loose: 0, ending: false });
    this.on.change();
    await this.say({ t: "got", id, n: 0 });
  }

  private async piece(plain: Bytes) {
    const v = new DataView(plain.buffer, plain.byteOffset, plain.byteLength);
    const id = v.getUint32(1);
    const f = this.arriving.get(id);
    if (!f || f.ending) return;
    if (v.getUint32(5) !== f.next) return;
    const body = plain.slice(9);
    if (f.got + body.length > f.size) return;
    f.next++;
    f.got += body.length;
    f.parts.push(body);
    f.loose += body.length;
    // Handed to the browser now and then, which can keep a big file out of memory.
    if (f.loose > SPILL) {
      f.kept.push(new Blob(f.parts));
      f.parts = [];
      f.loose = 0;
    }
    if (f.got < f.size) {
      if (f.next % (this.way === "direct" ? 32 : 8) === 0) {
        await this.say({ t: "got", id, n: f.next });
        this.on.change();
      }
      return;
    }
    f.ending = true;
    await this.say({ t: "got", id, n: f.next });
    // Saving can take a while; more can arrive meanwhile.
    void this.on
      .file(new File([...f.kept, ...f.parts], f.name, { type: f.type }))
      .then(
        () => {
          this.closed.add(id);
          return this.say({ t: "kept", id });
        },
        () => this.say({ t: "no", id, why: "The other device couldn't save it. It may be out of space." }),
      )
      .finally(() => {
        this.arriving.delete(id);
        this.on.change();
      });
  }

  end(): void {
    if (this.ended) return;
    void this.say({ t: "bye" });
    this.ended = true;
    this.wake?.();
    // Nothing more is read from it; a moment for what's already on its way.
    const pc = this.rtc;
    setTimeout(() => pc?.close(), 300);
  }
}

/** All the ways the other device might reach this one are found at once, or after a second. */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 1000);
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState !== "complete") return;
      clearTimeout(t);
      resolve();
    });
  });
}

