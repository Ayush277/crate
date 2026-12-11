"use client";

import { Button, cx, IconButton, Tooltip } from "@crate/ui";
import { ExternalLink, PanelRightOpen, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { call, useOnDesktop } from "@/lib/desktop/native";

export const AI_SITES = [
  { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/", dot: "#10a37f" },
  { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app", dot: "#4f7df3" },
  { id: "claude", name: "Claude", url: "https://claude.ai/new", dot: "#d97757" },
] as const;
export type AiSiteId = (typeof AI_SITES)[number]["id"];

const SITE_KEY = "crate.assistant.site";

/**
 * Something a person opened over the page (a menu, dialog or popover). The Mac app's browser view
 * is drawn above the page, so it hides while one is open instead of covering it.
 */
const OVERLAY = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"]';

/**
 * ChatGPT, Gemini or Claude beside the open file. In the Mac app the site runs in a browser view
 * placed exactly over this panel; in a web browser those sites refuse to be shown inside another
 * page, so Crate opens them in a window placed beside this one instead.
 */
export function AssistantBrowser() {
  const desktop = useOnDesktop();
  const [site, setSite] = useState<AiSiteId>(() => {
    try {
      const v = window.localStorage.getItem(SITE_KEY);
      return AI_SITES.some((s) => s.id === v) ? (v as AiSiteId) : "chatgpt";
    } catch {
      return "chatgpt";
    }
  });
  const [error, setError] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const current = AI_SITES.find((s) => s.id === site)!;

  useEffect(() => {
    try {
      window.localStorage.setItem(SITE_KEY, site);
    } catch {
      /* not remembered */
    }
  }, [site]);

  // Mac app: keep the native view over the panel, following every move and resize.
  useEffect(() => {
    if (!desktop) return;
    const el = host.current;
    if (!el) return;
    let hidden = false;
    let frame = 0;
    const bounds = () => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    };
    const covered = () => document.querySelector(OVERLAY) !== null;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const hide = covered() || el.getBoundingClientRect().width < 40;
        if (hide !== hidden) {
          hidden = hide;
          void call(hide ? "ai_hide" : "ai_show").catch(() => undefined);
        }
        if (!hide) void call("ai_bounds", { bounds: bounds() }).catch(() => undefined);
      });
    };
    setError(null);
    call("ai_open", { url: current.url, bounds: bounds() }).then(sync, (e: Error) => setError(e.message));
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    ro.observe(document.body);
    window.addEventListener("resize", sync);
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", sync);
      void call("ai_hide").catch(() => undefined);
    };
  }, [desktop, current.url]);

  // Closing the panel for good (leaving the file view) closes the view too.
  useEffect(() => () => void (desktop && call("ai_close").catch(() => undefined)), [desktop]);

  const openBeside = () => {
    const w = Math.round(Math.min(720, window.screen.availWidth / 2));
    const left = Math.round(((window.screen as Screen & { availLeft?: number }).availLeft ?? 0) + window.screen.availWidth - w);
    const opened = window.open(current.url, `crate-${current.id}`, `popup,width=${w},height=${window.screen.availHeight},left=${left},top=0`);
    if (!opened) window.open(current.url, "_blank", "noopener");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-line-subtle px-2 py-1.5">
        <div role="radiogroup" aria-label="Assistant" className="flex gap-0.5 rounded-md bg-sunken p-0.5">
          {AI_SITES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === site}
              onClick={() => setSite(s.id)}
              className={cx("flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-medium outline-none transition-all focus-visible:shadow-focus", s.id === site ? "bg-raised text-ink shadow-1" : "text-ink-2 hover:text-ink")}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: s.dot }} />
              {s.name}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {desktop ? (
          <IconButton label={`Reload ${current.name}`} size="sm" onClick={() => void call("ai_reload").catch(() => undefined)}>
            <RotateCw size={14} aria-hidden />
          </IconButton>
        ) : null}
        <Tooltip content={`Open ${current.name} in your browser`}>
          <a href={current.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${current.name} in your browser`} className="grid size-7 place-items-center rounded-sm text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
            <ExternalLink size={14} aria-hidden />
          </a>
        </Tooltip>
      </div>
      {desktop ? (
        <div ref={host} className="relative min-h-0 flex-1 bg-surface" aria-label={`${current.name}, a website shown inside Crate`} role="region">
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-xs text-ink-3" role="status">
            {error ?? `Opening ${current.name}…`}
          </p>
        </div>
      ) : (
        <div className="crate-enter flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl text-white shadow-2" style={{ background: current.dot }}>
            <PanelRightOpen size={22} aria-hidden />
          </span>
          <h3 className="text-md font-semibold text-ink">Use {current.name} beside this file</h3>
          <p className="max-w-[34ch] text-sm text-ink-2">
            {current.name} doesn&apos;t let other websites show it inside their pages, so in a browser Crate opens it in a window on the right. In the Crate Mac app it opens right here in this panel.
          </p>
          <Button variant="primary" icon={<PanelRightOpen size={14} aria-hidden />} onClick={openBeside}>
            Open {current.name} beside Crate
          </Button>
          <p className="max-w-[36ch] text-2xs text-ink-3">You sign in to {current.name} yourself; Crate never sees what you type there. Use the Prompt tab to gather text from this file to paste in.</p>
        </div>
      )}
    </div>
  );
}
