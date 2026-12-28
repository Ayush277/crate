"use client";

import { ArrowLeft, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/wordmark";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";
import { LIMITS } from "@/lib/account/profile";
import { isSignedInHere } from "@/lib/account/session-hint";
import { dropDraft, keepDraft, ROLES } from "@/lib/account/sign-up-draft";
import { onDesktop } from "@/lib/desktop/native";
import { GoogleMark } from "./google-mark";

const WORDS = {
  new: {
    hello: "Welcome to Crate",
    pitch: "Create your account and open every file in one app.",
    title: "Create your account",
    lead: "Set up your account to get started with Crate.",
    other: { ask: "Already have an account?", go: "Sign in", href: "/login/" },
  },
  back: {
    hello: "Welcome back to Crate",
    pitch: "Your files are where you left them, each in its own tab.",
    title: "Sign in",
    lead: "Use the Google account you signed up with.",
    other: { ask: "New to Crate?", go: "Create an account", href: "/signup/" },
  },
} as const;

/**
 * Signing up and signing in: one card, Crate on the left and what to do on the right. Google does the
 * signing in; a name and role typed here go on the new profile (lib/account/sign-up-draft.ts). Signed in
 * already: straight to Home. Copies of Crate without accounts, and the Mac app, go straight into the app.
 */
export function LoginView({ mode }: { mode: keyof typeof WORDS }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "signed-out" | "leaving">("checking");
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const words = WORDS[mode];

  useEffect(() => {
    if (!accountsEnabled || !supabase() || onDesktop() || isSignedInHere()) {
      router.replace("/app/");
      return;
    }
    // No saved session on this device: the button works right away.
    setState("signed-out"); // eslint-disable-line react-hooks/set-state-in-effect
  }, [router]);

  const google = async () => {
    const sb = supabase();
    if (!sb || state !== "signed-out") return;
    setError(null);
    setState("leaving");
    if (mode === "new") keepDraft({ display_name: name, role });
    else dropDraft();
    const { error: e } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/app/account/?welcome=1` } });
    if (e) {
      setError("Couldn't start signing in with Google. Try again in a moment.");
      setState("signed-out");
    }
  };

  return (
    <main className="flex min-h-dvh flex-col px-4 py-5 sm:px-6">
      <Link href="/" className="mb-4 inline-flex items-center gap-1.5 self-start rounded-sm text-[13px] font-medium text-white outline-none hover:underline focus-visible:shadow-focus">
        <ArrowLeft size={14} aria-hidden /> Back to the website
      </Link>

      <div className="auth-card m-auto grid w-full max-w-[460px] p-2 md:max-w-[1020px] md:grid-cols-[minmax(0,1.17fr)_minmax(0,1fr)]">
        <div className="auth-panel flex flex-col items-center justify-center rounded-[15px] px-6 py-14 text-center md:min-h-[560px]">
          <Wordmark size={42} className="gap-3 !text-white" nameClassName="!text-[27px]" />
          <p className="mt-6 text-balance text-[clamp(26px,3vw,36px)] font-semibold leading-[1.1] tracking-[-0.035em]">{words.hello}</p>
          <p className="mt-3 max-w-[30ch] text-balance text-[16px] leading-[1.45] text-white/80">{words.pitch}</p>
        </div>

        <form
          className="flex flex-col justify-center px-5 pb-7 pt-9 sm:px-10 md:px-12 md:py-10"
          onSubmit={(e) => {
            e.preventDefault();
            void google();
          }}
        >
          <h1 className="text-[25px] font-semibold leading-[1.15] tracking-[-0.03em]">{words.title}</h1>
          <p className="mt-1.5 text-[15px] text-white/70">{words.lead}</p>

          {mode === "new" ? (
            <div className="mt-7 grid gap-5">
              <label className="grid gap-2 text-[14px] font-semibold">
                Your name
                <input className="auth-field font-normal" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} autoComplete="name" placeholder="eg. Asha Rao" />
              </label>
              <label className="grid gap-2 text-[14px] font-semibold">
                What you do
                <span className="relative">
                  <select className={`auth-field appearance-none pr-10 font-normal ${role ? "" : "!text-white/60"}`} value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="">Select your role</option>
                    {ROLES.map((r) => (
                      <option key={r} className="text-white">
                        {r}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-white/80" />
                </span>
              </label>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={state !== "signed-out"}
            aria-busy={state === "leaving"}
            className="auth-go mt-7 inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-[11px] text-[15px] font-semibold outline-none focus-visible:shadow-focus disabled:opacity-90"
          >
            <span className="grid size-6 place-items-center rounded-full bg-white">
              <GoogleMark />
            </span>
            {state === "leaving" ? "Opening Google…" : "Continue with Google"}
          </button>
          {error ? (
            <p role="alert" className="mt-3 text-[14px] text-[#FFB4B4]">
              {error}
            </p>
          ) : null}

          <p className="mt-6 border-t border-white/12 pt-5 text-center text-[14px] text-white/70">
            {words.other.ask}{" "}
            <Link href={words.other.href} className="rounded-xs font-semibold text-[#8FB0FF] outline-none hover:underline focus-visible:shadow-focus">
              {words.other.go}
            </Link>
          </p>
          <p className="mt-2 text-center text-[14px]">
            <Link href="/app/" className="rounded-xs text-white/70 underline underline-offset-4 outline-none hover:text-white focus-visible:shadow-focus">
              Continue without an account
            </Link>
          </p>
          <p className="mt-6 text-center text-[12px] leading-[1.5] text-white/60">
            Free during the beta. Your files stay on your device. Google shares your name, email and picture with Crate; your email is never shown to anyone.{" "}
            <Link href="/privacy/" className="underline underline-offset-2 hover:text-white">
              Privacy
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
