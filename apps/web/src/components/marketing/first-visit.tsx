"use client";

import { ArrowRight, HardDrive, ShieldCheck, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GoogleMark } from "@/components/account/google-mark";
import { Wordmark } from "@/components/wordmark";
import { INTRO_SEEN_KEY } from "@/lib/boot";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";

/** What Crate is, in three short lines, shown one after another on the black intro. */
const LINES = ["One home for every file.", "Excel, Word, PDF and slides, opened and edited in your browser.", "Nothing uploaded. Free to use."];
const PERKS = [
  { icon: Sparkles, text: "Every file type, every tool, in one tab" },
  { icon: HardDrive, text: "Your files stay on your device" },
  { icon: ShieldCheck, text: "Free during the beta, nothing to pay" },
] as const;

type Phase = "intro" | "signup" | "leaving" | "closed";

/**
 * The first time someone opens the website's home page on a device (and hasn't signed in there),
 * Crate introduces itself on black, then the black clears to a frosted view of the website with the
 * sign-up card on top. "Explore the website first" puts the website in front. Shown once per device;
 * search engines and link previews never see it. The boot script (src/lib/boot.ts) decides before
 * first paint and covers the page so the website doesn't flash.
 */
export function FirstVisit() {
  const [phase, setPhase] = useState<Phase>("closed");
  const [line, setLine] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (!root.hasAttribute("data-intro")) return;
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase("intro"); // eslint-disable-line react-hooks/set-state-in-effect
    // The component now covers the page itself, so the boot cover can go.
    requestAnimationFrame(() => root.removeAttribute("data-intro"));
    const at = quick ? [400, 400, 400, 1200] : [1500, 2900, 4300, 5900];
    const timers = [
      ...LINES.map((_, i) => window.setTimeout(() => setLine(i), at[i])),
      window.setTimeout(() => setPhase("signup"), at[3]),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  const close = useCallback(() => {
    try {
      localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // Storage blocked: it may show again next time.
    }
    setPhase("leaving");
    window.setTimeout(() => setPhase("closed"), 450);
  }, []);

  // While it's open: no page scrolling, Escape closes, and focus starts on the sign-up button.
  useEffect(() => {
    if (phase === "closed") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    if (phase === "signup") button.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [phase, close]);

  const google = async () => {
    const sb = supabase();
    if (!accountsEnabled || !sb) {
      try {
        localStorage.setItem(INTRO_SEEN_KEY, "1");
      } catch {
        // ignore
      }
      window.location.assign("/app/");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // ignore
    }
    const { error: e } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/app/account/?welcome=1` } });
    if (e) {
      setError("Couldn't start signing in with Google. Try again in a moment.");
      setBusy(false);
    }
  };

  if (phase === "closed") return null;
  const intro = phase === "intro";

  // Rendered on <body>, so no animated or transformed parent can trap the fixed layer or its blur.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="crate-first-title"
      data-phase={phase}
      className="crate-first fixed inset-0 z-[2147483000] flex items-center justify-center overflow-y-auto px-5 py-10"
    >
      {intro ? (
        <>
          <div className="relative flex flex-col items-center text-center">
            <p aria-hidden className="crate-first-word select-none text-[clamp(64px,11vw,128px)] font-semibold leading-none tracking-[-0.06em]">
              crate
            </p>
            <div className="relative mt-8 h-[3.2em] w-[min(92vw,640px)] text-[clamp(18px,2.2vw,24px)] leading-snug text-white/85">
              {LINES.map((l, i) => (
                <p key={l} className="crate-first-line absolute inset-x-0 top-0 text-balance" data-on={line === i ? "" : undefined} data-past={line > i ? "" : undefined}>
                  {l}
                </p>
              ))}
            </div>
            <h2 id="crate-first-title" className="sr-only">
              Crate: {LINES.join(" ")}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setPhase("signup")}
            className="absolute right-5 top-5 rounded-full px-3 py-1.5 text-[13px] text-white/55 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:shadow-focus"
          >
            Skip
          </button>
        </>
      ) : (
        <div className="crate-first-card relative my-auto w-full max-w-[400px] rounded-[28px] border border-white/60 bg-white/[0.86] p-7 text-center shadow-[0_40px_100px_-30px_rgb(0_0_30/0.55)] backdrop-blur-xl md:p-8">
          <span className="mx-auto grid size-14 place-items-center rounded-[18px] bg-[#0A0A0A] shadow-[0_14px_30px_-12px_rgb(0_0_20/0.6)]">
            <Wordmark compact size={30} className="!text-white" />
          </span>
          <h2 id="crate-first-title" className="mt-5 text-[26px] font-semibold leading-[1.1] tracking-[-0.035em] text-[#0A0A0A]">
            Welcome to Crate
          </h2>
          <p className="mt-2 text-[15px] text-[#525252]">Create your free account in one step, then open any file.</p>
          <button
            ref={button}
            type="button"
            onClick={() => void google()}
            disabled={busy}
            aria-busy={busy}
            className="mt-6 inline-flex h-12 w-full items-center justify-center gap-3 rounded-[12px] bg-[#2747D9] text-[15px] font-medium text-white shadow-[0_14px_30px_-12px_rgb(39_71_217/0.7)] outline-none transition-[background-color,transform] duration-200 hover:bg-[#1F3BC0] active:scale-[0.99] focus-visible:shadow-focus disabled:opacity-80"
          >
            <span className="grid size-6 place-items-center rounded-full bg-white">
              <GoogleMark />
            </span>
            {busy ? "Opening Google…" : "Sign up with Google"}
          </button>
          {error ? (
            <p role="alert" className="mt-3 text-[14px] text-[#C2362B]">
              {error}
            </p>
          ) : null}
          <p className="mt-2.5 text-[12.5px] text-[#737373]">Already have an account? The same button signs you in.</p>
          <ul className="mt-6 grid gap-2.5 text-left text-[14px] text-[#262626]">
            {PERKS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EEF1FF] text-[#2747D9]">
                  <Icon size={14} aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={close}
            className="mt-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-medium text-[#525252] outline-none transition-colors hover:bg-black/[0.05] hover:text-[#0A0A0A] focus-visible:shadow-focus"
          >
            Explore the website first <ArrowRight size={14} aria-hidden />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
