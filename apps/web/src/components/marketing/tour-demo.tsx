"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { FolderOpen, Home, LayoutGrid, Pause, Play, Search, Sparkles, Upload } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/* Crate, shown by itself a little way down the home page: a pointer drops in a hundred files, searches them all, opens
 * one at the exact line, changes a sheet and asks a question. Every file in it is made up, and the window
 * says so. It ends on how much more there is. Pressing a step goes there; the button stops it. The look is
 * `.tour-*` in site.css. */

const STEPS = [
  ["Drop in 100 files", "Excel, Word, PDF, slides, scans and photos, all in one go."],
  ["Search them all", "One box on Home. No AI: it finds the words themselves, even in a photo."],
  ["Open the exact line", "Press a result and its file opens there, in its own tab."],
  ["Change it right there", "Edit the sheet and the total follows. No other app."],
  ["Ask, if you like", "Choose an AI, some are free, and every answer shows its page."],
] as const;

/** What happens, in order: which step it belongs to, where the pointer goes, and how long it lasts. */
const BEATS: readonly { step: number; at: string; ms: number; press?: boolean }[] = [
  { step: 0, at: "start", ms: 700 },
  { step: 0, at: "drop", ms: 1100 },
  { step: 0, at: "drop", ms: 3000, press: true },
  { step: 1, at: "box", ms: 1000 },
  { step: 1, at: "box", ms: 1900, press: true },
  { step: 1, at: "box", ms: 2800 },
  { step: 2, at: "found", ms: 1000 },
  { step: 2, at: "line", ms: 3300, press: true },
  { step: 3, at: "tab-sheet", ms: 950 },
  { step: 3, at: "cell", ms: 1300, press: true },
  { step: 3, at: "cell", ms: 1200, press: true },
  { step: 3, at: "total", ms: 2200 },
  { step: 4, at: "ask", ms: 950 },
  { step: 4, at: "question", ms: 2100, press: true },
  { step: 4, at: "source", ms: 4200 },
  { step: STEPS.length, at: "all", ms: 6200 },
];
/** The last thing it shows: how much more there is. */
const END = BEATS.length - 1;
const FIRST = STEPS.map((_, i) => BEATS.findIndex((b) => b.step === i));
/** Where each step looks finished, for people who asked for less motion. */
const DONE = STEPS.map((_, i) => BEATS.findLastIndex((b) => b.step === i));

const FILES: readonly [string, FileFamily, string][] = [
  ["pdf", "pdf", "Lease 4B"], ["xlsx", "sheet", "Payments"], ["jpg", "media", "Receipt"], ["docx", "doc", "Notice"], ["pptx", "slide", "Site visit"], ["csv", "sheet", "Bank"], ["pdf", "pdf", "Policy"], ["md", "doc", "Minutes"],
  ["xlsx", "sheet", "Budget"], ["heic", "media", "Photo 12"], ["docx", "doc", "Offer"], ["zip", "archive", "Plans"], ["pdf", "pdf", "Invoice 7"], ["png", "media", "Scan 3"], ["pptx", "slide", "Pitch"], ["xlsx", "sheet", "Team"],
  ["pdf", "pdf", "Warranty"], ["docx", "doc", "Letter"], ["csv", "sheet", "Orders"], ["jpg", "media", "Bill"], ["pdf", "pdf", "Tickets"], ["epub", "doc", "Guide"], ["xlsx", "sheet", "Stock"], ["mp4", "media", "Walkround"],
];
const QUERY = "deposit returned";
const QUESTION = "When can I move out?";
const ROWS = [
  ["1 Sep", "Rent", "24,000"],
  ["1 Oct", "Rent", "24,000"],
  ["1 Nov", "Rent", "24,000"],
  ["1 Dec", "Deposit returned, part 1", "12,000"],
  ["15 Dec", "Repairs", "1,500"],
] as const;

const Mark = ({ children }: { children: ReactNode }) => <mark className="pages-mark">{children}</mark>;

/** Words appearing as if typed. */
function Typed({ text, on, ms }: { text: string; on: boolean; ms: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setN((x) => Math.min(text.length, x + 1)), ms / text.length);
    return () => clearInterval(id);
  }, [on, text, ms]);
  return (
    <>
      {on ? text.slice(0, n) : text}
      {on ? <i aria-hidden className="tour-caret" /> : null}
    </>
  );
}

function Count({ to, by = 4 }: { to: number; by?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => Math.min(to, x + by)), 45);
    return () => clearInterval(id);
  }, [to, by]);
  return <>{n}</>;
}

/** `features` is everything Crate does, by name: the list the number at the end is counted from. */
export function TourDemo({ features }: { features: readonly string[] }) {
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [seen, setSeen] = useState(false);
  const [calm, setCalm] = useState(false);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const b = BEATS[beat]!;

  useEffect(() => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Told only by the browser, so it can't be known while the page is being made.
    const id = setTimeout(() => {
      setCalm(true);
      setPlaying(false);
      setBeat(DONE[1]!);
    });
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { threshold: 0.25 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!playing || !seen) return;
    const id = setTimeout(() => setBeat((x) => (x + 1) % BEATS.length), b.ms);
    return () => clearTimeout(id);
  }, [playing, seen, beat, b.ms]);

  // The pointer goes to the thing itself, wherever this screen size has put it.
  const aim = useCallback(() => {
    const box = stage.current?.getBoundingClientRect();
    const on = stage.current?.querySelector(`[data-at="${b.at}"]`)?.getBoundingClientRect();
    if (box && on) setSpot({ x: on.left - box.left + Math.min(on.width * 0.5, 150), y: on.top - box.top + Math.min(on.height * 0.6, 120) });
  }, [b.at]);
  useLayoutEffect(() => {
    const id = setTimeout(aim, 30);
    return () => clearTimeout(id);
  }, [aim, beat]);
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(aim);
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [aim]);

  const go = (step: number) => {
    setBeat(calm ? DONE[step]! : FIRST[step]!);
    if (!calm) setPlaying(true);
  };
  const { step } = b;
  const dropped = beat >= 2;
  const view = beat < 7 ? "home" : beat < 9 ? "lease" : beat < 12 ? "sheet" : beat < END ? "ask" : "end";
  const tabs: [string, string, FileFamily, string][] = [
    ["home", "Home", "doc", ""],
    ...(dropped ? ([["lease", "Lease 4B.pdf", "pdf", "pdf"], ["sheet", "Payments.xlsx", "sheet", "xlsx"], ["slide", "Site visit.pptx", "slide", "pptx"]] as [string, string, FileFamily, string][]) : []),
  ];
  const open = view === "ask" ? "lease" : view;
  const [title, note] = STEPS[step] ?? ["Just a glance", `${STEPS.length} things out of ${features.length}. Every one of them is in the list.`];
  const half = beat >= 10;
  const length = BEATS.filter((x) => x.step === step).reduce((sum, x) => sum + x.ms, 0);

  return (
    <div ref={root} role="group" aria-label="How Crate works, playing by itself" className="overflow-hidden rounded-[20px] bg-[#0B0C12] text-left text-white">
      <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-2.5">
        <span aria-hidden className="mr-1 flex gap-1.5 max-md:hidden">
          <i className="size-2.5 rounded-full bg-[#FF5F57]" />
          <i className="size-2.5 rounded-full bg-[#FEBC2E]" />
          <i className="size-2.5 rounded-full bg-[#28C840]" />
        </span>
        <span className="text-[13px] font-medium text-white/90">Crate</span>
        <span className="text-[12px] text-white/55">Example with made-up files</span>
        <button type="button" onClick={() => setPlaying(!playing)} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] text-white/75 outline-none hover:bg-white/10 hover:text-white focus-visible:shadow-focus">
          {playing ? <Pause size={12} aria-hidden /> : <Play size={12} aria-hidden />}
          {playing ? "Pause" : "Play"}
        </button>
      </div>

      <ol className="grid grid-cols-5 border-b border-white/[0.08]">
        {STEPS.map(([title], i) => (
          <li key={title} className="min-w-0 border-r border-white/[0.06] last:border-r-0">
            <button
              type="button"
              aria-current={i === step ? "step" : undefined}
              aria-label={title}
              onClick={() => go(i)}
              className={cx("relative flex h-11 w-full min-w-0 items-center justify-center gap-2 px-2 text-[13px] outline-none transition-colors focus-visible:shadow-focus", i === step ? "bg-white/[0.07] font-medium text-white" : "text-white/60 hover:text-white")}
            >
              <span className={cx("grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold", i <= step ? "bg-[#3357F0] text-white" : "bg-white/10 text-white/70")}>{i + 1}</span>
              <span className="truncate max-md:hidden">{title}</span>
              {i === step && !calm ? <span key={beat === FIRST[step] ? `go${beat}` : "on"} aria-hidden className="tour-bar" style={{ animationDuration: `${length}ms`, animationPlayState: playing && seen ? "running" : "paused" }} /> : null}
            </button>
          </li>
        ))}
      </ol>

      <div ref={stage} aria-hidden inert className="tour-stage relative flex overflow-hidden select-none">
        <span data-at="start" className="absolute bottom-6 left-[12%] size-1" />
        <nav className="flex w-[148px] shrink-0 flex-col gap-1 border-r border-white/[0.07] p-3 text-[13px] text-white/65 max-md:hidden">
          <span className="mb-2 px-2 text-[14px] font-semibold text-white">Crate</span>
          {([[Home, "Home"], [FolderOpen, "Files"], [LayoutGrid, "Boards"]] as const).map(([Icon, name]) => (
            <span key={name} className={cx("flex items-center gap-2.5 rounded-[8px] px-2 py-1.5", name === "Home" && view === "home" && "bg-white/[0.09] text-white")}>
              <Icon size={14} /> {name}
            </span>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-white/[0.07] px-2.5">
            {tabs.map(([id, name, family, ext]) => (
              <span key={id} data-at={`tab-${id}`} className={cx("tour-tab", id === open && "tour-tab-on", ext && "tour-pop")}>
                {ext ? <FileTypeIcon ext={ext} family={family} size={15} /> : <Home size={13} />}
                <span className="truncate max-sm:hidden">{name}</span>
              </span>
            ))}
            <span data-at="ask" className={cx("ml-auto flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] transition-colors", view === "ask" ? "bg-[#3357F0] text-white" : "bg-white/[0.08] text-white/80", view === "home" && "invisible")}>
              <Sparkles size={13} /> Ask
            </span>
          </div>

          <div className="relative min-h-0 flex-1">
            {view === "home" ? (
              <div className="flex h-full flex-col px-4 pt-5 md:px-8 md:pt-6">
                <div data-at="box" className={cx("flex h-12 shrink-0 items-center gap-3 rounded-[14px] border px-4 text-[15px] transition-colors", step === 1 && beat >= 4 ? "border-white/45 bg-white/[0.06]" : "border-white/[0.14] bg-white/[0.03]")}>
                  <Search size={16} className="shrink-0 text-white/55" />
                  <span className="truncate">{beat >= 4 ? <Typed key="q" text={QUERY} on={beat === 4 && !calm} ms={1500} /> : <span className="text-white/50">Search inside all your files</span>}</span>
                </div>
                {beat >= 5 ? (
                  <div className="mt-4 flex min-h-0 flex-col gap-2.5">
                    <p className="text-[13px] text-white/60">
                      <b className="font-semibold text-white">3 places in 3 files</b> · word for word, no AI
                    </p>
                    <Found at="found" lit={beat === 6} icon={["pdf", "pdf"]} name="Lease 4B.pdf" where="Page 23" delay={0}>
                      <p className="rounded-[7px] bg-[#FBFAF7] px-3.5 py-2.5 text-[13px] leading-[1.55] text-[#3E3E46]">
                        7.2&ensp;The <Mark>deposit</Mark> is <Mark>returned</Mark> within 30 days of the day you move out.
                      </p>
                    </Found>
                    <Found icon={["xlsx", "sheet"]} name="Payments.xlsx" where="Row 4" delay={140}>
                      <p className="grid grid-cols-[64px_minmax(0,1fr)_70px] rounded-[7px] border border-white/[0.12] text-[13px] [&>*]:truncate [&>*]:border-r [&>*]:border-white/[0.1] [&>*]:px-3 [&>*]:py-2 [&>*:last-child]:border-r-0">
                        <span>1 Dec</span>
                        <span>
                          <Mark>Deposit returned</Mark>, part 1
                        </span>
                        <span className="text-right tabular-nums">12,000</span>
                      </p>
                    </Found>
                    <Found icon={["jpg", "media"]} name="Receipt.jpg" where="In the photo" delay={280}>
                      <p className="rounded-[7px] bg-[#EFE8D8] px-3.5 py-2.5 font-mono text-[12.5px] leading-[1.5] text-[#3B3629]">
                        LADDER <Mark>DEPOSIT</Mark> 500 <Mark>RETURNED</Mark> 12/11
                      </p>
                    </Found>
                  </div>
                ) : (
                  <div data-at="drop" className={cx("relative mt-4 mb-5 flex-1 overflow-hidden rounded-[16px] border border-dashed transition-colors duration-300", dropped ? "border-transparent" : beat === 1 ? "border-[#7F9BFF] bg-[#3357F0]/15" : "border-white/20")}>
                    {dropped ? (
                      <>
                        <p className="mb-3 text-[13px] text-white/60">
                          <b className="font-semibold tabular-nums text-white">{calm ? 100 : <Count to={100} />} files</b> · on your device, nothing uploaded
                        </p>
                        <div className="tour-files">
                          {FILES.map(([ext, family, name], i) => (
                            <span key={name} className="tour-file" style={{ animationDelay: `${i * 38}ms` }}>
                              <FileTypeIcon ext={ext} family={family} size={34} />
                              <span className="w-full truncate text-center text-[11px] text-white/70">{name}</span>
                            </span>
                          ))}
                          <span className="tour-file" style={{ animationDelay: `${FILES.length * 38}ms` }}>
                            <span className="grid h-[34px] place-items-center text-[15px] font-semibold text-white/85">+{100 - FILES.length}</span>
                            <span className="text-[11px] text-white/70">more</span>
                          </span>
                        </div>
                      </>
                    ) : (
                      <span className="absolute inset-0 grid place-content-center justify-items-center gap-2.5 text-[15px] text-white/75">
                        <Upload size={22} /> Drop your files here
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : view === "sheet" ? (
              <div className="p-4 md:p-6">
                <div className="grid grid-cols-[34px_84px_minmax(0,1fr)_104px] overflow-hidden rounded-[10px] border border-white/[0.12] text-[14px] [&>*]:truncate [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.09] [&>*]:px-3 [&>*]:py-3">
                  {["", "A", "B", "C"].map((x) => (
                    <span key={x} className="bg-white/[0.05] !py-1.5 text-center text-[12px] text-white/50">{x}</span>
                  ))}
                  {ROWS.map(([day, what, sum], i) => (
                    <SheetRow key={day} n={i + 1} cells={[day, what]}>
                      {i === ROWS.length - 1 ? (
                        <span data-at="cell" className={cx("text-right tabular-nums", "shadow-[inset_0_0_0_2px_#7F9BFF]")}>
                          {half ? <Typed key="cell" text="2,500" on={beat === 10 && !calm} ms={800} /> : sum}
                        </span>
                      ) : (
                        <span className="text-right tabular-nums">{sum}</span>
                      )}
                    </SheetRow>
                  ))}
                  <SheetRow n={ROWS.length + 1} cells={["", "Total"]} strong>
                    <span data-at="total" key={beat >= 11 ? "new" : "old"} className={cx("text-right font-semibold tabular-nums", beat >= 11 && "tour-changed")}>
                      {beat >= 11 ? "86,500" : "85,500"}
                    </span>
                  </SheetRow>
                </div>
                <p className="mt-3 text-[13px] text-white/60">{beat >= 11 ? "Saved. The total followed by itself." : "Payments.xlsx, open for changes"}</p>
              </div>
            ) : (
              <div className={cx("grid h-full", view === "ask" ? "md:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]" : "")}>
                <div className={cx("overflow-hidden bg-white/[0.03] p-4 md:p-6", view === "ask" && "max-md:hidden")}>
                  <article className="mx-auto min-h-[520px] max-w-[620px] rounded-[8px] bg-[#FBFAF7] px-5 py-5 text-[14px] leading-[1.65] text-[#4B4B53] md:px-9 md:py-7">
                    <header className="mb-3 flex justify-between border-b border-black/10 pb-2 text-[#1B1B1F]">
                      <b className="font-semibold">7. Moving out</b>
                      <span className="text-[12px] text-[#5E5E66]">23 of 40</span>
                    </header>
                    <p>
                      7.1&ensp;{view === "ask" && beat >= 14 ? <Mark>You can leave with two months&apos; notice in writing, on the last day of a month.</Mark> : "You can leave with two months' notice in writing, on the last day of a month."}
                    </p>
                    <p data-at="line" className="mt-2.5">
                      7.2&ensp;{view === "lease" ? <Mark>The deposit is returned within 30 days of the day you move out.</Mark> : "The deposit is returned within 30 days of the day you move out."}
                    </p>
                    <p className="mt-2.5">7.3&ensp;Leave the flat clean and give back every key.</p>
                    <p className="mt-2.5">7.4&ensp;We look round the flat together and write down anything that is broken.</p>
                    <p className="mt-2.5">7.5&ensp;Repairs you caused are taken off the deposit, with the bill to show for it.</p>
                    <p className="mt-2.5">7.6&ensp;Send your new address, so the last letters reach you.</p>
                    <p className="mt-2.5">7.7&ensp;Read the meters on the day and send us a photo of each one.</p>
                  </article>
                </div>
                {view === "ask" ? (
                  <div className="tour-pop flex flex-col gap-3 border-l border-white/[0.07] p-4 md:p-5">
                    <p data-at="question" className="ml-auto max-w-[90%] rounded-[14px] bg-white/[0.1] px-3.5 py-2.5 text-[14px]">
                      {beat >= 13 ? <Typed key="ask" text={QUESTION} on={beat === 13 && !calm} ms={1300} /> : <span className="text-white/50">Ask this file…</span>}
                    </p>
                    {beat >= 14 ? (
                      <div className="tour-pop text-[14.5px] leading-[1.55] text-white/90">
                        Give two months&apos; notice in writing. You can leave on the last day of a month.
                        <span data-at="source" className="mt-2.5 flex w-fit items-center rounded-[7px] bg-[#3357F0] px-2.5 py-1 text-[12.5px] font-semibold text-white">
                          Page 23
                        </span>
                      </div>
                    ) : null}
                    <p className="mt-auto text-[12px] text-white/55">Answered by the AI you choose. Off until you do.</p>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {view === "end" ? (
          <div className="tour-end absolute inset-0 z-[4] grid place-content-center justify-items-center overflow-hidden text-center">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
              <p key={row} className="tour-names" style={{ top: `${row * 12.5 + 2}%`, animationDirection: row % 2 ? "reverse" : "normal", animationDuration: `${46 + row * 5}s` }}>
                {[0, 1].map((half) => (
                  <span key={half}>
                    {features.filter((_, i) => i % 8 === row).slice(0, 16).map((name) => (
                      <i key={name}>{name}</i>
                    ))}
                  </span>
                ))}
              </p>
            ))}
            <div className="tour-pop relative rounded-[50%] px-14 py-10">
              <p className="text-[17px] text-white/85">That was just a glance.</p>
              <p className="site-ink px-3 text-[clamp(84px,13vw,150px)] font-medium leading-[1.02] tracking-[-0.06em] tabular-nums">
                <Count to={features.length} by={6} />
              </p>
              <p className="text-[20px] font-medium tracking-[-0.02em] text-white">things Crate does</p>
            </div>
          </div>
        ) : null}
        {spot && !calm && view !== "end" ? (
          <span className="tour-pointer" style={{ transform: `translate(${spot.x}px, ${spot.y}px)` }}>
            {beat < 2 ? (
              <span className="tour-carry">
                <FileTypeIcon ext="pdf" family="pdf" size={34} />
                <FileTypeIcon ext="xlsx" family="sheet" size={34} />
                <FileTypeIcon ext="docx" family="doc" size={34} />
                <b>100</b>
              </span>
            ) : null}
            {b.press ? <i key={beat} className="tour-press" /> : null}
            <svg viewBox="0 0 20 24" width="22" height="26">
              <path d="M2 1.5v17l4.6-4.1 2.9 6.9 3.4-1.4-2.9-6.8h6.3z" fill="#fff" stroke="#0A0A0A" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
          </span>
        ) : null}
      </div>

      <p className="flex min-h-[52px] items-center gap-4 border-t border-white/[0.08] px-4 py-3 text-[14px] leading-[1.4] text-white/75 md:px-6">
        <span className="min-w-0 flex-1">
          <b className={cx("font-semibold text-white", step < STEPS.length && "md:hidden")}>{title}. </b>
          {note}
        </span>
        <Link href="/features/#everything" aria-label={`${Math.min(step + 1, STEPS.length)} of ${features.length} things Crate does. See the list`} className="shrink-0 rounded-full border border-white/20 px-3 py-1.5 text-[13px] font-medium tabular-nums text-white outline-none transition-colors hover:bg-white/10 focus-visible:shadow-focus">
          {Math.min(step + 1, STEPS.length)} <span className="text-white/50">/</span> {features.length}
        </Link>
      </p>
    </div>
  );
}

function Found({ at, icon, name, where, delay, lit, children }: { at?: string; icon: [string, FileFamily]; name: string; where: string; delay: number; lit?: boolean; children: ReactNode }) {
  return (
    <div data-at={at} className={cx("tour-pop rounded-[12px] border p-2.5 transition-colors", lit ? "border-[#7F9BFF] bg-white/[0.08]" : "border-white/[0.1] bg-white/[0.03]")} style={{ animationDelay: `${delay}ms` }}>
      <p className="mb-2 flex items-center gap-2 text-[13px] font-medium">
        <FileTypeIcon ext={icon[0]} family={icon[1]} size={16} /> {name}
        <span className="ml-auto text-[12px] font-normal text-white/55">{where}</span>
      </p>
      {children}
    </div>
  );
}

function SheetRow({ n, cells, strong, children }: { n: number; cells: [string, string]; strong?: boolean; children: ReactNode }) {
  return (
    <>
      <span className="bg-white/[0.05] !px-1 text-center text-[12px] text-white/50">{n}</span>
      <span className="text-white/80">{cells[0]}</span>
      <span className={strong ? "font-semibold" : "text-white/90"}>{cells[1]}</span>
      {children}
    </>
  );
}
