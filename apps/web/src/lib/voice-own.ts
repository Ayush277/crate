/**
 * Voice typing on this device, for browsers with no speech service of their own (Firefox, Comet, Brave
 * and others) and for anyone who wants their voice to stay here. OpenAI's Whisper runs in a worker
 * (scripts/speech-worker.js). Its 80 MB come from Hugging Face once, when the person asks, and then
 * stay in this browser. The sound is only ever in memory, and is dropped as soon as it's words.
 */
export const OWN_VOICE_MB = 80;
const KEY = "crate.voice.own";
/** What Transformers.js calls its store of downloaded models. */
const STORE = "transformers-cache";

export type OwnVoice = { at: "none" } | { at: "loading"; part: number } | { at: "ready" };

let state: OwnVoice = { at: "none" };
let known = false;
const watchers = new Set<() => void>();
const set = (s: OwnVoice) => {
  state = s;
  watchers.forEach((w) => w());
};
export function ownVoice(): OwnVoice {
  if (!known && typeof window !== "undefined") {
    known = true;
    try {
      if (localStorage.getItem(KEY)) state = { at: "ready" };
    } catch {
      /* private mode */
    }
  }
  return state;
}
export const watchOwnVoice = (fn: () => void) => {
  watchers.add(fn);
  return () => void watchers.delete(fn);
};
export const NO_OWN_VOICE: OwnVoice = { at: "none" };

/** Whether this browser can listen by itself at all. */
export const canOwnVoice = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof Worker !== "undefined" && typeof WebAssembly !== "undefined";

let worker: Worker | null = null;
let ids = 0;
const waiting = new Map<number, { ok: (text: string) => void; no: (e: Error) => void }>();
const parts = new Map<string, { got: number; total: number }>();

function engine(): Worker {
  if (worker) return worker;
  const w = new Worker("/vendor/speech/worker.js", { type: "module" });
  const failed = (message: string) => {
    for (const x of waiting.values()) x.no(new Error(message));
    waiting.clear();
    w.terminate();
    if (worker === w) worker = null;
  };
  w.onmessage = ({ data }: MessageEvent<{ id?: number; text?: string; error?: string; file?: string; got?: number; total?: number }>) => {
    if (data.file) {
      parts.set(data.file, { got: data.got ?? 0, total: data.total ?? 0 });
      if (state.at !== "loading") return;
      const got = [...parts.values()].reduce((n, p) => n + p.got, 0);
      return set({ at: "loading", part: Math.min(0.99, got / (OWN_VOICE_MB * 1_000_000)) });
    }
    const x = waiting.get(data.id!);
    waiting.delete(data.id!);
    if (data.error !== undefined) x?.no(new Error(data.error));
    else x?.ok(data.text ?? "");
  };
  w.onerror = (e) => failed(e.message || "The voice engine stopped.");
  return (worker = w);
}

function ask(sound: Float32Array | null, language: string): Promise<string> {
  return new Promise((ok, no) => {
    const id = ++ids;
    waiting.set(id, { ok, no });
    engine().postMessage({ id, sound, language }, sound ? [sound.buffer as ArrayBuffer] : []);
  });
}

/** Fetches the voice (once) and gets it going. */
export async function getOwnVoice(): Promise<void> {
  if (ownVoice().at !== "none") return;
  parts.clear();
  set({ at: "loading", part: 0 });
  try {
    await ask(null, "en");
    localStorage.setItem(KEY, "1");
    set({ at: "ready" });
  } catch (e) {
    set({ at: "none" });
    throw e;
  }
}

export async function removeOwnVoice(): Promise<void> {
  worker?.terminate();
  worker = null;
  waiting.clear();
  localStorage.removeItem(KEY);
  set({ at: "none" });
  await caches.delete(STORE);
}

/** Whisper names a sound it can't make words of, or invents a sign-off for silence. */
const tidy = (text: string) => text.replace(/\[[^\]]*\]|\([^)]*\)|♪+/g, " ").replace(/\s+/g, " ").trim();

/** To the 16,000 samples a second that Whisper listens at. */
async function at16k(chunks: Float32Array[], rate: number): Promise<Float32Array> {
  const n = chunks.reduce((sum, c) => sum + c.length, 0);
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil((n / rate) * 16_000)), 16_000);
  const buffer = ctx.createBuffer(1, n, rate);
  let at = 0;
  for (const c of chunks) {
    buffer.copyToChannel(c as Float32Array<ArrayBuffer>, 0, at);
    at += c.length;
  }
  const from = ctx.createBufferSource();
  from.buffer = buffer;
  from.connect(ctx.destination);
  from.start();
  return (await ctx.startRendering()).getChannelData(0).slice();
}

export interface OwnListening {
  stop(): void;
  abort(): void;
}

/** Listens until stopped, handing over each phrase after a short pause. `once` ends after the first phrase. */
export function listenHere(o: { lang: string; once: boolean; onText: (t: string) => void; onInterim: (t: string) => void; onError: (code: string) => void; onEnd: () => void }): OwnListening {
  const language = o.lang.slice(0, 2);
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let over = false;
  let gone = false;
  let phrase: Float32Array[] = [];
  let before: Float32Array[] = [];
  let talking = false;
  let quiet = 0;
  let long = 0;
  let still = 0;
  let floor = 0.004;
  let heard = false;
  let busy = 0;
  let quick = true;
  let peeked = 0;

  const close = () => {
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close().catch(() => undefined);
    stream = ctx = null;
  };
  const done = () => {
    if (gone || !over || busy) return;
    gone = true;
    o.onEnd();
  };
  const finish = () => {
    if (over) return;
    over = true;
    close();
    done();
  };
  const read = async (sound: Float32Array[], rate: number, last: boolean) => {
    busy++;
    const start = performance.now();
    try {
      const text = tidy(await ask(await at16k(sound, rate), language));
      if (!gone && text) {
        if (last) {
          heard = true;
          o.onText(text);
        } else if (talking) o.onInterim(text);
      }
    } catch {
      if (!gone && last) o.onError("own-failed");
    }
    quick = performance.now() - start < 1600;
    busy--;
    done();
  };
  const endPhrase = (rate: number) => {
    const sound = phrase;
    const enough = long > 0.25;
    phrase = [];
    talking = false;
    quiet = long = still = peeked = 0;
    if (!enough) return;
    void read(sound, rate, true);
    if (o.once) finish();
  };

  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (!over) o.onError(name === "NotFoundError" ? "audio-capture" : name === "NotReadableError" ? "audio-busy" : "not-allowed");
      return finish();
    }
    if (over) return close();
    ctx = new AudioContext();
    await ctx.resume();
    if (over || !ctx) return close();
    const rate = ctx.sampleRate;
    // The older node, because its replacement needs a file of its own and brings nothing here.
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const seconds = 4096 / rate;
    node.onaudioprocess = (e) => {
      if (over) return;
      const piece = e.inputBuffer.getChannelData(0).slice();
      let sum = 0;
      for (const v of piece) sum += v * v;
      const loud = Math.sqrt(sum / piece.length);
      const voice = loud > Math.max(0.008, floor * 3);
      if (!voice) floor = floor * 0.95 + loud * 0.05;
      if (!talking) {
        before = [...before.slice(-4), piece];
        still += seconds;
        if (voice) {
          talking = true;
          phrase = before;
          before = [];
          long = quiet = 0;
        } else if (still > 10) {
          if (!heard && !busy) o.onError("no-speech");
          finish();
        }
        return;
      }
      phrase.push(piece);
      if (voice) {
        long += seconds;
        quiet = 0;
      } else quiet += seconds;
      const length = phrase.length * seconds;
      if (quiet > 1.1 || length > 27) endPhrase(rate);
      else if (quick && !busy && length - peeked > 1.6) {
        peeked = length;
        void read([...phrase], rate, false);
      }
    };
    ctx.createMediaStreamSource(stream).connect(node);
    // It has to lead somewhere to run. It writes nothing, so nothing is heard.
    node.connect(ctx.destination);
  })();

  return {
    stop: () => {
      if (over) return;
      const rate = ctx?.sampleRate;
      if (talking && rate) endPhrase(rate);
      finish();
    },
    abort: () => {
      gone = over = true;
      close();
    },
  };
}
