"use client";

import { ArrowLeft, Code2, HardDrive, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { CrateScene } from "@/components/crate-scene";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";
import { onDesktop } from "@/lib/desktop/native";
import { isSignedInHere } from "@/lib/account/session-hint";
import { GoogleMark } from "./google-mark";

/**
 * Signing in. Signed in already: straight to Home. Signed out: one Google button, which makes the
 * account the first time and comes back to the profile, or carry on as a guest. Copies of Crate without
 * accounts, and the Mac app, go straight into the app.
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
      router.replace("/app/");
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
    const { error: e } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/app/account/?welcome=1` } });
    if (e) {
      setError("Couldn't start signing in with Google. Try again in a moment.");
      setState("signed-out");
    }
  };

  return (
    <main className="relative flex min-h-dvh flex-col items-center px-5 py-7">
      <Link href="/" className="relative inline-flex items-center gap-1.5 self-start rounded-sm text-[13px] text-white/70 outline-none hover:text-white focus-visible:shadow-focus">
        <ArrowLeft size={14} aria-hidden /> Crate
      </Link>

      <div className="site-lens relative my-auto w-full max-sm:mt-5 max-w-[440px] rounded-[28px] border px-6 pb-7 pt-9 text-center sm:px-10">
        <span className="cs-rise inline-block">
          <CrateScene size={96} />
        </span>
        <h1 className="cs-rise mt-5 text-[28px] font-semibold leading-[1.1] tracking-[-0.035em] text-white" style={{ "--t": "100ms" } as CSSProperties}>
          Welcome to Crate
        </h1>
        <p className="cs-rise mt-2 text-[15px] text-white/75" style={{ "--t": "180ms" } as CSSProperties}>
          One free account opens every file and every tool.
        </p>

        <div className="cs-rise mt-7 grid gap-2.5" style={{ "--t": "260ms" } as CSSProperties}>
          <button
            type="button"
            onClick={() => void google()}
            disabled={state !== "signed-out"}
            aria-busy={state === "leaving"}
            className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-[14px] bg-white text-[15px] font-semibold text-[#0A0A0A] outline-none transition-[background-color,scale] duration-200 hover:bg-white/85 active:scale-[0.98] focus-visible:shadow-focus disabled:opacity-85"
          >
            <span className="grid size-6 place-items-center">
              <GoogleMark />
            </span>
            {state === "leaving" ? "Opening Google…" : "Continue with Google"}
          </button>
          <Link
            href="/app/"
            className="inline-flex h-12 w-full items-center justify-center rounded-[14px] border border-white/15 bg-white/[0.06] text-[15px] font-medium text-white outline-none transition-[background-color,scale] duration-200 hover:bg-white/[0.14] active:scale-[0.98] focus-visible:shadow-focus"
          >
            Continue without an account
          </Link>
          {error ? (
            <p role="alert" className="text-[14px] text-[#FFB4B4]">
              {error}
            </p>
          ) : null}
          <p className="mt-1 text-[13px] text-white/65">Without one, you can open two files of your own and use the everyday tools.</p>
        </div>

        <ul className="cs-rise mt-6 grid gap-2.5 border-t border-white/10 pt-6 text-left text-[13.5px] text-white/80" style={{ "--t": "340ms" } as CSSProperties}>
          {TRUST.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white">
                <Icon size={14} aria-hidden />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>

      <p className="relative mt-6 max-w-[52ch] text-center text-[12px] text-white/65">
        Google shares your name, email and picture with Crate. Your email is never shown to anyone.{" "}
        <Link href="/privacy/" className="underline underline-offset-2 hover:text-white">
          Privacy
        </Link>
      </p>
    </main>
  );
}
