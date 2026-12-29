"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import { ArrowUpRight, CalendarClock, Check, CircleAlert, FileText, IndianRupee, Play, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ASKED, factOf, FACTS, paperOf, type Fact, type PaperId } from "@/lib/example-board";
import { FlatScene } from "./flat-scene";

/* A working board on the website's first screen. Ask one of three questions, press a source and its
 * paper opens at that line; the cards can be moved. Left alone it goes through the sources itself. */

const KIND: Record<Fact["kind"], { Icon: LucideIcon; tone: string }> = {
  amount: { Icon: IndianRupee, tone: "text-[#8FE3B0]" },
  date: { Icon: CalendarClock, tone: "text-[#FFD08A]" },
  risk: { Icon: CircleAlert, tone: "text-[#FF9C93]" },
  fact: { Icon: FileText, tone: "text-[#A9BCFF]" },
};

const BOARD = { w: 740, h: 560 };
const CARD = { w: 172, h: 74 };
const FRAMES: { paper: PaperId; x: number; y: number; w: number; h: number }[] = [
  { paper: "agreement", x: 20, y: 18, w: 384, h: 208 },
  { paper: "plumber", x: 424, y: 18, w: 296, h: 122 },
  { paper: "power", x: 424, y: 156, w: 296, h: 122 },
  { paper: "video", x: 20, y: 246, w: 384, h: 122 },
];
const START: Record<string, { x: number; y: number }> = {
  deposit: { x: 32, y: 54 },
  rent: { x: 220, y: 54 },
  notice: { x: 32, y: 140 },
  repairs: { x: 220, y: 140 },
  plumber: { x: 536, y: 54 },
  power: { x: 536, y: 192 },
  leak: { x: 220, y: 282 },
};
const ANSWER = { x: 176, y: 402, w: 420, h: 136 };
const STEP_MS = 2600;

export function BoardDemo() {
  const [asked, setAsked] = useState(0);
  const [open, setOpen] = useState(ASKED[0]!.from[0]!);
  const [at, setAt] = useState(START);
  const [mine, setMine] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; k: number; moved: boolean } | null>(null);
  const { from, a, sum } = ASKED[asked]!;

  useEffect(() => {
    if (mine || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let on = false;
    const io = new IntersectionObserver(([e]) => (on = !!e?.isIntersecting), { threshold: 0.3 });
    if (root.current) io.observe(root.current);
    let n = 0;
    const t = setInterval(() => {
      if (!on) return;
      n++;
      // Every source of an answer, then the next question.
      let q = 0;
      let i = n % ASKED.reduce((s, x) => s + x.from.length, 0);
      while (i >= ASKED[q]!.from.length) i -= ASKED[q++]!.from.length;
      setAsked(q);
      setOpen(ASKED[q]!.from[i]!);
    }, STEP_MS);
    return () => {
      clearInterval(t);
      io.disconnect();
    };
  }, [mine]);

  const ask = (i: number) => {
    setMine(true);
    setAsked(i);
    setOpen(ASKED[i]!.from[0]!);
  };
  const press = (id: string) => {
    setMine(true);
    setOpen(id);
  };
  const down = (e: RPointerEvent<HTMLButtonElement>, id: string) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const box = e.currentTarget.offsetParent!.getBoundingClientRect();
    drag.current = { id, sx: e.clientX, sy: e.clientY, ox: at[id]!.x, oy: at[id]!.y, k: box.width / BOARD.w, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [(e.clientX - d.sx) / d.k, (e.clientY - d.sy) / d.k];
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    setMine(true);
    setAt((p) => ({ ...p, [d.id]: { x: Math.min(BOARD.w - CARD.w - 6, Math.max(6, d.ox + dx)), y: Math.min(BOARD.h - CARD.h - 6, Math.max(6, d.oy + dy)) } }));
  };

  return (
    <div ref={root} role="group" aria-label="An example board you can use" className="overflow-hidden rounded-[20px] bg-[#07080D] text-left text-white">
      <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2.5 [scrollbar-width:none] max-md:overflow-x-auto sm:px-4">
        <span aria-hidden className="mr-2 flex gap-1.5 max-md:hidden">
          <i className="size-2.5 rounded-full bg-[#FF5F57]" />
          <i className="size-2.5 rounded-full bg-[#FEBC2E]" />
          <i className="size-2.5 rounded-full bg-[#28C840]" />
        </span>
        <span className="text-[13px] font-medium text-white/90 max-md:sr-only">Ask the board</span>
        {ASKED.map((x, i) => (
          <button
            key={x.q}
            type="button"
            aria-pressed={i === asked}
            onClick={() => ask(i)}
            className={cx("min-h-8 shrink-0 rounded-full border px-3 text-[13px] outline-none transition-colors focus-visible:shadow-focus pointer-coarse:min-h-10", i === asked ? "border-white bg-white font-medium text-[#0A0A0A]" : "border-white/15 text-white/75 hover:border-white/40 hover:text-white")}
          >
            {x.q}
          </button>
        ))}
        <span className="ml-auto text-[12px] text-white/55 max-lg:hidden">Made-up papers, answers written ahead</span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
        {/* The board. On a phone the cards become a plain list under the answer. */}
        <div className="relative max-md:hidden" style={{ aspectRatio: `${BOARD.w} / ${BOARD.h}`, containerType: "inline-size" }}>
          <div className="absolute left-0 top-0 origin-top-left bg-[radial-gradient(rgb(255_255_255/0.09)_1px,transparent_1px)] [background-size:20px_20px]" style={{ width: BOARD.w, height: BOARD.h, scale: `calc(100cqw / ${BOARD.w}px)` }}>
            {FRAMES.map((f) => {
              const p = paperOf(f.paper);
              return (
                <div key={f.paper} className="absolute rounded-[14px] border border-white/[0.09] bg-white/[0.03]" style={{ left: f.x, top: f.y, width: f.w, height: f.h }}>
                  <p className="flex items-center gap-1.5 px-3 pt-2.5 text-[11.5px] text-white/60">
                    <FileTypeIcon ext={p.ext} family={p.ext === "pdf" ? "pdf" : "media"} size={14} /> {p.file}
                  </p>
                  {f.paper === "video" ? (
                    <span className="absolute left-3 top-9 block h-[74px] w-[172px] overflow-hidden rounded-[8px]">
                      <FlatScene />
                      <span className="absolute inset-0 grid place-items-center bg-black/25">
                        <Play size={18} fill="currentColor" aria-hidden />
                      </span>
                    </span>
                  ) : f.w < 300 ? (
                    <span aria-hidden className="absolute left-3 top-9 block h-[74px] w-[88px] rounded-[6px] bg-white p-2">
                      <i className="block h-1.5 w-9 rounded-full bg-[#1f1f1f]/70" />
                      {[70, 54, 62, 40].map((w) => (
                        <i key={w} className="mt-1.5 block h-1 rounded-full bg-[#1f1f1f]/20" style={{ width: `${w}%` }} />
                      ))}
                    </span>
                  ) : null}
                </div>
              );
            })}
            <svg aria-hidden className="pointer-events-none absolute inset-0 z-[1]" width={BOARD.w} height={BOARD.h} fill="none">
              {from.map((id) => {
                const c = at[id]!;
                const place = [...from].sort((p, q) => at[p]!.x - at[q]!.x).indexOf(id);
                const x1 = ANSWER.x + (ANSWER.w * (place + 1)) / (from.length + 1);
                const [x2, y2] = [c.x + CARD.w / 2, c.y + CARD.h];
                const bend = Math.max(30, Math.abs(ANSWER.y - y2) / 2);
                return <path key={`${asked}-${id}`} className="cs-draw" pathLength={1} d={`M${x1} ${ANSWER.y} C${x1} ${ANSWER.y - bend} ${x2} ${y2 + bend} ${x2} ${y2}`} stroke={id === open ? "#8FA6FF" : "rgb(255 255 255 / 0.28)"} strokeWidth={id === open ? 2 : 1.5} />;
              })}
            </svg>
            {FACTS.map((f) => (
              <Card
                key={f.id}
                fact={f}
                n={from.indexOf(f.id) + 1}
                on={open === f.id}
                className="absolute z-[2] cursor-grab touch-manipulation active:cursor-grabbing"
                style={{ left: at[f.id]!.x, top: at[f.id]!.y, width: CARD.w, height: CARD.h }}
                onPointerDown={(e) => down(e, f.id)}
                onPointerMove={move}
                onPointerUp={() => setTimeout(() => (drag.current = null))}
                onClick={() => !drag.current?.moved && press(f.id)}
              />
            ))}
            <div className="absolute z-[2]" style={{ left: ANSWER.x, top: ANSWER.y, width: ANSWER.w, minHeight: ANSWER.h }}>
              <Answer key={asked} a={a} sum={sum} from={from} open={open} onPress={press} />
            </div>
          </div>
        </div>
        <div className="min-h-[168px] p-3 md:hidden">
          <Answer key={asked} a={a} sum={sum} from={from} open={open} onPress={press} />
        </div>

        <Source key={open} fact={factOf(open)} />

        <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] p-3 md:hidden">
          {FACTS.map((f) => (
            <Card key={f.id} fact={f} n={from.indexOf(f.id) + 1} on={open === f.id} className="min-h-[74px]" onClick={() => press(f.id)} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Card({ fact, n, on, className, ...rest }: { fact: Fact; n: number; on: boolean } & React.ComponentProps<"button">) {
  const { Icon, tone } = KIND[fact.kind];
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${fact.title}. ${fact.note}. Open where it says so`}
      className={cx("select-none rounded-[11px] border bg-[#161926] px-3 py-2.5 text-left outline-none transition-[border-color,background-color] focus-visible:shadow-focus", on ? "border-[#8FA6FF] bg-[#1D2340]" : n ? "border-white/35" : "border-white/[0.1] hover:border-white/30", className)}
      {...rest}
    >
      <span className="flex items-start gap-1.5 text-[13px] font-medium leading-[1.25] text-white">
        <Icon size={13} aria-hidden className={cx("mt-px shrink-0", tone)} />
        <span className="min-w-0">{fact.title}</span>
        {n ? <Num n={n} on={on} className="ml-auto" /> : null}
      </span>
      <span className="mt-1 block text-[12px] leading-[1.3] text-white/65">{fact.note}</span>
    </button>
  );
}

const Num = ({ n, on, className }: { n: number; on: boolean; className?: string }) => <span className={cx("grid size-[17px] shrink-0 place-items-center rounded-[5px] text-[10.5px] font-semibold", on ? "bg-white text-[#0A0A0A]" : "bg-[#3357F0] text-white", className)}>{n}</span>;

function Answer({ a, sum, from, open, onPress }: { a: (string | number)[]; sum: string | undefined; from: string[]; open: string; onPress: (id: string) => void }) {
  return (
    <div aria-live="polite" className="cs-fade rounded-[14px] border border-[#5B7CFF]/60 bg-[#10142A] p-4">
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-[#A9BCFF]">
        <Sparkles size={13} aria-hidden /> Answer
      </p>
      <p className="mt-1.5 text-[15px] leading-[1.5] text-white">
        {a.map((x, i) =>
          typeof x === "string" ? (
            <span key={i}>{x}</span>
          ) : (
            <button key={i} type="button" onClick={() => onPress(from[x - 1]!)} aria-label={`Source ${x}`} className="mx-1 inline-block rounded-[5px] align-[-3px] outline-none transition-transform hover:scale-110 focus-visible:shadow-focus">
              <Num n={x} on={open === from[x - 1]} />
            </button>
          ),
        )}
      </p>
      {sum ? <p className="mt-1.5 font-mono text-[11.5px] text-[#8FE3B0]">{sum}</p> : null}
    </div>
  );
}

function Source({ fact }: { fact: Fact }) {
  const p = paperOf(fact.paper);
  const page = fact.page ? p.pages[fact.page - 1]! : null;
  return (
    <section aria-label={`Where it says so: ${p.file}`} className="flex min-w-0 flex-col border-white/[0.08] bg-[#11131C] max-lg:border-t lg:border-l">
      <p className="flex items-center gap-2 border-b border-white/[0.08] px-4 py-2.5 text-[13px] text-white/85">
        <FileTypeIcon ext={p.ext} family={p.ext === "pdf" ? "pdf" : "media"} size={15} />
        <span className="min-w-0 truncate">{p.file}</span>
        <span className="ml-auto shrink-0 text-[12px] text-white/60">{page ? `Page ${fact.page} of ${p.pages.length}` : "0:12"}</span>
      </p>
      <div className="flex min-h-[380px] flex-1 items-start justify-center p-4 lg:p-5">
        {page ? (
          <div className="cs-fade w-full max-w-[420px] rounded-[8px] bg-white px-5 py-5 text-[#26262a] lg:min-h-[380px]">
            <p className="text-[16px] font-semibold tracking-[-0.01em]">{page.title}</p>
            {page.lines.map((l) => {
              const i = fact.quote ? l.indexOf(fact.quote) : -1;
              return (
                <p key={l} className="mt-3 text-[13px] leading-[1.6] text-[#4a4a50]">
                  {i < 0 ? (
                    l
                  ) : (
                    <>
                      {l.slice(0, i)}
                      <mark className="site-found rounded-[2px] text-[#17171a]">{fact.quote}</mark>
                      {l.slice(i + fact.quote!.length)}
                    </>
                  )}
                </p>
              );
            })}
          </div>
        ) : (
          <div className="cs-fade w-full max-w-[420px]">
            <div className="aspect-video overflow-hidden rounded-[8px]">
              <FlatScene marked />
            </div>
            <div className="mt-3 flex items-center gap-2.5 text-[12px] text-white/70">
              <Play size={13} fill="currentColor" aria-hidden />
              <span className="relative h-1 flex-1 rounded-full bg-white/15">
                <span className="absolute inset-y-0 left-0 w-3/5 rounded-full bg-[#8FA6FF]" />
                <span className="absolute left-3/5 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
              </span>
              0:12 / 0:20
            </div>
            <p className="mt-3 rounded-[8px] bg-white/[0.06] px-3 py-2 text-[13px] text-white/85">
              <span className="font-medium text-white">0:12</span> Water under the kitchen sink. The pipe drips when the tap is on.
            </p>
          </div>
        )}
      </div>
      <p className="flex items-center gap-1.5 border-t border-white/[0.08] px-4 py-2.5 text-[12.5px] text-white/70">
        <Check size={13} aria-hidden className="text-[#8FE3B0]" /> Found in the file
        <Link href="/app/?example" className="ml-auto inline-flex min-h-6 items-center gap-1 rounded-xs font-medium text-white outline-none hover:underline focus-visible:shadow-focus">
          Open this board in Crate <ArrowUpRight size={13} aria-hidden />
        </Link>
      </p>
    </section>
  );
}
