/**
 * Voice typing with the browser's own speech recognition (Web Speech API). It only listens after
 * you press the microphone, shows that it's listening, and stops when you press it again. The
 * browser does the recognition: Chrome and Edge send the audio to their speech service, Safari to
 * Apple's. Crate itself never records or keeps audio.
 */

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
