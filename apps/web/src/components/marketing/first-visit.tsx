"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Phase = "loading" | "leaving" | "closed";

/**
 * Opening the website's home page from outside (not signed in here): Crate's loading screen, "crate"
 * filling with blue on black, then the black fades away to the website. Search engines and link
 * previews never see it. The boot script (src/lib/boot.ts) decides before first paint and covers the
 * page so the website doesn't flash.
 */
export function FirstVisit() {
  const [phase, setPhase] = useState<Phase>("closed");

  useEffect(() => {
    const root = document.documentElement;
    if (!root.hasAttribute("data-intro")) return;
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase("loading"); // eslint-disable-line react-hooks/set-state-in-effect
    // The component now covers the page itself, so the boot cover can go.
    requestAnimationFrame(() => root.removeAttribute("data-intro"));
    const a = window.setTimeout(() => setPhase("leaving"), quick ? 700 : 1900);
    const b = window.setTimeout(() => setPhase("closed"), quick ? 1000 : 2600);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  if (phase === "closed") return null;
  // Rendered on <body>, so no animated or transformed parent can trap the fixed layer.
  return createPortal(
    <div aria-hidden data-phase={phase} className="crate-first pointer-events-none fixed inset-0 z-[2147483000] flex items-center justify-center">
      <p className="crate-first-word select-none text-[clamp(64px,11vw,128px)] font-semibold leading-none tracking-[-0.06em]">crate</p>
    </div>,
    document.body,
  );
}
