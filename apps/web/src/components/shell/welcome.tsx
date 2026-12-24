"use client";

import { Kbd } from "@crate/ui";
import { Command, FolderHeart, Upload, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CrateScene } from "../crate-scene";

/**
 * A small note with three tips on how to begin, in the corner where it never covers anyone's work.
 * It opens from Settings (the "crate:welcome" event), never by itself.
 */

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
  }, []);

  // Only when asked for in Settings: on a first visit Home itself says how to begin.
  useEffect(() => {
    const again = () => setOpen(true);
    window.addEventListener("crate:welcome", again);
    return () => window.removeEventListener("crate:welcome", again);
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
      className={`fixed bottom-[calc(1rem+var(--phone-bar,0px))] right-4 z-[var(--z-dialog)] w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-lg bg-raised text-ink shadow-3 ${leaving ? "hidden" : ""}`}
    >
      <button type="button" aria-label="Close" onClick={close} className="absolute right-2.5 top-2.5 grid size-7 place-items-center rounded-full text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
        <X size={14} aria-hidden />
      </button>
      <div className="relative px-5 pb-4 pt-5">
        <span className="block pl-4 pt-1">
          <CrateScene size={64} />
        </span>
        <h2 id="welcome-title" className="mt-4 text-lg font-semibold tracking-[-0.015em]">
          Welcome. Every file, one calm place.
        </h2>
        <p className="mt-1 text-sm text-ink-2">Your files stay on this device. Here&apos;s how to begin.</p>
      </div>
      <ul className="relative border-t border-line-subtle">
        {TIPS.map((tip) => {
          const Icon = tip.icon;
          const body = (
            <>
              <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-accent/10 text-accent">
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
            <li key={tip.title}>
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
        <button type="button" onClick={close} className="h-8 rounded-sm bg-accent px-3.5 text-sm font-medium text-accent-ink outline-none hover:bg-accent-hover focus-visible:shadow-focus">
          Get started
        </button>
      </div>
    </aside>
  );
}
