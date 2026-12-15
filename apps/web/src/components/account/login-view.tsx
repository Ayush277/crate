"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formats } from "@crate/file-core";
import { useEffect, useState, type CSSProperties } from "react";
import { Wordmark } from "@/components/wordmark";
import { supabase } from "@/lib/account/client";
import { accountsEnabled } from "@/lib/account/config";
import { onDesktop } from "@/lib/desktop/native";
import { GoogleMark } from "./google-mark";

/**
 * Where the website's "Open Crate" leads. Signed in already: straight to your profile. Signed out:
 * one Google button, which makes the account the first time and comes back to the profile. Copies of
 * Crate without accounts, and the Mac app, go straight into the app.
 */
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
    let live = true;
    void sb.auth.getSession().then(({ data }) => {
      if (!live) return;
      if (data.session) router.replace("/app/account/");
      else setState("signed-out");
    });
    return () => {
      live = false;
    };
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
    <main className="relative grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="relative z-[1] flex flex-col px-6 py-8 md:px-14">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Crate home" className="rounded-xs outline-none focus-visible:shadow-focus">
            <Wordmark animate />
          </Link>
          <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-[#737373] hover:text-[#0A0A0A]">
            <ArrowLeft size={14} aria-hidden /> Back to the website
          </Link>
        </div>

        <div className="my-auto w-full max-w-[400px] py-16">
          <div className="cs-rise">
            <span className="grid size-16 place-items-center rounded-[18px] border border-black/[0.07] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.05)]">
              <Wordmark animate compact size={34} />
            </span>
          </div>
          <h1 className="cs-rise mt-8 text-[clamp(30px,3.4vw,40px)] font-semibold leading-[1.05] tracking-[-0.035em]" style={{ "--t": "120ms" } as CSSProperties}>
            Sign in to Crate <span className="text-[#A3A3A3]">or make your account.</span>
          </h1>
          <p className="cs-rise mt-4 text-[15px] leading-relaxed text-[#525252]" style={{ "--t": "220ms" } as CSSProperties}>
            One button for both. The first time, Crate makes your free account and asks a couple of questions for your profile.
          </p>

          <div className="cs-rise mt-8" style={{ "--t": "320ms" } as CSSProperties}>
            {state === "checking" ? (
              <p role="status" className="flex h-12 items-center gap-3 text-[14px] text-[#737373]">
                <span className="cs-dots text-[#2747D9]">
                  <i />
                  <i />
                  <i />
                </span>
                Checking whether you&apos;re signed in…
              </p>
            ) : (
              <button
                type="button"
                onClick={() => void google()}
                disabled={state === "leaving"}
                className="group inline-flex h-12 w-full items-center justify-center gap-3 rounded-[12px] border border-black/10 bg-white text-[15px] font-medium text-[#0A0A0A] shadow-[0_1px_2px_rgb(0_0_0/0.05)] outline-none transition-colors hover:bg-[#FAFAFA] focus-visible:shadow-focus disabled:opacity-70"
              >
                <GoogleMark />
                {state === "leaving" ? "Opening Google…" : "Continue with Google"}
              </button>
            )}
            {error ? (
              <p role="alert" className="mt-3 text-[14px] text-[#C4262E]">
                {error}
              </p>
            ) : null}
            <Link href="/app/" className="group mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-[#0A0A0A] text-[14px] font-medium text-white outline-none hover:bg-[#262626] focus-visible:shadow-focus">
              Try two files without an account <ArrowRight size={14} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>

          <ul className="cs-rise mt-10 space-y-3 border-t border-black/[0.07] pt-6 text-[14px] text-[#525252]" style={{ "--t": "420ms" } as CSSProperties}>
            {["Every studio and format, free while in beta", "Your files stay on your device: signing in uploads none of them", "A profile beside your cursor when you edit live, and your feedback"].map((t) => (
              <li key={t} className="flex gap-3">
                <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-[#2747D9]" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-[12px] leading-relaxed text-[#A3A3A3]">
          Google shares your name, email address and picture with Crate&apos;s account service. Your email is never shown to others.{" "}
          <Link href="/privacy/" className="underline underline-offset-2 hover:text-[#0A0A0A]">
            Privacy
          </Link>
        </p>
      </section>

      <aside aria-hidden className="relative m-3 overflow-hidden rounded-[28px] bg-[#0B0B0C] text-white max-lg:hidden">
        <div className="absolute left-1/2 top-0 h-[420px] w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#3B5BFF59,transparent)]" />
        <div className="absolute inset-0 [background-image:linear-gradient(#ffffff0a_1px,transparent_1px),linear-gradient(90deg,#ffffff0a_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_45%,#000_20%,transparent_75%)]" />
        <div className="absolute inset-0 grid place-items-center p-12">
          <div className="cs-tilt-in w-full max-w-[520px] rounded-[16px] border border-white/[0.12] bg-[#0F1117]/90 p-6 shadow-[0_40px_100px_-30px_rgb(39_71_217/0.7)] backdrop-blur">
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-full bg-gradient-to-br from-[#4A66F0] to-[#1B2C8F] text-[15px] font-semibold">You</span>
              <div>
                <p className="text-[16px] font-medium">Your profile</p>
                <p className="text-[13px] text-white/45">Name, what you do, a picture or a GIF</p>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-2 text-center">
              {[
                [String(formats.length), "formats"],
                ["0", "uploads"],
                ["₹0", "in beta"],
              ].map(([n, l]) => (
                <div key={l} className="rounded-[10px] border border-white/[0.08] bg-white/[0.03] py-4">
                  <p className="text-[26px] font-medium tracking-[-0.03em]">{n}</p>
                  <p className="text-[12px] text-white/45">{l}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 rounded-[10px] border border-[#4A66F0]/35 bg-[#2747D9]/15 px-4 py-3 text-[13px] leading-relaxed text-white/75">
              “Every file you own, in one calm workspace.” Open, edit and connect them, with nothing uploaded.
            </p>
          </div>
        </div>
      </aside>
    </main>
  );
}
