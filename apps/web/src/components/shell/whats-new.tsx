"use client";

import { Button, cx, IconButton } from "@crate/ui";
import { ArrowDownToLine, Bell, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { showUpdate, useUpdate } from "@/lib/desktop/updates";
import { useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";
import { markSeen, markTold, newsState, WHATS_NEW } from "@/lib/whats-new";
import { useShell } from "./shell-context";

const EVERY = 30 * 60_000;
const LABEL_MS = 6000;

async function buildNow(): Promise<string | null> {
  try {
    // Not /crate-build.json: Vercel doesn't publish files added after the build (scripts/vercel-build.mjs).
    const r = await fetch("/app-update/manifest.json", { cache: "no-store" });
    const v = r.ok ? ((await r.json()) as { version?: unknown }).version : null;
    return typeof v === "string" ? v : null;
  } catch {
    return null; // offline, or a development build
  }
}

/** True once the website has a newer Crate than the one this page is running. The Mac app has its own updates. */
function useNewerBuild(off: boolean): boolean {
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (off) return;
    let mine: string | null = null;
    let last = 0;
    const look = async () => {
      last = Date.now();
      const v = await buildNow();
      if (!v) return;
      if (mine === null) mine = v;
      else if (v !== mine) setNewer(true);
    };
    void look();
    const timer = window.setInterval(() => void look(), EVERY);
    const focus = () => Date.now() - last > EVERY / 3 && void look();
    window.addEventListener("focus", focus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [off]);
  return newer;
}

/**
 * The bell: what's new in Crate, and a newer version when there is one. For a new release it rings and
 * "New features" slides out beside it, once; the dot stays until the list is opened.
 */
export function WhatsNewBell() {
  const t = useT();
  const { navigate } = useShell();
  const desktop = useOnDesktop();
  const { update } = useUpdate();
  const newer = useNewerBuild(desktop);
  const [unread, setUnread] = useState(false);
  const [label, setLabel] = useState(false);
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const pending = newer || !!update;

  useEffect(() => {
    const s = newsState();
    // Nothing is "new" to someone on their first visit.
    if (s.first) {
      markSeen();
      markTold();
      return;
    }
    setUnread(s.unread); // eslint-disable-line react-hooks/set-state-in-effect -- read from this browser once
    if (!s.unread || s.told) return;
    const show = window.setTimeout(() => {
      markTold();
      setLabel(true);
    }, 1500);
    const hide = window.setTimeout(() => setLabel(false), 1500 + LABEL_MS);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !host.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      host.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = () => {
    setLabel(false);
    if (!open) {
      markSeen();
      setUnread(false);
    }
    setOpen(!open);
  };

  return (
    <div ref={host} className="relative flex items-center">
      <button type="button" tabIndex={-1} aria-hidden={!label} onClick={toggle} className={cx("crate-news-label whitespace-nowrap rounded-full bg-accent text-xs font-medium text-accent-ink outline-none", label && "is-out")}>
        <span className="px-2.5">{t("New features")}</span>
      </button>
      <IconButton label={unread || pending ? t("What's new: something new") : t("What's new")} aria-expanded={open} aria-haspopup="dialog" onClick={toggle} className="relative">
        <Bell size={16} aria-hidden className={cx("origin-top", (label || pending) && "crate-news-ring")} />
        {unread || pending ? <span aria-hidden className="absolute right-1 top-1 size-2 rounded-full border-[1.5px] border-[color:var(--bg-app)] bg-accent" /> : null}
      </IconButton>
      {open ? (
        <div role="dialog" aria-label={t("What's new")} className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-overlay)] flex max-h-[min(560px,75vh)] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-lg bg-raised shadow-2 max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(var(--titlebar-h)+4px)] max-sm:w-auto">
          <h2 className="shrink-0 border-b border-line-subtle px-4 py-3 text-md font-semibold">{t("What's new")}</h2>
          <div className="min-h-0 overflow-y-auto">
            {pending ? (
              <div className="flex items-center gap-3 border-b border-line-subtle bg-selected px-4 py-3">
                <p className="min-w-0 flex-1 text-sm font-medium">{t("A new version of Crate is ready")}</p>
                {update ? (
                  <Button size="sm" variant="primary" icon={<ArrowDownToLine size={14} aria-hidden />} onClick={() => (setOpen(false), showUpdate(true))}>
                    {t("Update")}
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" icon={<RefreshCw size={14} aria-hidden />} onClick={() => window.location.reload()}>
                    {t("Refresh")}
                  </Button>
                )}
              </div>
            ) : null}
            {WHATS_NEW.map((r) => (
              <section key={r.id} className="border-b border-line-subtle px-4 py-3 last:border-0">
                <h3 className="text-xs text-ink-3">{new Date(`${r.id.slice(0, 10)}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</h3>
                <ul className="mt-2 flex flex-col gap-2.5">
                  {r.items.map((i) => (
                    <li key={i.title}>
                      <p className="text-sm font-medium text-ink">{i.title}</p>
                      <p className="text-sm text-ink-2">
                        {i.note}{" "}
                        {i.href ? (
                          <button type="button" onClick={() => (setOpen(false), navigate(i.href!))} className="rounded-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus">
                            {t("Open")}
                          </button>
                        ) : null}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
