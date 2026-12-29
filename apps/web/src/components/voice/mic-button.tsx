"use client";

import { cx, IconButton, useToast } from "@crate/ui";
import { Mic, MicOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { applyVoiceCommands, ERRORS, joinSpoken, recognitionCtor, voiceLang, VOICE_LANGS, type Recognition } from "@/lib/voice";

const never = () => () => undefined;
/** Only one microphone listens at a time, across the whole app. */
let current: { stop: () => void } | null = null;

/**
 * The microphone button. Listens only after a press, shows a red pulse while listening, and stops
 * on a second press, on Escape, or after a long silence. Final phrases are handed to `onText`;
 * nothing is sent or submitted by speaking.
 */
export function MicButton({ onText, onInterim, size = "sm", className, label = "Voice typing" }: { onText: (text: string) => void; onInterim?: (text: string) => void; size?: "xs" | "sm"; className?: string; label?: string }) {
  const toast = useToast();
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef({ onText, onInterim });
  useEffect(() => {
    cb.current = { onText, onInterim };
  });
  useEffect(() => () => rec.current?.abort(), []);

  // The page is drawn before the browser and its language are known, and must start out the same.
  const here = useSyncExternalStore(never, () => true, () => false);
  const Ctor = here ? recognitionCtor() : null;
  const lang = here ? (VOICE_LANGS.find((l) => l.id === voiceLang())?.label ?? "") : "";

  const stop = () => {
    rec.current?.stop();
  };
  const start = () => {
    if (!Ctor) {
      toast.show({ message: "Voice typing isn't available in this browser. It works in Chrome, Edge and Safari.", tone: "danger" });
      return;
    }
    current?.stop();
    const r = new Ctor();
    r.lang = voiceLang();
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        const t = res[0]?.transcript ?? "";
        if (res.isFinal) {
          const text = applyVoiceCommands(t.trim());
          if (text) cb.current.onText(text);
        } else interim += t;
      }
      cb.current.onInterim?.(interim.trim());
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") toast.show({ message: ERRORS[e.error] ?? `Voice typing stopped (${e.error}).`, tone: e.error === "no-speech" ? undefined : "danger" });
    };
    r.onend = () => {
      setListening(false);
      cb.current.onInterim?.("");
      if (current?.stop === stop) current = null;
      rec.current = null;
    };
    rec.current = r;
    current = { stop };
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <IconButton
      label={listening ? `Stop listening (${lang})` : `${label}: speak to type${lang ? ` (${lang})` : ""}. Your browser's speech service does the recognition.`}
      size={size}
      aria-pressed={listening}
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={(e) => e.key === "Escape" && listening && (e.preventDefault(), stop())}
      onClick={() => (listening ? stop() : start())}
      className={cx(listening && "text-danger", className)}
    >
      {listening ? (
        <span className="relative inline-flex">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-danger/40 motion-reduce:animate-none" />
          <Mic size={size === "xs" ? 13 : 14} aria-hidden />
        </span>
      ) : Ctor === null && here ? (
        <MicOff size={size === "xs" ? 13 : 14} aria-hidden />
      ) : (
        <Mic size={size === "xs" ? 13 : 14} aria-hidden />
      )}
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
