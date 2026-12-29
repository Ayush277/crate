"use client";

import { useEffect, useState } from "react";
import { CrateScene } from "@/components/crate-scene";
import { finishSignIn } from "@/lib/ai/openrouter";
import { loadPrefs, savePrefs } from "@/lib/prefs";

/** Where OpenRouter sends people back: finishes the sign-in, then closes itself or goes back to Crate. */
export function ConnectReturn() {
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const code = q.get("code");
    // The code works once; there's no reason to leave it in the address.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!code) {
      // Development runs effects twice, and the second time the address is already clean.
      const t = window.setTimeout(() => setState((s) => s ?? { ok: false, text: "OpenRouter didn't send a code. Go back to Crate and press Connect again." }), 1500);
      return () => window.clearTimeout(t);
    }
    void finishSignIn(code, q.get("state")).then(
      () => {
        savePrefs({ ...loadPrefs(), aiProvider: "openrouter" });
        setState({ ok: true, text: "Free AI is connected. You can close this window and go back to Crate." });
        // Only a window Crate opened can close itself.
        window.setTimeout(() => window.close(), 900);
      },
      (e: unknown) => setState({ ok: false, text: e instanceof Error ? e.message : String(e) }),
    );
  }, []);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-6 py-8 text-center">
      <div className="site-lens relative w-full max-w-[440px] rounded-[28px] border px-6 py-10 sm:px-10">
        <CrateScene size={118} />
        <h1 className="mt-6 text-[28px] font-semibold leading-[1.15] tracking-[-0.03em]">{state === null ? "Connecting your AI" : state.ok ? "Connected" : "That didn't work"}</h1>
        <p className="mt-2 text-[15px] text-white/80" role="status">
          {state?.text ?? "One moment…"}
        </p>
        {state ? (
          <a href="/app/" className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-[12px] bg-white text-[15px] font-medium text-[#0A0A0A] outline-none hover:bg-white/85 focus-visible:shadow-focus">
            Go to Crate
          </a>
        ) : null}
      </div>
    </main>
  );
}
