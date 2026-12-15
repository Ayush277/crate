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
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,#4D6BFF_0%,#2747D9_45%,#1A2FA0_100%)]" />
        <div className="absolute inset-0 opacity-50 [background-image:linear-gradient(#ffffff14_1px,transparent_1px),linear-gradient(90deg,#ffffff14_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_42%,#000_10%,transparent_75%)]" />
      </div>

      <Link href="/" className="relative inline-flex items-center gap-1.5 self-start text-[13px] text-white/70 outline-none hover:text-white focus-visible:shadow-focus">
        <ArrowLeft size={14} aria-hidden /> Crate
      </Link>

      <div className="relative my-auto w-full max-w-[380px] py-12 text-center">
        <span className="cs-rise mx-auto grid size-16 place-items-center rounded-[20px] bg-white shadow-[0_20px_50px_-15px_rgb(0_0_20/0.5)]">
          <Wordmark animate compact size={34} className="!text-[#0A0A0A]" />
        </span>
        <h1 className="cs-rise mt-7 text-[30px] font-semibold leading-[1.1] tracking-[-0.035em] text-white" style={{ "--t": "100ms" } as CSSProperties}>
          Welcome to Crate
        </h1>
        <p className="cs-rise mt-2 text-[15px] text-white/75" style={{ "--t": "180ms" } as CSSProperties}>
          Sign in or create your account. It&apos;s one step.
        </p>

        <div className="cs-rise mt-8" style={{ "--t": "260ms" } as CSSProperties}>
          <button
            type="button"
            onClick={() => void google()}
            disabled={state !== "signed-out"}
            aria-busy={state === "leaving"}
            className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-[12px] bg-white text-[15px] font-medium text-[#0A0A0A] shadow-[0_12px_30px_-10px_rgb(0_0_30/0.55)] outline-none transition-[background-color,transform] duration-200 hover:bg-[#EEF1FF] active:scale-[0.99] focus-visible:shadow-focus disabled:opacity-80"
          >
            <span className="grid size-6 place-items-center">
              <GoogleMark />
            </span>
            {state === "leaving" ? "Opening Google…" : "Continue with Google"}
          </button>
          {error ? (
            <p role="alert" className="mt-3 text-[14px] text-[#FFD2D4]">
              {error}
            </p>
          ) : null}
        </div>

        <ul className="cs-rise mt-8 grid gap-2.5 text-left text-[13.5px] text-white/85" style={{ "--t": "340ms" } as CSSProperties}>
          {TRUST.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/15 text-white">
                <Icon size={14} aria-hidden />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>

      <div className="relative w-full max-w-[520px] text-center">
        <p className="text-[14px] leading-relaxed text-white/75">
          <span className="font-medium text-white">Where we&apos;re going:</span> a world where your work isn&apos;t scattered across apps and clouds. One calm place for everything you make, that stays yours.
        </p>
        <p className="mt-5 text-[12px] text-white/55">
          Google shares your name, email and picture with Crate. Your email is never shown to anyone.{" "}
          <Link href="/privacy/" className="underline underline-offset-2 hover:text-white">
            Privacy
          </Link>
        </p>
      </div>
    </main>
  );
}
