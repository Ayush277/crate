/**
 * Voice typing. It only listens after you press the microphone, shows that it's listening, and stops
 * when you press it again. The browser's own speech service does the recognition where there is one:
 * Chrome and Edge send the audio to theirs, Safari to Apple's. Where there is none, or it doesn't
 * answer, Crate can do it on this device (voice-own.ts). Crate itself never keeps audio.
 */
import { canOwnVoice, listenHere, ownVoice } from "./voice-own";

export const VOICE_LANG_KEY = "crate.voice.lang";

export const VOICE_LANGS: { id: string; label: string }[] = [
  { id: "en-US", label: "English (US)" },
  { id: "en-GB", label: "English (UK)" },
  { id: "en-IN", label: "English (India)" },
  { id: "hi-IN", label: "हिन्दी" },
  { id: "es-ES", label: "Español" },
  { id: "fr-FR", label: "Français" },
  { id: "de-DE", label: "Deutsch" },
  { id: "pt-BR", label: "Português (Brasil)" },
  { id: "ja-JP", label: "日本語" },
  { id: "zh-CN", label: "中文" },
];

export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
}

type RecognitionCtor = new () => Recognition;

export function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function voiceLang(): string {
  try {
    const v = localStorage.getItem(VOICE_LANG_KEY);
    if (v && VOICE_LANGS.some((l) => l.id === v)) return v;
  } catch {
    /* private mode */
  }
  const nav = typeof navigator !== "undefined" ? navigator.language : "en-US";
  return VOICE_LANGS.find((l) => l.id === nav)?.id ?? VOICE_LANGS.find((l) => l.id.startsWith(nav.slice(0, 2)))?.id ?? "en-US";
}

export function setVoiceLang(id: string) {
  try {
    localStorage.setItem(VOICE_LANG_KEY, id);
  } catch {
    /* private mode */
  }
}

/** Spoken punctuation and line commands, applied to finished phrases ("new line", "full stop"…). */
export function applyVoiceCommands(text: string): string {
  return text
    .replace(/\s*\b(new paragraph)\b\s*/gi, "\n\n")
    .replace(/\s*\b(new line|next line)\b\s*/gi, "\n")
    .replace(/\s*\b(full stop|period)\b/gi, ".")
    .replace(/\s*\bcomma\b/gi, ",")
    .replace(/\s*\bquestion mark\b/gi, "?")
    .replace(/\s*\bexclamation (mark|point)\b/gi, "!")
    .replace(/\s*\bcolon\b/gi, ":")
    .replace(/([.?!]\s+|\n)([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
}

export const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow it in the browser's site settings to use voice typing.",
  "service-not-allowed": "This browser doesn't allow speech recognition here.",
  "audio-capture": "No microphone was found.",
  "audio-busy": "Another app is using the microphone. Close it and try again.",
  "own-failed": "That couldn't be turned into words. Try again.",
  "no-service": "Voice typing isn't available in this browser. It works in Chrome, Edge and Safari.",
  network: "Speech recognition needs an internet connection in this browser.",
  "no-speech": "Didn't hear anything. Try again closer to the microphone.",
  "language-not-supported": "This language isn't supported here. Pick another.",
};

/** Joins dictated text onto what's already there with sensible spacing. */
export function joinSpoken(before: string, spoken: string, after: string): { text: string; caret: number } {
  const needsSpace = before.length > 0 && !/[\s(\n]$/.test(before) && !/^[.,!?:;\n]/.test(spoken);
  const lead = needsSpace ? " " : "";
  const trail = after.length > 0 && !/^[\s.,!?:;)]/.test(after) && !/\n$/.test(spoken) ? " " : "";
  const piece = lead + spoken + trail;
  return { text: before + piece + after, caret: before.length + lead.length + spoken.length };
}

export interface Listening {
  stop(): void;
  abort(): void;
}

/** Errors that mean the browser has no working speech service, though it may say it has one. */
const NO_SERVICE = new Set(["network", "service-not-allowed", "language-not-supported"]);

/**
 * Starts listening. `once` ends after one phrase. The error "get-own" means there's no speech service
 * here, and voice typing on this device would do it.
 */
export function listen(o: { once?: boolean; onText: (text: string) => void; onInterim: (text: string) => void; onError: (code: string) => void; onEnd: () => void }): Listening {
  const lang = voiceLang();
  const once = !!o.once;
  const say = (t: string) => {
    const text = applyVoiceCommands(t.trim());
    if (text) o.onText(text);
  };
  const here = () => listenHere({ ...o, lang, once, onText: say });
  if (ownVoice().at === "ready") return here();

  const Ctor = recognitionCtor();
  const noService = () => {
    o.onError(canOwnVoice() ? "get-own" : "no-service");
    o.onEnd();
  };
  if (!Ctor) {
    // After this returns, so the caller has what it needs to end it.
    const id = window.setTimeout(noService);
    return { stop: () => undefined, abort: () => window.clearTimeout(id) };
  }

  const r = new Ctor();
  const started = Date.now();
  let left = "";
  let got = false;
  let stopped = false;
  let failed = false;
  r.lang = lang;
  r.continuous = !once;
  r.interimResults = true;
  r.onspeechstart = () => void (got = true);
  r.onresult = (e) => {
    got = true;
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]!;
      const t = res[0]?.transcript ?? "";
      if (res.isFinal) say(t);
      else interim += t;
    }
    left = interim.trim();
    o.onInterim(left);
  };
  r.onerror = (e) => {
    if (e.error === "aborted") return;
    failed = true;
    if (NO_SERVICE.has(e.error) && navigator.onLine) o.onError(canOwnVoice() ? "get-own" : e.error);
    else o.onError(e.error);
  };
  r.onend = () => {
    // Safari can end without ever calling its words final.
    const words = left;
    left = "";
    o.onInterim("");
    if (words) say(words);
    // Some browsers have the button and nothing behind it: they end at once, with no error.
    else if (!got && !failed && !stopped && Date.now() - started < 1500 && navigator.onLine) return noService();
    o.onEnd();
  };
  try {
    r.start();
  } catch {
    window.setTimeout(noService);
  }
  return {
    stop: () => {
      stopped = true;
      r.stop();
    },
    abort: () => {
      stopped = true;
      r.onresult = r.onerror = r.onend = null;
      r.abort();
    },
  };
}
