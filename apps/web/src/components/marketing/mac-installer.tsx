"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { ArrowDownToLine, ArrowRight, Check, FolderInput, MousePointerClick, RotateCcw, ShieldCheck } from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CrateFill } from "@/components/crate-fill";
import { MAC_DOWNLOAD, MAC_FILE, MAC_SIZE } from "@/lib/mac-app";

const STEPS = [
  { icon: ArrowDownToLine, title: "Download", body: "Click Download for Mac, then open the file from your Downloads folder." },
  { icon: FolderInput, title: "Drag it across", body: "A window opens with the crate in it. Drag the crate onto the Applications folder." },
  { icon: ShieldCheck, title: "Allow it once", body: "Open Crate from Applications. macOS stops it the first time: click Done, open System Settings → Privacy & Security, scroll down and click Open Anyway. It asks for your Mac password." },
  { icon: MousePointerClick, title: "Make it your opener", body: "In Crate, go to Settings → Formats and click Use Crate for all documents. Your files now open with a double-click." },
] as const;

const FILES: { ext: string; family: FileFamily; name: string }[] = [
  { ext: "xlsx", family: "sheet", name: "Budget.xlsx" },
  { ext: "docx", family: "doc", name: "Letter.docx" },
  { ext: "pdf", family: "pdf", name: "Lease.pdf" },
  { ext: "pptx", family: "slide", name: "Pitch.pptx" },
];

/** A working model of installing Crate on a Mac: every step can be done here, by mouse, touch or keyboard. */
export function MacInstaller() {
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(0); // steps finished, for the ticks and the crate's level
  const finish = (n: number, next = true) => {
    setDone((d) => Math.max(d, n + 1));
    if (next && n + 1 < STEPS.length) setStep(n + 1);
  };
  const restart = () => {
    setDone(0);
    setStep(0);
  };
  return (
    <div className="grid gap-6 px-4 pb-8 md:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] md:px-12 md:pb-14">
      <ol className="grid content-start gap-2">
        {STEPS.map((s, i) => {
          const on = i === step;
          const ok = i < done;
          return (
            <li key={s.title}>
              <button
                type="button"
                aria-current={on ? "step" : undefined}
                onClick={() => setStep(i)}
                className={cx("flex w-full gap-4 rounded-[18px] border p-4 text-left outline-none transition-colors duration-200 focus-visible:shadow-focus", on ? "border-[#7C9BFF]/45 bg-[#2747D9]/25" : "border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]")}
              >
                <span className={cx("grid size-10 shrink-0 place-items-center rounded-[12px] transition-colors", ok ? "bg-[#22A55B] text-white" : on ? "bg-[#4D6BFF] text-white" : "bg-white/[0.08] text-[#9DB0FF]")}>
                  {ok ? <Check key="ok" size={19} strokeWidth={2.6} aria-hidden className="crate-mac-pop" /> : <s.icon size={19} aria-hidden />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-white">
                    <span className="mr-2 text-white/45">{i + 1}</span>
                    {s.title}
                    {ok ? <span className="sr-only"> (done)</span> : null}
                  </span>
                  <span className="mt-1 block text-[14px] leading-[1.5] text-white/65">{s.body}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="relative grid min-h-[420px] place-items-center overflow-hidden rounded-[22px] border border-white/10 bg-[radial-gradient(90%_80%_at_50%_0%,#4D6BFF_0%,#2747D9_48%,#1A2FA0_100%)] p-5">
        <div aria-hidden className="absolute inset-0 opacity-60 [background-image:linear-gradient(#ffffff14_1px,transparent_1px),linear-gradient(90deg,#ffffff14_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_70%_70%_at_50%_45%,#000,transparent)]" />
        <div key={step} className="crate-mac-pop relative w-full max-w-[460px]">
          {step === 0 ? <DownloadScene onNext={() => finish(0)} /> : step === 1 ? <DragScene onDone={() => finish(1, false)} onNext={() => finish(1)} /> : step === 2 ? <AllowScene onNext={() => finish(2)} /> : <OpenScene finished={done === STEPS.length} onDone={() => finish(3)} onRestart={restart} />}
        </div>
      </div>
    </div>
  );
}

/** A small Mac window. */
function Pane({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className="overflow-hidden rounded-[14px] bg-white text-[#0A0A0A] shadow-[0_30px_70px_-20px_rgb(0_0_40/0.6)]">
      <div className="flex h-9 items-center gap-1.5 border-b border-black/[0.07] bg-[#F4F4F6] px-3">
        {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
          <i key={c} aria-hidden className="size-2.5 rounded-full" style={{ background: c }} />
        ))}
        <span className="mx-auto pr-10 text-[12.5px] font-medium text-[#404040]">{title}</span>
      </div>
      <div className={className}>{children}</div>
    </div>
  );
}

const blue = "inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] bg-[#2747D9] px-4 text-[13.5px] font-medium text-white outline-none hover:bg-[#3657F0] focus-visible:shadow-focus";
const grey = "inline-flex h-9 items-center justify-center rounded-[9px] bg-[#ECECEF] px-4 text-[13.5px] font-medium text-[#0A0A0A] outline-none hover:bg-[#E0E0E5] focus-visible:shadow-focus";

function DownloadScene({ onNext }: { onNext: () => void }) {
  return (
    <Pane title="Downloads" className="p-6 text-center">
      <CrateFill size={92} />
      <p className="mt-4 truncate font-mono text-[12.5px] text-[#404040]">{MAC_FILE}</p>
      <div aria-hidden className="mx-auto mt-3 h-2 max-w-[260px] overflow-hidden rounded-full bg-[#E6E9F8]">
        <div className="crate-mac-bar h-full rounded-full bg-[#2747D9]" />
      </div>
      <p className="mt-2 text-[12.5px] text-[#525252]">{MAC_SIZE}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <a href={MAC_DOWNLOAD} className={grey}>
          Download the real one
        </a>
        <button type="button" onClick={onNext} className={cx(blue, "crate-mac-nudge")}>
          Open it <ArrowRight size={14} aria-hidden />
        </button>
      </div>
    </Pane>
  );
}

/** Drag the crate onto the folder; a click or Enter on the crate moves it there too. */
function DragScene({ onDone, onNext }: { onDone: () => void; onNext: () => void }) {
  const [state, setState] = useState<"idle" | "dragging" | "over" | "in">("idle");
  const crate = useRef<HTMLButtonElement>(null);
  const folder = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const overFolder = (e: PointerEvent) => {
    const r = folder.current?.getBoundingClientRect();
    return !!r && e.clientX > r.left - 16 && e.clientX < r.right + 16 && e.clientY > r.top - 16 && e.clientY < r.bottom + 16;
  };
  const put = (x: number, y: number, glide: boolean) => {
    const el = crate.current;
    if (!el) return;
    el.style.transition = glide ? "transform 420ms cubic-bezier(.3,1.2,.4,1), opacity 300ms 180ms" : "none";
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  const drop = () => {
    const a = crate.current?.getBoundingClientRect();
    const b = folder.current?.getBoundingClientRect();
    if (a && b) {
      const now = new DOMMatrix(getComputedStyle(crate.current!).transform);
      put(now.e + b.left + b.width / 2 - (a.left + a.width / 2), now.f + b.top + b.height / 2 - (a.top + a.height / 2), true);
    }
    setState("in");
    onDone();
  };
  const up = (e: PointerEvent) => {
    const s = start.current;
    if (!s) return;
    if (s.moved && overFolder(e)) drop();
    else if (s.moved) {
      put(0, 0, true);
      setState("idle");
    }
  };
  const inside = state === "in";
  return (
    <Pane title="Crate" className="px-5 pb-6 pt-8">
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center">
        <div className="text-center">
          <button
            ref={crate}
            type="button"
            disabled={inside}
            aria-label="Crate. Drag it to Applications, or press to move it there"
            onPointerDown={(e) => {
              if (e.button !== 0 || inside) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = { x: e.clientX, y: e.clientY, moved: false };
            }}
            onPointerMove={(e) => {
              const s = start.current;
              if (!s || inside) return;
              const dx = e.clientX - s.x;
              const dy = e.clientY - s.y;
              if (!s.moved && Math.hypot(dx, dy) < 5) return;
              s.moved = true;
              put(dx, dy, false);
              setState(overFolder(e) ? "over" : "dragging");
            }}
            onPointerUp={up}
            onPointerCancel={() => {
              start.current = null;
              if (!inside) put(0, 0, true);
            }}
            onClick={() => {
              const dragged = start.current?.moved;
              start.current = null;
              if (!dragged && !inside) drop();
            }}
            className={cx("relative z-10 inline-grid size-[92px] touch-none select-none place-items-center rounded-[22px] bg-[linear-gradient(160deg,#FFFFFF,#E9EDFF)] shadow-[0_10px_24px_rgb(16_24_64/0.18),inset_0_0_0_1px_rgb(0_0_0/0.06)] outline-none focus-visible:shadow-focus", inside ? "opacity-0" : "cursor-grab active:cursor-grabbing")}
          >
            <svg aria-hidden viewBox="2 2 16 16" width={58} height={58}>
              <path d="M3 6.5 10 3l7 3.5L10 10Z" fill="#E3E8FC" />
              <path d="M3 6.5 10 10v7l-7-3.5Z" fill="#3F5FF0" />
              <path d="M17 6.5 10 10v7l7-3.5Z" fill="#2747D9" />
              <path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5ZM3 6.5 10 10l7-3.5M10 10v7" fill="none" stroke="#0A0A0A" strokeWidth={0.8} strokeLinejoin="round" />
            </svg>
          </button>
          <p className={cx("mt-2 text-[13px] font-medium transition-opacity", inside && "opacity-0")}>Crate</p>
        </div>
        <span aria-hidden className={cx("text-[#2747D9]", state === "idle" ? "crate-mac-hint" : "opacity-0")}>
          <ArrowRight size={34} strokeWidth={2.4} />
        </span>
        <div className="text-center">
          <div ref={folder} className={cx("inline-grid size-[92px] place-items-center transition-transform duration-200", state === "over" && "scale-[1.16]")}>
            <svg aria-hidden viewBox="0 0 64 52" width={88} height={72}>
              <path d="M4 8a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v5H4Z" fill="#5B9BEA" />
              <path d="M4 16h56v28a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z" fill="#7DB6F7" />
              {inside ? (
                <g className="crate-mac-pop" style={{ transformOrigin: "32px 32px" }}>
                  <path d="M22 28 32 23l10 5v10l-10 5-10-5Z" fill="#2747D9" />
                  <path d="M22 28 32 33l10-5M32 33v10" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
                </g>
              ) : (
                <path d="m25 40 7-15 7 15M27.5 35h9" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
              )}
            </svg>
          </div>
          <p className="mt-2 text-[13px] font-medium">Applications</p>
        </div>
      </div>
      <div className="mt-6 flex min-h-9 items-center justify-center gap-3 text-[13.5px] text-[#525252]" role="status">
        {inside ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
              <Check size={15} strokeWidth={2.6} aria-hidden /> Crate is in Applications
            </span>
            <button type="button" onClick={onNext} className={blue}>
              Open Crate
            </button>
          </>
        ) : state === "over" ? (
          "Let go"
        ) : (
          "Drag the crate onto the folder"
        )}
      </div>
    </Pane>
  );
}

function AllowScene({ onNext }: { onNext: () => void }) {
  const [settings, setSettings] = useState(false);
  if (!settings)
    return (
      <div className="mx-auto max-w-[290px] rounded-[18px] bg-[#F7F7F9] p-5 text-center text-[#0A0A0A] shadow-[0_30px_70px_-20px_rgb(0_0_40/0.6)]">
        <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-[15px] bg-[#FFCC00] text-[30px] font-bold leading-none text-white">!</span>
        <p className="mt-3 text-[15px] font-semibold">“Crate” Not Opened</p>
        <p className="mt-1.5 text-[12.5px] leading-[1.45] text-[#404040]">macOS says it can&apos;t check this app. That&apos;s expected: Crate isn&apos;t in Apple&apos;s paid developer programme yet.</p>
        <div className="mt-4 grid gap-2">
          <button type="button" onClick={() => setSettings(true)} className={cx(blue, "crate-mac-nudge")}>
            Done
          </button>
          <span aria-hidden className={cx(grey, "pointer-events-none opacity-60")}>
            Move to Trash
          </span>
        </div>
      </div>
    );
  return (
    <div className="crate-mac-pop">
      <Pane title="Privacy & Security" className="p-5">
        <p className="text-[13px] font-semibold text-[#525252]">Security</p>
        <div className="mt-2 rounded-[12px] border border-black/[0.08] bg-[#FAFAFB] p-4">
          <p className="text-[13.5px] leading-[1.5]">“Crate” was blocked to protect your Mac.</p>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={onNext} className={cx(blue, "crate-mac-nudge")}>
              Open Anyway
            </button>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] leading-[1.5] text-[#525252]">Your Mac asks for your password, then opens Crate. After this it opens normally.</p>
      </Pane>
    </div>
  );
}

function OpenScene({ finished, onDone, onRestart }: { finished: boolean; onDone: () => void; onRestart: () => void }) {
  if (finished)
    return (
      <div className="crate-mac-pop text-center text-white" role="status">
        <CrateFill size={130} onBlue />
        <p className="mt-5 text-[24px] font-semibold tracking-[-0.03em]">That&apos;s the whole install</p>
        <p className="mt-1 text-[15px] text-white/75">Now do it for real, with the same four steps.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <a href={MAC_DOWNLOAD} className="inline-flex h-10 items-center gap-2 rounded-[11px] bg-white px-4 text-[14px] font-medium text-[#0A0A0A] outline-none hover:bg-[#EEF1FF] focus-visible:shadow-focus">
            <ArrowDownToLine size={15} aria-hidden /> Download for Mac
          </a>
          <button type="button" onClick={onRestart} className="inline-flex h-10 items-center gap-2 rounded-[11px] border border-white/25 px-4 text-[14px] font-medium text-white outline-none hover:bg-white/10 focus-visible:shadow-focus">
            <RotateCcw size={14} aria-hidden /> Play again
          </button>
        </div>
      </div>
    );
  return (
    <Pane title="Desktop" className="p-6 text-center">
      <p className="text-[13.5px] text-[#525252]">Double-click any file. Here, one click will do.</p>
      <div className="mt-5 grid grid-cols-4 gap-1">
        {FILES.map((f, i) => (
          <button key={f.ext} type="button" onClick={onDone} aria-label={`Open ${f.name} in Crate`} className="crate-mac-pop grid justify-items-center gap-2 rounded-[12px] px-1 py-3 outline-none hover:bg-[#EEF1FF] focus-visible:shadow-focus" style={{ animationDelay: `${i * 80}ms` }}>
            <FileTypeIcon ext={f.ext} family={f.family} size={58} />
            <span className="max-w-full truncate text-[12px]">{f.name}</span>
          </button>
        ))}
      </div>
    </Pane>
  );
}
