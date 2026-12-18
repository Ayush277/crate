"use client";

import { ArrowDownToLine, Check, MousePointerClick, MonitorDown, MousePointer2 } from "lucide-react";
import { useEffect, useState } from "react";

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

/**
 * The website's Install button. Chrome and Edge offer to install Crate as an app (the boot script keeps
 * that offer); once installed, files can be opened with Crate from Finder or File Explorer. Other
 * browsers can't install it, so the button says where it works instead.
 */
export function InstallApp() {
  const [state, setState] = useState<State>("checking");
  const [note, setNote] = useState<string | null>(null);
  const [pop, setPop] = useState(0);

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

  const click = async () => {
    setPop((n) => n + 1);
    const w = window as W;
    if (state === "installed") {
      setNote("Crate is installed. Right-click any file, choose Open with, then Crate.");
      return;
    }
    const offer = w.__crateInstall;
    if (!offer) {
      setNote("Open this page in Chrome or Edge on a Mac, Windows PC or Chromebook to install Crate.");
      return;
    }
    await offer.prompt();
    const { outcome } = await offer.userChoice;
    w.__crateInstall = null;
    if (outcome === "accepted") {
      remember(true);
      setState("installed");
      setNote(null);
    } else setState("unsupported");
  };

  const done = state === "installed";
  return (
    <div className="flex flex-col items-center gap-3 md:items-start">
      <button type="button" onClick={click} data-state={state} className="crate-install group" aria-describedby={note ? "crate-install-note" : undefined}>
        <span className="crate-install-glow" aria-hidden />
        <span className="crate-install-shine" aria-hidden />
        {pop ? <span key={pop} className="crate-install-ring" aria-hidden /> : null}
        <span className="crate-install-tile" aria-hidden>
          {done ? <Check size={18} strokeWidth={2.6} /> : <ArrowDownToLine size={18} strokeWidth={2.4} className="crate-install-arrow" />}
        </span>
        <span className="flex flex-col items-start leading-tight">
          <span className="text-[16px] font-semibold tracking-[-0.01em]">{done ? "Crate is installed" : "Install Crate"}</span>
          <span className="text-[12.5px] font-normal text-white/65">{done ? "Open any file with Crate" : "Free · opens your files with a double-click"}</span>
        </span>
      </button>
      {note ? (
        <p id="crate-install-note" role="status" className="max-w-[40ch] text-center text-[13px] leading-[1.45] text-[#525252] md:text-left">
          {note}
        </p>
      ) : null}
    </div>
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
