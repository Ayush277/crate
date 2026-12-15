"use client";

import { ArrowLeft, Code2, HardDrive, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { Wordmark } from "@/components/wordmark";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";
import { onDesktop } from "@/lib/desktop/native";
import { isSignedInHere } from "@/lib/account/session-hint";
import { GoogleMark } from "./google-mark";

/**
 * Where the website's "Open Crate" leads. Signed in already: straight to your profile. Signed out:
 * one Google button, which makes the account the first time and comes back to the profile. Copies of
 * Crate without accounts, and the Mac app, go straight into the app.
 */
const TRUST = [
  { icon: HardDrive, text: "Your files stay on your device. Signing in uploads none of them." },
  { icon: ShieldCheck, text: "Free during the beta. Nothing to pay." },
  { icon: Code2, text: "Code public on GitHub, so anyone can check it." },
] as const;

export function LoginView() {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "signed-out" | "leaving">("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = supabase();
    if (!accountsEnabled || !sb || onDesktop()) {
      router.replace("/app/");
      return;
    }
    if (isSignedInHere()) {
      router.replace("/app/account/");
      return;
    }
    // No saved session on this device: show the Google button right away.
    setState("signed-out"); // eslint-disable-line react-hooks/set-state-in-effect
  }, [router]);

  const google = async () => {
    const sb = supabase();
    if (!sb) return;
    setError(null);
    setState("leaving");
    const { error: e } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/app/account/` } });
    if (e) {
      setError("Couldn't start signing in with Google. Try again in a moment.");
      setState("signed-out");
    }
  };

  return (
    <main className="relative flex min-h-dvh flex-col items-center px-6 py-8">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] overflow-hidden">
        <div className="absolute left-1/2 top-[-260px] h-[520px] w-[900px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D91f,transparent)]" />
      </div>

      <Link href="/" className="relative inline-flex items-center gap-1.5 self-start text-[13px] text-[#737373] outline-none hover:text-[#0A0A0A] focus-visible:shadow-focus">
        <ArrowLeft size={14} aria-hidden /> Crate
      </Link>

      <div className="relative my-auto w-full max-w-[380px] py-12 text-center">
        <span className="cs-rise mx-auto grid size-16 place-items-center rounded-[20px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_32px_-12px_rgb(39_71_217/0.35)]">
          <Wordmark animate compact size={34} />
        </span>
        <h1 className="cs-rise mt-7 text-[30px] font-semibold leading-[1.1] tracking-[-0.035em] text-[#0A0A0A]" style={{ "--t": "100ms" } as CSSProperties}>
          Welcome to Crate
        </h1>
        <p className="cs-rise mt-2 text-[15px] text-[#737373]" style={{ "--t": "180ms" } as CSSProperties}>
          Sign in or create your account. It&apos;s one step.
        </p>

        <div className="cs-rise mt-8" style={{ "--t": "260ms" } as CSSProperties}>
          <button
            type="button"
            onClick={() => void google()}
            disabled={state !== "signed-out"}
            aria-busy={state === "leaving"}
            className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-[12px] bg-[#0A0A0A] text-[15px] font-medium text-white shadow-[0_8px_20px_-8px_rgb(0_0_0/0.45)] outline-none transition-[background-color,transform] duration-200 hover:bg-[#262626] active:scale-[0.99] focus-visible:shadow-focus disabled:opacity-80"
          >
            <span className="grid size-6 place-items-center rounded-full bg-white">
              <GoogleMark />
            </span>
            {state === "leaving" ? "Opening Google…" : "Continue with Google"}
          </button>
          {error ? (
            <p role="alert" className="mt-3 text-[14px] text-[#C4262E]">
              {error}
            </p>
          ) : null}
        </div>

        <ul className="cs-rise mt-8 grid gap-2.5 text-left text-[13.5px] text-[#525252]" style={{ "--t": "340ms" } as CSSProperties}>
          {TRUST.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2747D9]/[0.08] text-[#2747D9]">
                <Icon size={14} aria-hidden />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>

      <div className="relative w-full max-w-[520px] text-center">
        <p className="text-[14px] leading-relaxed text-[#525252]">
          <span className="font-medium text-[#0A0A0A]">Where we&apos;re going:</span> a world where your work isn&apos;t scattered across apps and clouds. One calm place for everything you make, that stays yours.
        </p>
        <p className="mt-5 text-[12px] text-[#A3A3A3]">
          Google shares your name, email and picture with Crate. Your email is never shown to anyone.{" "}
          <Link href="/privacy/" className="underline underline-offset-2 hover:text-[#525252]">
            Privacy
          </Link>
        </p>
      </div>
    </main>
  );
}
