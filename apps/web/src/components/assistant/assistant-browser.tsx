"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Tooltip, useToast } from "@crate/ui";
import { AppWindow, ClipboardCopy, ExternalLink, Magnet, PanelRightOpen, RotateCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTextIndex } from "@/components/search/text-index";
import { call, useOnDesktop } from "@/lib/desktop/native";

export const AI_SITES = [
  { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/", dot: "#10a37f" },
  { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app", dot: "#4f7df3" },
  { id: "claude", name: "Claude", url: "https://claude.ai/new", dot: "#d97757" },
  { id: "perplexity", name: "Perplexity", url: "https://www.perplexity.ai/", dot: "#20808d" },
  { id: "copilot", name: "Copilot", url: "https://copilot.microsoft.com/", dot: "#7b61ff" },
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
export function AssistantBrowser({ file }: { file: FileRecord }) {
  const desktop = useOnDesktop();
  const index = useTextIndex();
  const toast = useToast();
  /** These sites know nothing about the file, so its text can be copied to paste there. */
  const copyText = async () => {
    try {
      const text = ((await index.ensure(file))?.pages ?? []).join("\n\n").trim();
      if (!text) throw new Error();
      await navigator.clipboard.writeText(`“${file.name}”:\n\n${text.slice(0, 60_000)}`);
      toast.show({ message: text.length > 60_000 ? "Copied the first part of the file. Paste it into the chat." : "Copied the file's text. Paste it into the chat." });
    } catch {
      toast.show({ message: "Couldn't copy the text of this file.", tone: "danger" });
    }
  };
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

  // Web: the site can't be shown inside the page, so it opens in a small window docked exactly over
  // this panel. Crate can bring it forward, put it back over the panel or close it, but can't read it.
  const docked = useRef<Window | null>(null);
  const [dockedTo, setDockedTo] = useState<AiSiteId | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const dock = (to: (typeof AI_SITES)[number] = current) => {
    const el = panel.current;
    const r = el?.getBoundingClientRect();
    // Screen position of the panel: window position plus browser chrome plus the panel's offset.
    const chromeX = Math.max(0, (window.outerWidth - window.innerWidth) / 2);
    const chromeY = Math.max(0, window.outerHeight - window.innerHeight);
    const width = Math.round(Math.max(360, r?.width ?? 480));
    const height = Math.round(Math.max(420, (r?.height ?? 600) - 4));
    const left = Math.round(window.screenX + chromeX + (r?.left ?? window.innerWidth - width));
    const top = Math.round(window.screenY + chromeY + (r?.top ?? 0));
    try {
      docked.current?.close();
    } catch {
      /* already closed */
    }
    const opened = window.open(to.url, "crate-assistant", `popup,width=${width},height=${height},left=${left},top=${top}`);
    if (!opened) {
      window.open(to.url, "_blank", "noopener");
      return;
    }
    docked.current = opened;
    setDockedTo(to.id);
  };
  const choose = (id: AiSiteId) => {
    setSite(id);
    // Picking another assistant while one is docked swaps it in place (the click allows a new window).
    if (!desktop && dockedTo) dock(AI_SITES.find((s) => s.id === id)!);
  };
  const undock = () => {
    try {
      docked.current?.close();
    } catch {
      /* already closed */
    }
    docked.current = null;
    setDockedTo(null);
  };
  // Notice when the person closes the window themselves.
  useEffect(() => {
    if (!dockedTo) return;
    const t = window.setInterval(() => {
      if (!docked.current || docked.current.closed) {
        docked.current = null;
        setDockedTo(null);
      }
    }, 800);
    return () => window.clearInterval(t);
  }, [dockedTo]);
  // Leaving the file view closes the docked window with it.
  useEffect(() => () => void docked.current?.close(), []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-start gap-1 border-b border-line-subtle px-2 py-1.5">
        <div role="radiogroup" aria-label="Assistant" className="flex min-w-0 flex-wrap gap-0.5 rounded-md bg-sunken p-0.5">
          {AI_SITES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === site}
              onClick={() => choose(s.id)}
              className={cx("flex h-7 shrink-0 items-center gap-1.5 rounded-sm px-2 text-xs font-medium outline-none transition-all focus-visible:shadow-focus", s.id === site ? "bg-raised text-ink shadow-1" : "text-ink-2 hover:text-ink")}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: s.dot }} />
              {s.name}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Tooltip content="Copy this file's text, to paste into the site">
          <IconButton label="Copy this file's text" size="sm" onClick={() => void copyText()}>
            <ClipboardCopy size={14} aria-hidden />
          </IconButton>
        </Tooltip>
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
      ) : dockedTo ? (
        <div ref={panel} className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden p-6 text-center">
          <span aria-hidden className="absolute inset-6 rounded-xl border-2 border-dashed" style={{ borderColor: current.dot }} />
          <span className="relative grid size-12 place-items-center rounded-xl text-white shadow-2" style={{ background: current.dot }}>
            <AppWindow size={22} aria-hidden />
          </span>
          <h3 className="relative text-md font-semibold text-ink">{current.name} is docked over this panel</h3>
          <p className="relative max-w-[34ch] text-sm text-ink-2">If it went behind Crate, bring it forward. Moved or resized Crate? Snap it back into place.</p>
          <div className="relative flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={<AppWindow size={14} aria-hidden />} onClick={() => docked.current?.focus()}>
              Bring forward
            </Button>
            <Button icon={<Magnet size={14} aria-hidden />} onClick={() => dock()}>
              Snap back
            </Button>
            <Button variant="ghost" icon={<X size={14} aria-hidden />} onClick={undock}>
              Close
            </Button>
          </div>
        </div>
      ) : (
        <div ref={panel} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl text-white shadow-2" style={{ background: current.dot }}>
            <PanelRightOpen size={22} aria-hidden />
          </span>
          <h3 className="text-md font-semibold text-ink">Use {current.name} beside this file</h3>
          <p className="max-w-[34ch] text-sm text-ink-2">
            {current.name} doesn&apos;t let other websites show it inside their pages, so in a browser Crate docks it in a small window exactly over this panel. In the Crate Mac app it runs right inside the panel.
          </p>
          <Button variant="primary" icon={<PanelRightOpen size={14} aria-hidden />} onClick={() => dock()}>
            Dock {current.name} here
          </Button>
          <p className="max-w-[36ch] text-2xs text-ink-3">You sign in to {current.name} yourself; Crate never sees what you type there, and the site doesn&apos;t see your file. Copy its text with the button above.</p>
        </div>
      )}
    </div>
  );
}
