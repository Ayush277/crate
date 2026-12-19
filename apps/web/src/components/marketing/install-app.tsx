"use client";

import { ArrowDownToLine, ArrowRight, Check, Info, MousePointerClick, MonitorDown, MousePointer2, Undo2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CrateFill } from "@/components/crate-fill";
import { CrateScene } from "@/components/crate-scene";
import { MacDownload } from "./mac-download";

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
type State = "checking" | "ready" | "installed" | "no-offer";

function readInstalled() {
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Chrome, Edge, Comet, Brave and others share one engine that can install Crate. Some (Comet 158) don't
 * send an install offer (or only send it later), so a missing offer doesn't mean "can't".
 */
function chromium() {
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  return brands?.some((b) => b.brand === "Chromium") ?? /Chrome\//.test(navigator.userAgent);
}

function standalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches ?? false;
}

/** Install state, and an install() that shows the browser's own install window when it can. */
function useInstall() {
  const [state, setState] = useState<State>("checking");

  useEffect(() => {
    const w = window as W;
    const sync = () => {
      if (w.__crateInstall) {
        remember(false);
        setState("ready");
      } else if (standalone() || readInstalled()) setState("installed");
      else setState("no-offer");
    };
    const installed = () => {
      w.__crateInstall = null;
      remember(true);
      setState("installed");
    };
    // Browsers send their install offer a moment after load; until then the button waits.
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
    if (offer) {
      await offer.prompt();
      const { outcome } = await offer.userChoice;
      w.__crateInstall = null;
      if (outcome !== "accepted") {
        setState("no-offer");
        return "dismissed";
      }
      remember(true);
      setState("installed");
      return "installed";
    }
    // Don't call navigator.install() here: in Comet 158 it closes the whole browser, and Comet can't
    // be told apart from Chrome.
    return chromium() ? "menu" : "unsupported";
  };

  return { state, install };
}

type Outcome = "installed" | "already" | "dismissed" | "menu" | "unsupported";

/**
 * The website's Install button. Chrome and Edge offer to install Crate as an app (the boot script
 * keeps that offer); clicking shows their install window, then a guide: making Crate the opener, what
 * not to do, and how to undo it. Without an offer the guide shows where the browser's menu has it. `compact` is the header's version.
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
  already: { title: "Crate is already installed", body: "Here's how to open your files with it, and how to undo it. Removed it since? Use Install in your browser's menu to add it again." },
  dismissed: { title: "Crate wasn't installed", body: "The install window was closed. Click Install again whenever you like; here's what happens after." },
  menu: { title: "Install Crate from your browser's menu", body: "Your browser didn't offer its install window. Look for it in the menu instead." },
  unsupported: { title: "Open Crate in Chrome or Edge", body: "This browser can't install Crate. Open cratefiles.vercel.app in Chrome or Edge on a computer, then click Install." },
};

const MENU_STEPS = [
  "Open the browser's menu at the top right of the window. In Comet it's the small ⌄ arrow beside your profile picture; in Chrome it's ⋮, in Edge it's ⋯.",
  "Choose Install page as app. In Chrome it's under Cast, save, and share; in Edge it's under Apps. Not there? Some browsers, Comet among them, may not offer it: open Crate in Chrome or Edge instead.",
  "Click Install. If Crate is already installed, the menu offers to open it instead.",
];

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
    "Remove Crate: open Crate, click ⋮ at the top right of its window, then Uninstall Crate. Your library stays in your browser unless you also clear its data.",
  ],
  windows: [
    "Stop opening a type with Crate: right-click a file → Open with → Choose another app → pick Excel or another app → Always.",
    "Remove Crate: open Crate, click ⋮ at the top right of its window, then Uninstall Crate. Or Settings → Apps → Crate → Uninstall.",
  ],
};

const DONT = [
  "Don't expect edits to go back into the original file on your computer. Opening a file adds it to Crate's library; save your changes back with Download.",
  "Install from Chrome or Edge. Safari and Firefox can't open files with Crate.",
  "Don't clear your browser's site data for Crate unless you mean to: that empties your Crate library on this computer.",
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
  return createPortal(
    <div data-lenis-prevent className="crate-guide crate-scrim crate-scrim-solid fixed inset-0 z-[1000] overflow-y-auto overscroll-contain p-4" onClick={onClose}>
      <div className="relative grid min-h-full place-items-center">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="crate-guide-title"
          onClick={(e) => e.stopPropagation()}
          className="crate-guide-card relative my-8 w-full max-w-[600px] overflow-hidden rounded-[24px] border border-black/[0.06] bg-white text-left text-[#0A0A0A] shadow-[0_1px_0_rgb(0_0_0/0.04),0_24px_70px_rgb(16_24_64/0.14)]"
        >
          <div className="relative border-b border-black/[0.06] bg-[linear-gradient(180deg,#F4F6FF,#FFFFFF)] px-6 pb-6 pt-7 text-center md:px-8">
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid size-8 place-items-center rounded-full text-[#6B6B6B] outline-none hover:bg-black/[0.05] hover:text-[#0A0A0A] focus-visible:shadow-focus">
              <X size={17} />
            </button>
            <CrateFill size={104} word />
            <h2 id="crate-guide-title" className="mt-4 text-[22px] font-semibold leading-tight tracking-[-0.025em]">{head.title}</h2>
            <p className="mx-auto mt-1.5 max-w-[46ch] text-[14.5px] leading-[1.55] text-[#525252]">{head.body}</p>
          </div>

          <div className="px-6 pb-6 pt-5 md:px-8">
            {outcome === "menu" ? (
              <div className="mb-5">
                <GuideBlock icon={<MonitorDown size={15} />} title="Install it" tone="blue">
                  <Steps steps={MENU_STEPS} />
                </GuideBlock>
              </div>
            ) : null}
            <div className="inline-flex rounded-[11px] border border-black/[0.06] bg-[#F5F5F5] p-1" role="tablist" aria-label="Your computer">
              {(["mac", "windows"] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  role="tab"
                  aria-selected={os === o}
                  onClick={() => setOs(o)}
                  className={`rounded-[8px] px-4 py-1.5 text-[13px] font-medium outline-none transition-colors focus-visible:shadow-focus ${os === o ? "bg-white text-[#0A0A0A] shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-[#6B6B6B] hover:text-[#0A0A0A]"}`}
                >
                  {o === "mac" ? "Mac" : "Windows"}
                </button>
              ))}
            </div>

            <GuideBlock icon={<MousePointerClick size={15} />} title="Make Crate open your files" tone="blue">
              <Steps steps={DEFAULT_STEPS[os]} />
              <p className="mt-3 text-[#6B6B6B]">Then double-click any of those files: the crate splash plays and the file opens in its own tab.</p>
            </GuideBlock>

            <GuideBlock icon={<Info size={15} />} title="Good to know" tone="amber">
              <ul className="grid gap-2">
                {DONT.map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-[#D97706]" aria-hidden />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </GuideBlock>

            <GuideBlock icon={<Undo2 size={15} />} title="Change your mind" tone="grey">
              <ul className="grid gap-2">
                {UNDO[os].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-[#8A8A8A]" aria-hidden />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </GuideBlock>

            <button type="button" onClick={onClose} className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-[12px] bg-[#2747D9] text-[15px] font-semibold text-white shadow-[0_6px_16px_rgb(39_71_217/0.25)] outline-none hover:bg-[#3657F0] focus-visible:shadow-focus">
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="grid gap-2.5">
      {steps.map((t, i) => (
        <li key={t} className="flex gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#EEF1FD] text-[12px] font-semibold text-[#2747D9]">{i + 1}</span>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );
}

function GuideBlock({ icon, title, tone, children }: { icon: ReactNode; title: string; tone: "blue" | "amber" | "grey"; children: ReactNode }) {
  const colour = tone === "blue" ? "text-[#2747D9]" : tone === "amber" ? "text-[#B45309]" : "text-[#6B6B6B]";
  return (
    <section className="mt-4 rounded-[16px] border border-black/[0.06] bg-[#FAFAFA] p-5 text-[14px] leading-[1.55] text-[#404040]">
      <h3 className={`mb-3 flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-[0.08em] ${colour}`}>
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

const STEPS = [
  { icon: MonitorDown, title: "Install Crate", body: "Download it for your Mac, or install it from Chrome or Edge. It gets its own window and icon." },
  { icon: MousePointerClick, title: "Make it the opener", body: "In the Mac app it's one button in Settings. In the browser version, right-click a file, choose Open with, then Crate." },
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
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4 md:justify-start">
            <MacDownload />
            <Link href="/download/#install" className="group inline-flex items-center gap-1.5 rounded-sm text-[14px] font-medium text-white/80 outline-none hover:text-white focus-visible:shadow-focus">
              How to install it <ArrowRight size={14} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <p className="mt-4 text-[12.5px] text-white/60">Windows, Chromebook or an Intel Mac? Install it from Chrome or Edge instead:</p>
          <div className="mt-3">
            <InstallApp compact />
          </div>
        </div>
        <div>
        <div className="mb-6 grid place-items-center pt-2">
          <CrateScene size={116} onBlue />
        </div>
        <ol className="grid gap-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4 rounded-[18px] border border-white/[0.08] bg-white/[0.04] p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-white/[0.08] text-[#7C9BFF]">
                <s.icon size={19} aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] font-semibold">
                  <span className="mr-2 text-white/55">{i + 1}</span>
                  {s.title}
                </span>
                <span className="mt-1 block text-[14px] leading-[1.5] text-white/65">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
        </div>
      </div>
    </section>
  );
}
