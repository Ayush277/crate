"use client";

import { ArrowDownToLine, Ban, Check, MousePointerClick, MonitorDown, MousePointer2, Undo2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
type W = Window & { __crateInstall?: InstallPrompt | null };

const INSTALLED_KEY = "crate.installed";

function remember(installed: boolean) {
  try {
    if (installed) localStorage.setItem(INSTALLED_KEY, "1");
    else localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // Storage blocked: the button just can't remember between visits.
  }
}
type State = "checking" | "ready" | "installed" | "unsupported";

function readInstalled() {
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

function standalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches ?? false;
}

/** Install state, and an install() that shows Chrome's or Edge's own install window when it can. */
function useInstall() {
  const [state, setState] = useState<State>("checking");

  useEffect(() => {
    const w = window as W;
    const sync = () => {
      if (w.__crateInstall) {
        remember(false);
        setState("ready");
      } else if (standalone() || readInstalled()) setState("installed");
      else setState("unsupported");
    };
    const installed = () => {
      w.__crateInstall = null;
      remember(true);
      setState("installed");
    };
    // Chrome sends its install offer a moment after load; until then the button waits.
    const t = setTimeout(sync, w.__crateInstall ? 0 : 1500);
    addEventListener("crate:installable", sync);
    addEventListener("appinstalled", installed);
    return () => {
      clearTimeout(t);
      removeEventListener("crate:installable", sync);
      removeEventListener("appinstalled", installed);
    };
  }, []);

  /** Returns what happened, for the guide to say. */
  const install = async (): Promise<Outcome> => {
    const w = window as W;
    if (state === "installed") return "already";
    const offer = w.__crateInstall;
    if (!offer) return "unsupported";
    await offer.prompt();
    const { outcome } = await offer.userChoice;
    w.__crateInstall = null;
    if (outcome === "accepted") {
      remember(true);
      setState("installed");
      return "installed";
    }
    setState("unsupported");
    return "dismissed";
  };

  return { state, install };
}

type Outcome = "installed" | "already" | "dismissed" | "unsupported";

/**
 * The website's Install button. Chrome and Edge offer to install Crate as an app (the boot script keeps
 * that offer); clicking shows their install window, then a guide: making Crate the opener, what not
 * to do, and how to undo it. `compact` is the header's version.
 */
export function InstallApp({ compact = false }: { compact?: boolean }) {
  const { state, install } = useInstall();
  const [guide, setGuide] = useState<Outcome | null>(null);
  const [pop, setPop] = useState(0);

  const click = async () => {
    setPop((n) => n + 1);
    setGuide(await install());
  };

  const done = state === "installed";
  const guideEl = guide ? <InstallGuide outcome={guide} onClose={() => setGuide(null)} /> : null;
  if (compact) {
    return (
      <>
        <button type="button" onClick={click} data-state={state} className="crate-install crate-install-compact">
          <span className="crate-install-glow" aria-hidden />
          {pop ? <span key={pop} className="crate-install-ring" aria-hidden /> : null}
          {done ? <Check size={14} strokeWidth={2.6} aria-hidden /> : <ArrowDownToLine size={14} strokeWidth={2.4} className="crate-install-arrow" aria-hidden />}
          {done ? "Installed" : "Install app"}
        </button>
        {guideEl}
      </>
    );
  }
  return (
    <>
      <button type="button" onClick={click} data-state={state} className="crate-install group">
        <span className="crate-install-glow" aria-hidden />
        <span className="crate-install-shine" aria-hidden />
        {pop ? <span key={pop} className="crate-install-ring" aria-hidden /> : null}
        <span className="crate-install-tile" aria-hidden>
          {done ? <Check size={18} strokeWidth={2.6} /> : <ArrowDownToLine size={18} strokeWidth={2.4} className="crate-install-arrow" />}
        </span>
        <span className="flex flex-col items-start leading-tight">
          <span className="text-[16px] font-semibold tracking-[-0.01em]">{done ? "Crate is installed" : "Install Crate"}</span>
          <span className="text-[12.5px] font-normal text-white/65">{done ? "See how to open files with it" : "Free · opens your files with a double-click"}</span>
        </span>
      </button>
      {guideEl}
    </>
  );
}

type OS = "mac" | "windows";

const HEAD: Record<Outcome, { title: string; body: string }> = {
  installed: { title: "Crate is installed", body: "It's in your Applications (Mac) or Start menu (Windows), with its own window. Now make it the app your files open in." },
  already: { title: "Crate is already installed", body: "Here's how to open your files with it, and how to undo it." },
  dismissed: { title: "Crate wasn't installed", body: "The install window was closed. Click Install again whenever you like; here's what happens after." },
  unsupported: { title: "Install Crate from Chrome or Edge", body: "This browser can't install Crate. Open cratefiles.vercel.app in Chrome or Edge on a Mac, Windows PC or Chromebook, then click Install. Safari and Firefox can't do it yet." },
};

const DEFAULT_STEPS: Record<OS, string[]> = {
  mac: [
    "In Finder, right-click an Excel, Word, PDF or PowerPoint file and choose Get Info.",
    "Under Open with, pick Crate.",
    "Click Change All…, then Continue. Every file of that type now opens in Crate.",
    "Do this once for each type you want: .xlsx, .docx, .pdf, .pptx, .csv, .md.",
  ],
  windows: [
    "In File Explorer, right-click an Excel, Word, PDF or PowerPoint file.",
    "Choose Open with → Choose another app.",
    "Pick Crate, then click Always. Every file of that type now opens in Crate.",
    "Do this once for each type you want: .xlsx, .docx, .pdf, .pptx, .csv, .md.",
  ],
};

const UNDO: Record<OS, string[]> = {
  mac: [
    "Stop opening a type with Crate: Get Info on a file → Open with → pick Excel, Preview or another app → Change All.",
    "Remove Crate: open Crate, click ⋮ at the top right of its window, then Uninstall Crate. Your library stays in Chrome unless you also clear its data.",
  ],
  windows: [
    "Stop opening a type with Crate: right-click a file → Open with → Choose another app → pick Excel or another app → Always.",
    "Remove Crate: open Crate, click ⋮ at the top right of its window, then Uninstall Crate. Or Settings → Apps → Crate → Uninstall.",
  ],
};

const DONT = [
  "Don't expect edits to go back into the original file on your computer. Opening a file adds it to Crate's library; save your changes back with Download.",
  "Don't install from Safari or Firefox: only Chrome and Edge can open files with Crate.",
  "Don't clear Chrome's site data for Crate unless you mean to: that empties your Crate library on this computer.",
];

function InstallGuide({ outcome, onClose }: { outcome: Outcome; onClose: () => void }) {
  const [os, setOs] = useState<OS>(() => (/Win/i.test(navigator.userAgent) ? "windows" : "mac"));
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", key);
      html.style.overflow = was;
    };
  }, [onClose]);
  const head = HEAD[outcome];
  const ok = outcome === "installed" || outcome === "already";
  return createPortal(
    <div className="crate-guide fixed inset-0 z-[1000] grid place-items-center overflow-y-auto bg-black/55 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="crate-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="crate-guide-card relative my-8 w-full max-w-[620px] rounded-[24px] border border-white/10 bg-[#0E0F12] p-6 text-left text-white shadow-[0_30px_90px_rgb(0_0_0/0.5)] md:p-8"
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid size-9 place-items-center rounded-full text-white/60 outline-none hover:bg-white/10 hover:text-white focus-visible:shadow-focus">
          <X size={18} />
        </button>
        <span className={`grid size-12 place-items-center rounded-[14px] ${ok ? "bg-[#16A34A]" : "bg-[#2747D9]"}`} aria-hidden>
          {ok ? <Check size={22} strokeWidth={2.6} /> : <ArrowDownToLine size={22} strokeWidth={2.4} />}
        </span>
        <h2 id="crate-guide-title" className="mt-4 text-[26px] font-semibold tracking-[-0.03em]">{head.title}</h2>
        <p className="mt-2 text-[15px] leading-[1.55] text-white/70">{head.body}</p>

        <div className="mt-6 inline-flex rounded-[12px] bg-white/[0.06] p-1" role="tablist" aria-label="Your computer">
          {(["mac", "windows"] as const).map((o) => (
            <button
              key={o}
              type="button"
              role="tab"
              aria-selected={os === o}
              onClick={() => setOs(o)}
              className={`rounded-[9px] px-4 py-1.5 text-[13px] font-medium outline-none focus-visible:shadow-focus ${os === o ? "bg-white text-[#0A0A0A]" : "text-white/70 hover:text-white"}`}
            >
              {o === "mac" ? "Mac" : "Windows"}
            </button>
          ))}
        </div>

        <GuideBlock icon={<MousePointerClick size={16} />} title="Make Crate open your files" tone="blue">
          <ol className="grid gap-2">
            {DEFAULT_STEPS[os].map((t, i) => (
              <li key={t} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#2747D9] text-[12px] font-semibold">{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-white/55">Then double-click any of those files: the crate splash plays and the file opens in its own tab.</p>
        </GuideBlock>

        <GuideBlock icon={<Ban size={16} />} title="Don't" tone="red">
          <ul className="grid gap-2">
            {DONT.map((t) => (
              <li key={t} className="flex gap-3">
                <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-[#F87171]" aria-hidden />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </GuideBlock>

        <GuideBlock icon={<Undo2 size={16} />} title="Change your mind" tone="grey">
          <ul className="grid gap-2">
            {UNDO[os].map((t) => (
              <li key={t} className="flex gap-3">
                <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-white/40" aria-hidden />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </GuideBlock>

        <button type="button" onClick={onClose} className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-[12px] bg-white text-[15px] font-semibold text-[#0A0A0A] outline-none hover:bg-white/90 focus-visible:shadow-focus">
          Got it
        </button>
      </div>
    </div>,
    document.body,
  );
}

function GuideBlock({ icon, title, tone, children }: { icon: ReactNode; title: string; tone: "blue" | "red" | "grey"; children: ReactNode }) {
  const colour = tone === "blue" ? "text-[#7C9BFF]" : tone === "red" ? "text-[#F87171]" : "text-white/60";
  return (
    <section className="mt-5 rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-5 text-[14px] leading-[1.55] text-white/80">
      <h3 className={`mb-3 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.1em] ${colour}`}>
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

const STEPS = [
  { icon: MonitorDown, title: "Install Crate", body: "One click in Chrome or Edge. Crate gets its own window and icon, like any app." },
  { icon: MousePointerClick, title: "Make it the opener", body: "Right-click a file, choose Open with, then Crate. On a Mac, Get Info → Open with → Change All makes it the default." },
  { icon: MousePointer2, title: "Double-click, done", body: "The file opens straight into Crate, behind the crate splash. No uploading, no browser tabs." },
];

/** Home page section: make Crate the app that opens your files. */
export function InstallSection() {
  return (
    <section data-reveal id="install" aria-labelledby="install-title" className="scroll-mt-24 px-2 md:px-3">
      <div className="crate-install-card mx-auto grid max-w-[1180px] gap-10 overflow-hidden rounded-[28px] px-6 py-14 text-white md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:rounded-[36px] md:px-12">
        <div className="text-center md:text-left">
          <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-[#7C9BFF]">New · Crate as an app</p>
          <h2 id="install-title" className="mt-3 text-[clamp(30px,3.6vw,46px)] font-semibold leading-[1.04] tracking-[-0.035em] text-balance">
            Double-click a file. <span className="text-[#7C9BFF]">Crate opens it.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-[46ch] text-[16px] leading-[1.55] text-white/70 md:mx-0">
            Install Crate once and it becomes the app your Excel, Word, PDF, PowerPoint and Markdown files open in. No Excel, Word and Preview running side by side.
          </p>
          <div className="mt-8">
            <InstallApp />
          </div>
          <p className="mt-4 text-[12.5px] text-white/45">Works in Chrome and Edge on Mac, Windows and Chromebook. Phone apps come later.</p>
        </div>
        <ol className="grid gap-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4 rounded-[18px] border border-white/[0.08] bg-white/[0.04] p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-white/[0.08] text-[#7C9BFF]">
                <s.icon size={19} aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] font-semibold">
                  <span className="mr-2 text-white/40">{i + 1}</span>
                  {s.title}
                </span>
                <span className="mt-1 block text-[14px] leading-[1.5] text-white/65">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
