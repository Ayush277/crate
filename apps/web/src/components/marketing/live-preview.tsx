"use client";

import { FileTypeIcon } from "@crate/ui";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, HardDrive, House, LayoutTemplate, Library, MessageSquareText, PanelLeft, Search, Star, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Wordmark } from "./../wordmark";

/* ---------------------------------------------------------------------------------------------
 * A working miniature of Crate for the landing page. Left alone, it plays itself: a cursor
 * selects cells, switches to a PDF and marks it up, then flips through slides. Move the mouse over
 * it and the demo stops so you can click the tabs, hover cells and open the note yourself.
 */

const BLUE = "#2747D9";
const TABS = ["Q3 vendor invoices.xlsx", "Lease agreement.pdf", "Board update.pptx", "Launch plan.docx", "Studio shoot.png", "pricing.json"] as const;
const TAB_KIND = [
  { ext: "xlsx", family: "sheet" },
  { ext: "pdf", family: "pdf" },
  { ext: "pptx", family: "slide" },
  { ext: "docx", family: "doc" },
  { ext: "png", family: "media" },
  { ext: "json", family: "code" },
] as const;
const PLACES = [
  { label: "Home", Icon: House },
  { label: "Recent", Icon: Clock3 },
  { label: "Starred", Icon: Star },
  { label: "Library", Icon: Library },
  { label: "Ask", Icon: MessageSquareText },
  { label: "Planner", Icon: CalendarDays },
  { label: "Templates", Icon: LayoutTemplate },
  { label: "Trash", Icon: Trash2 },
] as const;
const COLS = ["A", "B", "C", "D"] as const;
const ROWS: (string | number)[][] = [
  ["Vendor", "Invoice", "Due", "Amount"],
  ["Northwind Paper", "INV-2041", "12 Oct", 1840],
  ["Atlas Freight", "INV-2042", "15 Oct", 3275.5],
  ["Kiln & Co.", "INV-2047", "18 Oct", 960],
  ["Harbor Print", "INV-2050", "21 Oct", 2410],
  ["Larch Studio", "INV-2053", "28 Oct", 4120],
  ["Total", "", "", 12605.5],
];
const FORMULAS: Record<string, string> = { D7: "=SUM(D2:D6)" };
const SLIDES = [
  { title: "Q3 at a glance", points: ["Revenue up 18%", "Two new studios", "Costs flat"] },
  { title: "Where the money went", points: ["Freight: 26%", "Print: 19%", "Studio: 33%"] },
  { title: "Next quarter", points: ["Open Pune office", "Hire two designers", "Launch Crate for teams"] },
];

const money = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2 });

interface DemoState {
  tab: number;
  cell: string;
  marked: boolean;
  note: boolean;
  slide: number;
  bold: boolean;
  zoom: boolean;
  line: number;
}
const START: DemoState = { tab: 0, cell: "D7", marked: false, note: false, slide: 0, bold: false, zoom: false, line: 3 };

/** The autoplay script: where the cursor goes, then what clicking there does. */
const SCRIPT: { at: string; apply: (s: DemoState) => DemoState }[] = [
  { at: "cell-D2", apply: (s) => ({ ...s, cell: "D2" }) },
  { at: "cell-D4", apply: (s) => ({ ...s, cell: "D4" }) },
  { at: "cell-D7", apply: (s) => ({ ...s, cell: "D7" }) },
  { at: "tab-1", apply: (s) => ({ ...s, tab: 1, marked: false, note: false }) },
  { at: "pdf-mark", apply: (s) => ({ ...s, marked: true }) },
  { at: "pdf-note", apply: (s) => ({ ...s, note: true }) },
  { at: "tab-2", apply: (s) => ({ ...s, tab: 2, slide: 0 }) },
  { at: "slide-1", apply: (s) => ({ ...s, slide: 1 }) },
  { at: "slide-2", apply: (s) => ({ ...s, slide: 2 }) },
  { at: "tab-3", apply: (s) => ({ ...s, tab: 3, bold: false }) },
  { at: "doc-bold", apply: (s) => ({ ...s, bold: true }) },
  { at: "tab-4", apply: (s) => ({ ...s, tab: 4, zoom: false }) },
  { at: "img-zoom", apply: (s) => ({ ...s, zoom: true }) },
  { at: "tab-5", apply: (s) => ({ ...s, tab: 5, line: 3 }) },
  { at: "code-6", apply: (s) => ({ ...s, line: 6 }) },
  { at: "tab-0", apply: (s) => ({ ...s, tab: 0, cell: "D7" }) },
];
const STEP_MS = 1700;
const MOVE_MS = 750;

export function LivePreview() {
  const frame = useRef<HTMLDivElement>(null);
  const [s, setS] = useState<DemoState>(START);
  const [cursor, setCursor] = useState<{ x: number; y: number; click: number } | null>(null);
  const [hovering, setHovering] = useState(false);
  const [playing, setPlaying] = useState(false);
  const step = useRef(0);

  // Play only when motion is welcome and the preview is on screen.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = frame.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setPlaying(!!e?.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const pointAt = useCallback((id: string) => {
    const root = frame.current;
    const target = root?.querySelector<HTMLElement>(`[data-demo="${id}"]`);
    if (!root || !target) return null;
    const r = root.getBoundingClientRect();
    const t = target.getBoundingClientRect();
    if (t.width === 0) return null;
    return { x: t.left - r.left + Math.min(t.width * 0.55, t.width - 6), y: t.top - r.top + t.height * 0.6 };
  }, []);

  useEffect(() => {
    if (!playing || hovering) return;
    let timers: number[] = [];
    const run = () => {
      const { at, apply } = SCRIPT[step.current % SCRIPT.length]!;
      const p = pointAt(at);
      if (p) setCursor((c) => ({ x: p.x, y: p.y, click: c?.click ?? 0 }));
      timers.push(
        window.setTimeout(() => {
          setS(apply);
          setCursor((c) => (c ? { ...c, click: c.click + 1 } : c));
          step.current += 1;
        }, MOVE_MS),
      );
    };
    run();
    const loop = window.setInterval(run, STEP_MS);
    return () => {
      window.clearInterval(loop);
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
    };
  }, [playing, hovering, pointAt]);

  const cellValue = (id: string) => {
    const c = COLS.indexOf(id[0] as (typeof COLS)[number]);
    const r = Number(id.slice(1)) - 1;
    const v = ROWS[r]?.[c];
    return FORMULAS[id] ?? (typeof v === "number" ? String(v) : (v ?? ""));
  };

  return (
    <div
      ref={frame}
      role="group"
      aria-label="A working preview of Crate. It plays by itself; hover to try it."
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovering(true)}
      onPointerLeave={() => setHovering(false)}
      className="relative select-none overflow-hidden rounded-[18px] border border-white/10 bg-[#0F0F11] text-[12px] text-white/80 shadow-[0_0_0_4px_#F7F6F2,0_30px_80px_rgb(0_0_0/0.22)]"
    >
      <div className="grid h-11 grid-cols-[200px_minmax(0,1fr)] items-center border-b border-white/[0.07] bg-[#0B0B0C] max-md:grid-cols-1">
        <div className="flex items-center gap-2 px-4 max-md:hidden">
          <i className="size-2.5 rounded-full bg-[#FF5F57]" />
          <i className="size-2.5 rounded-full bg-[#FEBC2E]" />
          <i className="size-2.5 rounded-full bg-[#28C840]" />
        </div>
        <div className="flex items-center gap-3 px-3 text-white/45">
          <PanelLeft size={14} aria-hidden />
          <ChevronLeft size={14} aria-hidden />
          <ChevronRight size={14} aria-hidden />
          <span className="text-white/80">Library</span>
          <span className="mx-auto flex h-7 w-[min(360px,50%)] items-center gap-2 rounded-[8px] border border-white/10 bg-white/[0.04] px-2.5 text-white/40 max-sm:hidden">
            <Search size={13} aria-hidden /> Search files and commands
            <span className="ml-auto flex gap-0.5 text-[10px]">
              <kbd className="rounded-[4px] border border-white/10 px-1">⌘</kbd>
              <kbd className="rounded-[4px] border border-white/10 px-1">K</kbd>
            </span>
          </span>
        </div>
      </div>
      <div className="grid grid-cols-[200px_minmax(0,1fr)] max-md:grid-cols-1">
        <aside className="flex flex-col border-r border-white/[0.07] bg-[#0B0B0C] p-3 max-md:hidden">
          <div className="px-1.5 pb-3">
            <Wordmark size={18} className="!text-white text-[13px] font-semibold" />
          </div>
          {PLACES.map(({ label, Icon }) => (
            <div key={label} className={`flex items-center gap-2.5 rounded-[7px] px-2 py-1.5 transition-colors ${label === "Library" ? "bg-white/[0.08] text-white" : "text-white/55 hover:bg-white/[0.05] hover:text-white"}`}>
              <Icon size={14} aria-hidden /> {label}
            </div>
          ))}
          <p className="mt-4 px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-white/30">Pinned</p>
          {TABS.map((t, i) => (
            <button
              key={t}
              type="button"
              tabIndex={-1}
              onClick={() => setS((x) => ({ ...x, tab: i }))}
              className={`flex w-full items-center gap-2 truncate rounded-[7px] px-2 py-1.5 text-left transition-colors ${s.tab === i ? "text-white" : "text-white/55 hover:bg-white/[0.05] hover:text-white"}`}
            >
              <FileTypeIcon ext={TAB_KIND[i]!.ext} family={TAB_KIND[i]!.family} size={14} />
              <span className="truncate">{t.split(".")[0]}</span>
            </button>
          ))}
          <p className="mt-auto flex items-center gap-2 px-2 pt-4 text-[11px] text-white/35">
            <HardDrive size={12} aria-hidden /> Saved on this device
          </p>
        </aside>

        <div className="flex min-w-0 flex-col">
          <div role="tablist" aria-label="Open files" className="flex h-10 items-end gap-1 overflow-hidden border-b border-white/[0.07] px-2">
            <span className="mb-1.5 grid size-6 place-items-center rounded-[6px] text-white/50">+</span>
            {TABS.map((t, i) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={s.tab === i}
                data-demo={`tab-${i}`}
                onClick={() => setS((x) => ({ ...x, tab: i }))}
                className={`relative flex h-8 min-w-0 max-w-[170px] shrink items-center gap-2 rounded-t-[8px] px-3 transition-colors duration-300 ${s.tab === i ? "bg-[#17171A] text-white" : "text-white/45 hover:text-white/80"}`}
              >
                <FileTypeIcon ext={TAB_KIND[i]!.ext} family={TAB_KIND[i]!.family} size={14} />
                <span className="truncate">{t}</span>
                {s.tab === i ? <X size={12} aria-hidden className="text-white/40" /> : null}
                {s.tab === i && playing && !hovering ? <span key={`${i}-${cursor?.click ?? 0}`} aria-hidden className="crate-tab-progress absolute inset-x-2 bottom-0 h-px origin-left bg-[#7088FF]" /> : null}
              </button>
            ))}
          </div>

          {/* Fills the window at a fixed size, so switching files never makes the page jump. */}
          <div className="relative min-h-[330px] flex-1 overflow-hidden bg-[#131315]">
            <div key={s.tab} className="crate-preview-in absolute inset-0">
              {s.tab === 0 ? <Sheet cell={s.cell} value={cellValue(s.cell)} onCell={(id) => setS((x) => ({ ...x, cell: id }))} /> : null}
              {s.tab === 1 ? <Pdf marked={s.marked} note={s.note} onMark={() => setS((x) => ({ ...x, marked: true }))} onNote={() => setS((x) => ({ ...x, note: !x.note }))} /> : null}
              {s.tab === 2 ? <Slides slide={s.slide} onSlide={(n) => setS((x) => ({ ...x, slide: n }))} /> : null}
              {s.tab === 3 ? <Doc bold={s.bold} onBold={() => setS((x) => ({ ...x, bold: !x.bold }))} /> : null}
              {s.tab === 4 ? <Photo zoom={s.zoom} onZoom={() => setS((x) => ({ ...x, zoom: !x.zoom }))} /> : null}
              {s.tab === 5 ? <Code line={s.line} onLine={(n) => setS((x) => ({ ...x, line: n }))} /> : null}
            </div>
          </div>
        </div>
      </div>

      {/* The demo cursor; it fades away while you're using the preview yourself. */}
      {cursor ? (
        <div
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 z-10 transition-[translate,opacity] ease-[cubic-bezier(0.45,0,0.2,1)]"
          style={{ translate: `${cursor.x}px ${cursor.y}px`, transitionDuration: `${MOVE_MS}ms, 300ms`, opacity: hovering || !playing ? 0 : 1 }}
        >
          <span key={cursor.click} className="crate-click absolute -left-3 -top-3 size-6 rounded-full border-2 border-[#7088FF]" />
          <svg width="18" height="20" viewBox="0 0 18 20" className="drop-shadow-[0_2px_4px_rgb(0_0_0/0.5)]">
            <path d="M2 1.5v15l4.2-3.8 2.7 6 2.6-1.2-2.7-5.8H14L2 1.5Z" fill="#fff" stroke="#111" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
        </div>
      ) : null}
    </div>
  );
}

function Sheet({ cell, value, onCell }: { cell: string; value: string; onCell: (id: string) => void }) {
  const total = ROWS.length;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] bg-[#17171A] px-4 py-2.5">
        <span className="text-[15px] font-semibold text-white">Q3 vendor invoices.xlsx</span>
        <span className="rounded-[5px] bg-[#1E8449]/25 px-1.5 py-0.5 text-[10px] font-medium text-[#6FDC9A]">Saved</span>
        <span className="ml-auto flex gap-1.5 text-white/50 max-sm:hidden">
          {["Σ", "Functions", "Chart", "Export"].map((b) => (
            <span key={b} className="rounded-[6px] border border-white/10 px-2 py-1 transition-colors hover:border-white/25 hover:text-white">
              {b}
            </span>
          ))}
        </span>
      </div>
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-1.5 font-mono text-[11px]">
        <span className="w-8 text-white">{cell}</span>
        <span key={cell} className="crate-preview-in text-[#9DB0FF]">
          {value}
        </span>
      </div>
      <div className="grid grid-cols-[36px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)] font-mono text-[11px]">
        {["", ...COLS].map((h) => (
          <div key={h} className={`border-b border-r border-white/[0.06] bg-[#0F0F11] py-1 text-center transition-colors ${h && cell.startsWith(h) ? "text-[#9DB0FF]" : "text-white/35"}`}>
            {h}
          </div>
        ))}
        {ROWS.map((r, i) => (
          <Row key={i} n={i + 1} cells={r} head={i === 0} total={i === total - 1} cell={cell} onCell={onCell} />
        ))}
      </div>
    </div>
  );
}

function Row({ n, cells, head, total, cell, onCell }: { n: number; cells: (string | number)[]; head: boolean; total: boolean; cell: string; onCell: (id: string) => void }) {
  return (
    <>
      <div className={`border-b border-r border-white/[0.06] bg-[#0F0F11] py-1.5 pr-2 text-right transition-colors ${cell.slice(1) === String(n) ? "text-[#9DB0FF]" : "text-white/30"}`}>{n}</div>
      {cells.map((c, j) => {
        const id = `${COLS[j]}${n}`;
        const on = id === cell;
        return (
          <div
            key={j}
            data-demo={`cell-${id}`}
            onPointerEnter={() => onCell(id)}
            className={`relative truncate border-b border-r border-white/[0.06] px-2 py-1.5 transition-[box-shadow,background-color] duration-200 ${typeof c === "number" ? "text-right tabular-nums" : ""} ${head || total ? "font-semibold text-white" : "text-white/75"} ${on ? "bg-[#2747D9]/15 shadow-[inset_0_0_0_2px_#7088FF]" : "hover:bg-white/[0.03]"}`}
          >
            {typeof c === "number" ? money(c) : c}
          </div>
        );
      })}
    </>
  );
}

function Pdf({ marked, note, onMark, onNote }: { marked: boolean; note: boolean; onMark: () => void; onNote: () => void }) {
  return (
    <div className="flex h-full items-start justify-center bg-[#1B1B1E] px-4 pt-5">
      <div className="relative w-full max-w-[520px] rounded-[8px] bg-white p-6 pb-10 text-[#1f1f1f] shadow-[0_20px_50px_rgb(0_0_0/0.45)]">
        <p className="text-[15px] font-semibold">Lease agreement, Flat 4B</p>
        <p className="mt-3 text-[11px] leading-5 text-[#555]">
          The tenant shall pay{" "}
          <button
            type="button"
            tabIndex={-1}
            data-demo="pdf-mark"
            onClick={onMark}
            className="rounded-[2px] bg-[linear-gradient(#fff59d,#fff59d)] bg-no-repeat px-0.5 text-[#1f1f1f] transition-[background-size] duration-700 ease-out"
            style={{ backgroundSize: marked ? "100% 100%" : "0% 100%" }}
          >
            rent of £1,450 on the first day
          </button>{" "}
          of each month by bank transfer. The deposit is held in a government-approved scheme and returned within <span className="border-b-2 border-[#c0392b]">ten working days</span> of the end of the
          tenancy.
        </p>
        <p className="mt-2 text-[11px] leading-5 text-[#555]">Either party may end the agreement with two months&apos; written notice after the first six months.</p>
        <svg className="mt-4 h-7 w-36" viewBox="0 0 160 32" fill="none" aria-hidden>
          <path d="M4 24c18-14 30-14 40-4s22 8 36-6 30-8 40 2 22 6 36-4" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={marked ? 0 : 1} className="transition-[stroke-dashoffset] delay-300 duration-1000 ease-out" />
        </svg>
        <button
          type="button"
          tabIndex={-1}
          data-demo="pdf-note"
          onClick={onNote}
          className="absolute right-6 top-6 grid size-6 place-items-center rounded-[5px] bg-[#f5a524] text-[11px] text-white shadow transition-transform hover:scale-110"
        >
          ✎
        </button>
        <span
          className="absolute right-6 top-14 w-44 origin-top-right rounded-[8px] border border-black/10 bg-white p-2.5 text-[11px] leading-4 text-[#333] shadow-lg transition-[opacity,scale] duration-300"
          style={{ opacity: note ? 1 : 0, scale: note ? "1" : "0.9" }}
        >
          Check with the agent whether the deposit scheme is DPS or TDS.
        </span>
      </div>
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 whitespace-nowrap rounded-[10px] border border-white/10 bg-[#17171A] p-1.5 text-[10px] text-white/70 shadow-xl">
        {["Pen", "Highlight", "Eraser", "Note"].map((t) => (
          <span key={t} className={`rounded-[6px] px-2 py-1 transition-colors ${(t === "Highlight" && marked) || (t === "Note" && note) ? "bg-white/10 text-white" : ""}`}>
            {t}
          </span>
        ))}
        <span className="rounded-[6px] bg-[#2747D9] px-2 py-1 font-medium text-white">Save to this PDF</span>
      </div>
    </div>
  );
}

function Slides({ slide, onSlide }: { slide: number; onSlide: (n: number) => void }) {
  const cur = SLIDES[slide]!;
  return (
    <div className="grid h-full grid-cols-[120px_minmax(0,1fr)] gap-4 bg-[#1B1B1E] p-4 max-sm:grid-cols-1">
      <div className="flex flex-col gap-2 max-sm:hidden">
        {SLIDES.map((sl, i) => (
          <button
            key={sl.title}
            type="button"
            tabIndex={-1}
            data-demo={`slide-${i}`}
            onClick={() => onSlide(i)}
            className={`flex aspect-video flex-col justify-center rounded-[6px] bg-white px-2 text-left transition-[box-shadow,transform] duration-300 ${i === slide ? "shadow-[0_0_0_2px_#7088FF] scale-[1.02]" : "opacity-60 hover:opacity-100"}`}
          >
            <span className="truncate text-[8px] font-semibold text-[#111]">{sl.title}</span>
            {sl.points.map((pt) => (
              <span key={pt} className="mt-0.5 flex items-center gap-1 truncate text-[5.5px] leading-[1.3] text-[#555]">
                <i className="size-[3px] shrink-0 rounded-full" style={{ background: BLUE }} />
                {pt}
              </span>
            ))}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 flex-col">
        <div key={slide} className="crate-preview-in flex aspect-video max-h-[240px] flex-col justify-center rounded-[8px] bg-white px-8 text-[#111] shadow-[0_20px_50px_rgb(0_0_0/0.45)]">
          <p className="text-[20px] font-semibold tracking-[-0.02em]">{cur.title}</p>
          <ul className="mt-3 space-y-1.5 text-[12px] text-[#444]">
            {cur.points.map((p, i) => (
              <li key={p} className="crate-preview-in flex items-center gap-2" style={{ animationDelay: `${120 + i * 90}ms` }}>
                <i className="size-1.5 rounded-full" style={{ background: BLUE }} />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-3 truncate text-[11px] text-white/45">
          Slide {slide + 1} of {SLIDES.length} · Speaker notes: keep this under a minute.
        </p>
      </div>
    </div>
  );
}

function Toolbar({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] bg-[#17171A] px-4 py-2.5">
      <span className="text-[15px] font-semibold text-white">{name}</span>
      <span className="rounded-[5px] bg-[#1E8449]/25 px-1.5 py-0.5 text-[10px] font-medium text-[#6FDC9A]">Saved</span>
      <span className="ml-auto flex gap-1.5 text-white/50 max-sm:hidden">{children}</span>
    </div>
  );
}

function Doc({ bold, onBold }: { bold: boolean; onBold: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <Toolbar name="Launch plan.docx">
        {["H1", "B", "I", "List", "Export"].map((b) => (
          <span key={b} className={`rounded-[6px] border px-2 py-1 transition-colors ${b === "B" && bold ? "border-[#7088FF] bg-[#2747D9]/20 text-white" : "border-white/10"}`}>
            {b}
          </span>
        ))}
      </Toolbar>
      <div className="flex flex-1 justify-center overflow-hidden bg-[#1B1B1E] px-4 pt-5">
        <div className="w-full max-w-[520px] rounded-t-[8px] bg-white px-8 pt-6 text-[#1f1f1f] shadow-[0_20px_50px_rgb(0_0_0/0.45)]">
          <p className="text-[18px] font-semibold tracking-[-0.02em]">Launch plan</p>
          <p className="mt-1 text-[10px] text-[#888]">Draft · edited just now</p>
          <p className="mt-3 text-[11px] leading-5 text-[#444]">
            We open the beta on{" "}
            <button type="button" tabIndex={-1} data-demo="doc-bold" onClick={onBold} className={`rounded-[2px] px-0.5 transition-colors ${bold ? "bg-[#2747D9]/10 font-bold text-[#111]" : ""}`}>
              Tuesday 12 January
            </button>{" "}
            with a short video, a post for each community, and a page that answers the five questions people ask most.
          </p>
          <ul className="mt-2 space-y-1 text-[11px] text-[#444]">
            {["Record the one-minute tour", "Write the FAQ", "Invite the first 50 testers"].map((t, i) => (
              <li key={t} className="flex items-center gap-2">
                <span className={`grid size-3 place-items-center rounded-[3px] border ${i === 0 ? "border-[#2747D9] bg-[#2747D9] text-white" : "border-black/25"}`}>{i === 0 ? <span className="text-[8px] leading-none">✓</span> : null}</span>
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Photo({ zoom, onZoom }: { zoom: boolean; onZoom: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <Toolbar name="Studio shoot.png">
        {["Crop", "Rotate", "Fit"].map((b) => (
          <span key={b} className="rounded-[6px] border border-white/10 px-2 py-1">
            {b}
          </span>
        ))}
        <button type="button" tabIndex={-1} data-demo="img-zoom" onClick={onZoom} className={`rounded-[6px] border px-2 py-1 transition-colors ${zoom ? "border-[#7088FF] bg-[#2747D9]/20 text-white" : "border-white/10"}`}>
          {zoom ? "200%" : "100%"}
        </button>
      </Toolbar>
      <div className="relative flex-1 overflow-hidden bg-[repeating-conic-gradient(#1d1d20_0_25%,#18181b_0_50%)] bg-[length:16px_16px]">
        <svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" className="absolute inset-4 h-[calc(100%-32px)] w-[calc(100%-32px)] rounded-[6px] shadow-[0_20px_50px_rgb(0_0_0/0.45)] transition-transform duration-700 ease-out" style={{ transform: zoom ? "scale(1.6) translate(-8%, 6%)" : "scale(1)" }} aria-hidden>
          <defs>
            <linearGradient id="lp-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F7B267" />
              <stop offset="0.55" stopColor="#F4845F" />
              <stop offset="1" stopColor="#7B5EA7" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#lp-sky)" />
          <circle cx="290" cy="92" r="30" fill="#FFE8A3" opacity="0.9" />
          <path d="M0 150 L70 95 L130 140 L200 80 L270 135 L330 100 L400 140 V220 H0Z" fill="#5B3F8C" />
          <path d="M0 180 L90 135 L170 175 L250 130 L320 170 L400 150 V220 H0Z" fill="#3B2A63" />
          <path d="M0 205 Q120 185 220 200 T400 195 V220 H0Z" fill="#241A40" />
        </svg>
        <span className="absolute bottom-3 left-4 rounded-[6px] bg-black/50 px-2 py-1 text-[10px] text-white/80">3024 × 1664 · 2.4 MB</span>
      </div>
    </div>
  );
}

const CODE = [
  "{",
  '  "plan": "Crate beta",',
  '  "price": 0,',
  '  "formats": 31,',
  '  "storage": "this device",',
  '  "ai": "your own key",',
  '  "openSource": true',
  "}",
];

function Code({ line, onLine }: { line: number; onLine: (n: number) => void }) {
  const tint = (t: string) =>
    t.split(/("[^"]*")/).map((part, i) =>
      part.startsWith('"') ? (
        <span key={i} className={i === 1 ? "text-[#9DB0FF]" : "text-[#6FDC9A]"}>
          {part}
        </span>
      ) : (
        <span key={i} className={/\d|true/.test(part) ? "text-[#F5A524]" : "text-white/60"}>
          {part}
        </span>
      ),
    );
  return (
    <div className="flex h-full flex-col">
      <Toolbar name="pricing.json">
        {["Format", "Validate", "Tree"].map((b) => (
          <span key={b} className="rounded-[6px] border border-white/10 px-2 py-1">
            {b}
          </span>
        ))}
      </Toolbar>
      <div className="flex-1 overflow-hidden bg-[#131315] py-3 font-mono text-[12px] leading-[22px]">
        {CODE.map((t, i) => (
          <div
            key={i}
            data-demo={`code-${i}`}
            onPointerEnter={() => onLine(i)}
            className={`flex transition-colors duration-200 ${i === line ? "bg-[#2747D9]/15 shadow-[inset_2px_0_0_#7088FF]" : ""}`}
          >
            <span className={`w-10 shrink-0 pr-3 text-right ${i === line ? "text-[#9DB0FF]" : "text-white/25"}`}>{i + 1}</span>
            <span className="whitespace-pre">{tint(t)}</span>
          </div>
        ))}
        <p className="mt-3 px-4 text-[11px] text-[#6FDC9A]">✓ Valid JSON · 7 keys</p>
      </div>
    </div>
  );
}
