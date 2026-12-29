"use client";

import { cx, IconButton } from "@crate/ui";
import { Mic, MicOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { joinSpoken, listen, recognitionCtor, voiceLang, VOICE_LANGS, type Listening } from "@/lib/voice";
import { canOwnVoice, NO_OWN_VOICE, ownVoice, watchOwnVoice } from "@/lib/voice-own";
import { useVoiceError } from "./use-voice-error";

const never = () => () => undefined;
/** Only one microphone listens at a time, across the whole app. */
let current: { stop: () => void; drop: () => void } | null = null;
/** Stops listening and forgets what's half said: what's on screen has just been used. */
export const dropMic = () => current?.drop();

/**
 * The microphone button. Listens only after a press, shows a red pulse while listening, and stops
 * on a second press, on Escape, or after a long silence. Final phrases are handed to `onText`;
 * nothing is sent or submitted by speaking. `once` stops after one phrase.
 */
export function MicButton({ onText, onInterim, once, size = "sm", className, label = "Voice typing" }: { onText: (text: string) => void; onInterim?: (text: string) => void; once?: boolean; size?: "xs" | "sm"; className?: string; label?: string }) {
  const say = useVoiceError();
  const [listening, setListening] = useState(false);
  const rec = useRef<Listening | null>(null);
  const cb = useRef({ onText, onInterim });
  useEffect(() => {
    cb.current = { onText, onInterim };
  });
  useEffect(() => () => rec.current?.abort(), []);

  // The page is drawn before the browser and its language are known, and must start out the same.
  const here = useSyncExternalStore(never, () => true, () => false);
  const own = useSyncExternalStore(watchOwnVoice, ownVoice, () => NO_OWN_VOICE);
  const can = !here || recognitionCtor() !== null || canOwnVoice();
  const lang = here ? (VOICE_LANGS.find((l) => l.id === voiceLang())?.label ?? "") : "";
  const part = own.at === "loading" ? own.part : null;

  const stop = () => rec.current?.stop();
  const start = () => {
    if (part !== null) return say("get-own");
    current?.stop();
    let mine: Listening | null = null;
    const me = {
      stop: () => mine?.stop(),
      drop: () => {
        mine?.abort();
        over();
      },
    };
    const over = () => {
      setListening(false);
      cb.current.onInterim?.("");
      rec.current = null;
      if (current === me) current = null;
    };
    setListening(true);
    current = me;
    rec.current = mine = listen({ once, onText: (t) => cb.current.onText(t), onInterim: (t) => cb.current.onInterim?.(t), onError: say, onEnd: over });
  };
  const px = size === "xs" ? 13 : 14;

  return (
    <IconButton
      label={listening ? `Stop listening (${lang})` : part !== null ? `Downloading the voice: ${Math.round(part * 100)}%` : `${label}: speak to type${lang ? ` (${lang})` : ""}. ${own.at === "ready" ? "Your voice stays on this device." : "Your browser's speech service does the recognition."}`}
      size={size}
      aria-pressed={listening}
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={(e) => e.key === "Escape" && listening && (e.preventDefault(), stop())}
      onClick={() => (listening ? stop() : start())}
      className={cx(listening && "text-danger", className)}
    >
      <span className="relative inline-flex">
        {listening ? <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-danger/40 motion-reduce:animate-none" /> : null}
        {part !== null ? (
          <svg aria-hidden viewBox="0 0 24 24" className="absolute -inset-1.5 -rotate-90 text-accent">
            <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.2" />
            <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" pathLength="1" strokeDasharray={`${part} 1`} />
          </svg>
        ) : null}
        {can ? <Mic size={px} aria-hidden /> : <MicOff size={px} aria-hidden />}
      </span>
    </IconButton>
  );
}

/** For a text box: puts dictated text at the cursor (not replacing anything) and keeps the cursor after it. */
export function dictateInto(ref: RefObject<HTMLTextAreaElement | HTMLInputElement | null>, value: string, onChange: (v: string) => void, spoken: string) {
  const el = ref.current;
  const from = el?.selectionStart ?? value.length;
  const to = el?.selectionEnd ?? from;
  const { text, caret } = joinSpoken(value.slice(0, from), spoken, value.slice(to));
  onChange(text);
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    el.setSelectionRange(caret, caret);
  });
}
