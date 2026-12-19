"use client";

import { useEffect, useState } from "react";
import { CrateScene } from "@/components/crate-scene";
import { macAppLink } from "@/lib/account/mac-sign-in";

/** Where Google returns after signing in from the Mac app: opens Crate again and finishes there. */
export function MacSignInView() {
  const [back, setBack] = useState<ReturnType<typeof macAppLink> | undefined>(undefined);

  useEffect(() => {
    const found = macAppLink(window.location.search, window.location.hash);
    // The code works once and only in the app that asked, but there's no reason to leave it in the address.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    setBack((was) => found ?? was ?? null);
    if (found) window.location.assign(found.link);
  }, []);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-6 py-8 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,#4D6BFF_0%,#2747D9_45%,#1A2FA0_100%)]" />
      <div className="relative w-full max-w-[400px]">
        <CrateScene size={118} onBlue />
        <h1 className="mt-6 text-[28px] font-semibold leading-[1.15] tracking-[-0.03em]">
          {back === null ? "Start from the Mac app" : back && !back.ok ? "You're not signed in" : "Almost there"}
        </h1>
        <p className="mt-2 text-[15px] text-white/80" role="status">
          {back === null
            ? "Open Crate on your Mac and choose Sign in. It brings you here."
            : back && !back.ok
              ? "The sign-in was cancelled or didn't finish. Go back to Crate to try again."
              : "Your browser may ask to open Crate. Allow it, and you're signed in there."}
        </p>
        {back ? (
          <a
            href={back.link}
            className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-[12px] bg-white text-[15px] font-medium text-[#0A0A0A] outline-none hover:bg-[#EEF1FF] focus-visible:shadow-focus"
          >
            Open Crate
          </a>
        ) : null}
        {back?.ok ? <p className="mt-4 text-[13px] text-white/65">Once Crate is open, you can close this tab.</p> : null}
      </div>
    </main>
  );
}
