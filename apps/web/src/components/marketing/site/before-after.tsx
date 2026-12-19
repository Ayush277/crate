"use client";

import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { MoveHorizontal } from "lucide-react";
import { useRef, useState } from "react";

/**
 * Drag the handle to compare a usual day of files (an app per kind of file, windows everywhere)
 * with the same files in Crate. Keyboard and screen readers use the slider underneath.
 */

const APPS = [
  { name: "PDF reader", file: "Lease agreement.pdf", x: 4, y: 8, w: 38, r: -2 },
  { name: "Office suite", file: "Budget 2026.xlsx", x: 30, y: 4, w: 42, r: 1.5 },
  { name: "Notes app", file: "Trip ideas", x: 58, y: 14, w: 36, r: 3 },
  { name: "Whiteboard", file: "Launch board", x: 8, y: 44, w: 36, r: 2 },
  { name: "Calendar", file: "This week", x: 40, y: 38, w: 34, r: -3 },
  { name: "Voice recorder", file: "Standup.m4a", x: 64, y: 50, w: 32, r: -1 },
  { name: "AI chat", file: "Where's the deposit clause?", x: 22, y: 66, w: 44, r: 1 },
];

export function BeforeAfter() {
  const [pos, setPos] = useState(52);
  const box = useRef<HTMLDivElement>(null);
  const drag = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setPos(Math.min(96, Math.max(4, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={box}
      className="relative h-[520px] cursor-ew-resize select-none overflow-hidden bg-[#0A0B0E] max-md:h-[440px]"
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        drag(e.clientX);
      }}
      onPointerMove={(e) => e.buttons === 1 && drag(e.clientX)}
    >
      {/* After: everything in one Crate window. */}
      <div aria-hidden className="absolute inset-0 grid place-items-center bg-[radial-gradient(70%_70%_at_70%_50%,rgb(39_71_217/0.28),transparent_70%)] p-8">
        <div className="w-[min(640px,92%)] overflow-hidden rounded-[14px] border border-white/[0.12] bg-[#0F1117] shadow-[0_30px_80px_-20px_rgb(39_71_217/0.6)]">
          <div className="flex h-9 items-center gap-2 border-b border-white/[0.07] px-3 text-[12px] text-white/70">
            <span className="font-medium text-white">Crate</span>
            <span className="ml-3 flex gap-1">
              {["Lease agreement.pdf", "Budget 2026.xlsx", "Launch board"].map((t, i) => (
                <span key={t} className={`rounded-t-[6px] px-2.5 py-1 ${i === 0 ? "bg-white/[0.07] text-white" : "text-white/55"}`}>
                  {t}
                </span>
              ))}
            </span>
          </div>
          <div className="grid grid-cols-[150px_1fr] text-[12px]">
            <ul className="space-y-1 border-r border-white/[0.07] p-3 text-white/55">
              {["Library", "Planner", "Canvas", "Meeting notes", "Ask your files"].map((p, i) => (
                <li key={p} className={i === 0 ? "rounded-[6px] bg-[#2747D9]/25 px-2 py-1 text-white" : "px-2 py-1"}>
                  {p}
                </li>
              ))}
            </ul>
            <ul className="grid grid-cols-3 gap-2 p-3">
              {[
                ["pdf", "pdf", "Lease"],
                ["xlsx", "sheet", "Budget"],
                ["docx", "doc", "Trip ideas"],
                ["pptx", "slide", "Pitch"],
                ["md", "doc", "Standup"],
                ["mp4", "media", "Demo"],
              ].map(([ext, fam, n]) => (
                <li key={n} className="flex items-center gap-2 rounded-[8px] border border-white/[0.07] bg-white/[0.02] p-2 text-white/80">
                  <FileTypeIcon ext={ext!} family={fam as FileFamily} size={18} />
                  {n}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <span className="absolute bottom-5 right-6 rounded-[6px] border border-[#4A66F0]/40 bg-[#2747D9]/20 px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#C9D2FF]">With Crate · one window</span>
      </div>
      {/* Before: a window per kind of file. */}
      <div aria-hidden className="absolute inset-0 bg-[#0D0D0F]" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <div className="absolute inset-0 opacity-[0.07] [background-image:repeating-linear-gradient(45deg,#fff_0_1px,transparent_1px_12px)]" />
        {APPS.map((a) => (
          <div key={a.name} className="absolute rounded-[10px] border border-white/10 bg-[#1A1A1D] shadow-[0_12px_30px_rgb(0_0_0/0.6)] grayscale" style={{ left: `${a.x}%`, top: `${a.y}%`, width: `${a.w}%`, transform: `rotate(${a.r}deg)` }}>
            <div className="flex h-7 items-center gap-1.5 border-b border-white/[0.06] px-2.5">
              <i className="size-2 rounded-full bg-white/20" />
              <i className="size-2 rounded-full bg-white/20" />
              <span className="ml-2 truncate text-[11px] text-white/55">{a.name}</span>
            </div>
            <p className="truncate px-3 py-3 text-[12px] text-white/55">{a.file}</p>
          </div>
        ))}
        <span className="absolute bottom-5 left-6 rounded-[6px] border border-white/15 bg-black/50 px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/60">Before · seven apps</span>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-white/70" style={{ left: `${pos}%` }}>
        <span className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#0B0C0E] shadow-xl">
          <MoveHorizontal size={18} />
        </span>
      </div>
      <input
        type="range"
        min={4}
        max={96}
        value={Math.round(pos)}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare seven separate apps with Crate"
        aria-valuetext={`${Math.round(pos)}% showing seven separate apps`}
        className="peer absolute inset-x-0 bottom-0 h-1 w-full cursor-pointer opacity-0 focus-visible:opacity-100"
      />
    </div>
  );
}
