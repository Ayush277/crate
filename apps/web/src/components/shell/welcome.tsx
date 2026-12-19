"use client";

import { Kbd } from "@crate/ui";
import { Command, FolderHeart, Upload, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CrateScene } from "../crate-scene";

/**
 * A small welcome note for someone's first visit, in the corner where it never covers their work.
 * The logo builds itself, three tips show how to begin, and one click (or Escape) puts it away for
 * good. Settings can show it again (the "crate:welcome" event).
 */

export const WELCOME_KEY = "crate.welcome.v1";
export const showWelcome = () => window.dispatchEvent(new Event("crate:welcome"));

const TIPS = [
  { icon: Upload, title: "Drop files anywhere", note: "PDFs, Office files, notes, images and more" },
  { icon: FolderHeart, title: "Try a sample workspace", note: "Four small files to open, edit and search", href: "/app/?sample" },
  { icon: Command, title: "Find anything", note: "File names, the words inside files, and every command", kbd: ["⌘", "K"] },
] as const;

export function Welcome() {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const close = useCallback(() => {
    setLeaving(true);
    window.setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, 220);
    try {
      localStorage.setItem(WELCOME_KEY, "1");
    } catch {
      /* private mode */
    }
  }, []);

  // First visit only, once the app has drawn. Not in automated browsers, so it never sits over tests.
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(WELCOME_KEY) === "1";
    } catch {
      /* private mode: don't nag */
    }
    const t = !seen && !navigator.webdriver ? window.setTimeout(() => setOpen(true), 700) : undefined;
    const again = () => setOpen(true);
    window.addEventListener("crate:welcome", again);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("crate:welcome", again);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;
  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="welcome-title"
      className={`crate-welcome fixed bottom-4 right-4 z-[var(--z-dialog)] w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-[16px] border border-line-subtle bg-raised/95 text-ink shadow-3 backdrop-blur-xl ${leaving ? "is-leaving" : ""}`}
    >
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-48 rounded-full bg-accent/20 blur-3xl" />
      <button type="button" aria-label="Close" onClick={close} className="absolute right-2.5 top-2.5 grid size-7 place-items-center rounded-full text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
        <X size={14} aria-hidden />
      </button>
      <div className="relative px-5 pb-4 pt-5">
        <span className="block pl-4 pt-1">
          <CrateScene size={64} />
        </span>
        <h2 id="welcome-title" className="mt-4 text-[17px] font-semibold tracking-[-0.015em]">
          Welcome. Every file, one calm place.
        </h2>
        <p className="mt-1 text-sm text-ink-2">Your files stay on this device. Here&apos;s how to begin.</p>
      </div>
      <ul className="relative border-t border-line-subtle">
        {TIPS.map((tip, i) => {
          const Icon = tip.icon;
          const body = (
            <>
              <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-accent/10 text-accent">
                <Icon size={15} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{tip.title}</span>
                <span className="block text-xs text-ink-2">{tip.note}</span>
              </span>
              {"kbd" in tip ? <Kbd keys={tip.kbd} /> : null}
            </>
          );
          return (
            <li key={tip.title} className="crate-welcome-tip" style={{ animationDelay: `${900 + i * 90}ms` }}>
              {"href" in tip ? (
                <Link href={tip.href} onClick={close} className="flex items-center gap-3 px-5 py-2.5 outline-none hover:bg-hover focus-visible:bg-hover">
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-5 py-2.5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="relative flex items-center justify-between gap-2 border-t border-line-subtle px-5 py-3">
        <span className="flex gap-3 text-xs">
          <Link href="/guide/" target="_blank" className="text-accent hover:underline">
            How to use Crate
          </Link>
        </span>
        <button type="button" onClick={close} className="h-8 rounded-[9px] bg-accent px-3.5 text-sm font-medium text-accent-ink outline-none hover:bg-accent-hover focus-visible:shadow-focus">
          Get started
        </button>
      </div>
    </aside>
  );
}
