"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import { ArrowRight, Check, CircleAlert, Mic, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toolHref } from "@/lib/tools/list";

/* One job each, with a few seconds of Crate doing it. The clips are drawn in HTML, so they're sharp,
 * light and readable; they play while they're on screen and hold still for reduced motion. */

const at = (t: number, extra?: Record<string, string | number>) => ({ "--t": `${t}s`, ...extra }) as CSSProperties;
const ROW = "border-b border-white/[0.07] last:border-0";
const LOOP_MS = 9000;

function BillsClip() {
  const rows = [
    ["Sharma Plumbing", "14 Dec", "2,400"],
    ["Airnet internet", "5 Dec", "1,180"],
    ["Kavya Stationery", "9 Dec", "642"],
  ] as const;
  return (
    <div className="flex h-full items-center gap-4 px-5 sm:gap-7 sm:px-8">
      <div aria-hidden className="relative h-[150px] w-[104px] shrink-0 max-sm:hidden">
        {rows.map(([shop], i) => (
          <div key={shop} className="cs-drop absolute w-[84px] rounded-[6px] bg-white p-2 text-[8px] leading-tight text-[#26262a] shadow-lg" style={{ ...at(0.2 + i * 0.25), left: i * 12, top: i * 22, height: 104 }}>
            <b className="block truncate">{shop}</b>
            {[64, 48, 58].map((w) => (
              <i key={w} className="mt-1.5 block h-1 rounded-full bg-black/15" style={{ width: w }} />
            ))}
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-hidden rounded-[10px] border border-white/10 bg-[#141416] text-[12.5px]">
        <p className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2 text-white/80">
          <FileTypeIcon ext="xlsx" family="sheet" size={15} /> December bills.xlsx
        </p>
        <div className={cx("grid grid-cols-[1fr_64px_70px] px-3 py-1.5 text-white/55", ROW)}>
          <span>Shop</span>
          <span>Date</span>
          <span className="text-right">Total</span>
        </div>
        {rows.map(([shop, day, total], i) => (
          <div key={shop} className={cx("cs-pop grid grid-cols-[1fr_64px_70px] px-3 py-1.5 text-white/90", ROW)} style={at(1.2 + i * 0.5)}>
            <span className="truncate">{shop}</span>
            <span className="text-white/65">{day}</span>
            <span className="text-right tabular-nums">{total}</span>
          </div>
        ))}
        <div className="cs-pop grid grid-cols-[1fr_auto] bg-white/[0.05] px-3 py-1.5 font-medium text-white" style={at(3)}>
          <span className="font-mono text-[11.5px] font-normal text-[#A9BCFF]">=SUM(C2:C4)</span>
          <span className="tabular-nums">4,222</span>
        </div>
      </div>
    </div>
  );
}

function CheckClip() {
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-5 sm:px-7">
      {[
        ["The total is wrong", "It says ₹12,500. The rows add up to ₹12,050."],
        ["31 June doesn't exist", "Page 2, under Delivery."],
        ["Two spellings of one name", "Meera Nair on page 1, Mira Nair on page 3."],
      ].map(([title, body], i) => (
        <div key={title} className="cs-pop flex gap-2.5 rounded-[10px] border border-white/10 bg-[#141416] px-3 py-2.5" style={at(0.6 + i * 0.7)}>
          <CircleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-[#FFB35C]" />
          <p className="min-w-0 text-[12.5px] leading-[1.4] text-white/65">
            <span className="block font-medium text-white">{title}</span>
            {body}
          </p>
        </div>
      ))}
    </div>
  );
}

function ChangedClip() {
  const line = (t: string, was: string, now: string, delay: number) => (
    <p className="mt-2.5 text-[13px] leading-[1.6] text-[#4a4a50]">
      {t}{" "}
      <span className="cs-fade rounded-[3px] bg-[#ffdcd8] px-1 text-[#8f2118] line-through" style={at(delay)}>
        {was}
      </span>{" "}
      <span className="cs-fade rounded-[3px] bg-[#c9f2d6] px-1 font-medium text-[#0f5a2c]" style={at(delay + 0.4)}>
        {now}
      </span>
    </p>
  );
  return (
    <div className="grid h-full place-items-center px-5 sm:px-7">
      <div className="w-full max-w-[360px] rounded-[8px] bg-white px-5 py-4 shadow-xl">
        <p className="text-[14px] font-semibold text-[#1f1f23]">Rent agreement, second version</p>
        {line("The rent each month is", "Rs 18,000", "Rs 19,500", 0.7)}
        {line("Written notice of", "60 days", "30 days", 1.8)}
        <p className="cs-fade mt-3 border-t border-black/10 pt-2.5 text-[12px] text-[#5c5c63]" style={at(3)}>
          2 changes. Everything else is the same.
        </p>
      </div>
    </div>
  );
}

function MatchClip() {
  const paid = [
    ["14 Dec", "SHARMA PLUMB", "2,400", "Plumber bill 118"],
    ["15 Dec", "AIRNET BROADB", "1,180", "Internet, December"],
    ["18 Dec", "UPI 88213", "3,500", null],
  ] as const;
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-5 text-[12.5px] sm:px-8">
      <div className="grid grid-cols-[1fr_28px_1fr] text-[12px] text-white/55">
        <span>Bank statement</span>
        <span />
        <span>Your bills</span>
      </div>
      {paid.map(([day, who, sum, bill], i) => (
        <div key={who} className="grid grid-cols-[1fr_28px_1fr] items-center">
          <span className="flex min-w-0 items-center gap-2 rounded-[9px] border border-white/10 bg-[#141416] px-3 py-2.5 text-white/90">
            <span className="text-white/55 max-sm:hidden">{day}</span>
            <span className="min-w-0 truncate">{who}</span>
            <span className="ml-auto tabular-nums">{sum}</span>
          </span>
          <span aria-hidden className={cx("cs-grow-x h-0.5", bill ? "bg-[#5CD08A]" : "bg-transparent")} style={at(0.6 + i * 0.7)} />
          <span className={cx("cs-pop flex min-w-0 items-center gap-2 rounded-[9px] border px-3 py-2.5", bill ? "border-white/10 bg-[#141416] text-white/90" : "border-dashed border-[#FFB35C]/60 text-[#FFCF94]")} style={at(0.9 + i * 0.7)}>
            {bill ? <Check size={13} aria-hidden className="shrink-0 text-[#5CD08A]" /> : <CircleAlert size={13} aria-hidden className="shrink-0" />}
            <span className="min-w-0 truncate">{bill ?? "No bill yet"}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function MoneyClip() {
  return (
    <div className="flex h-full flex-col justify-center gap-3 px-5 sm:px-8">
      <div className="flex items-center gap-3 rounded-full border border-white/15 bg-[#141416] py-2 pl-2 pr-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#3357F0] text-white">
          <Mic size={15} aria-hidden />
        </span>
        <span aria-hidden className="flex h-5 shrink-0 items-center gap-[3px] max-sm:hidden">
          {[9, 16, 12, 19, 10, 15].map((h, i) => (
            <i key={i} className="cs-wave w-[3px] rounded-full bg-[#A9BCFF]" style={{ ...at(i * 0.13), height: h }} />
          ))}
        </span>
        <span className="min-w-0 overflow-hidden text-[14px] text-white">
          <span className="cs-type" style={at(0.4, { "--d": "1.6s", "--n": 30 })}>
            Burger at Corner Cafe, 390 rupees
          </span>
        </span>
      </div>
      <div className="cs-pop flex items-center gap-3 rounded-[12px] border border-white/10 bg-[#141416] px-4 py-3" style={at(2.3)}>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium text-white">Corner Cafe</p>
          <p className="text-[12.5px] text-white/60">Food and drink, today</p>
        </div>
        <p className="ml-auto text-[18px] font-medium tabular-nums text-white">₹390</p>
      </div>
      <div className="cs-fade px-1" style={at(3)}>
        <div className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="cs-grow-x h-full w-[62%] rounded-full bg-[#5C7CFF]" style={at(3.1)} />
        </div>
        <p className="mt-2 flex justify-between text-[12.5px] text-white/65">
          <span>₹3,100 spent on food this month</span>
          <span>of ₹5,000</span>
        </p>
      </div>
    </div>
  );
}

function StudyClip() {
  return (
    <div className="grid h-full place-items-center px-5 sm:px-7">
      <div className="w-full max-w-[340px]">
        <p className="cs-pop rounded-[12px] border border-white/10 bg-[#141416] px-4 py-3.5 text-[14px] leading-[1.45] text-white" style={at(0.2)}>
          Why do plants look green?
        </p>
        {[
          ["They reflect green light", true],
          ["They take in green light", false],
          ["Water is green in leaves", false],
        ].map(([t, right], i) => (
          <p key={String(t)} className="cs-pop relative mt-2 flex items-center gap-2.5 overflow-hidden rounded-[10px] border border-white/10 px-3.5 py-2 text-[13px] text-white/85" style={at(0.7 + i * 0.2)}>
            {right ? <span aria-hidden className="cs-fade absolute inset-0 bg-[#1E7A45]/45" style={at(2.4)} /> : null}
            <span className="relative">{t}</span>
            {right ? <Check size={14} aria-hidden className="cs-fade relative ml-auto text-[#8FE3B0]" style={at(2.5)} /> : null}
          </p>
        ))}
        <p className="cs-fade mt-3 text-[12.5px] text-white/65" style={at(3)}>
          From your Biology notes, page 4
        </p>
      </div>
    </div>
  );
}

function SlidesClip() {
  return (
    <div className="grid h-full place-items-center px-5 sm:px-7">
      <div className="relative w-full max-w-[370px]">
        <div className="cs-fade aspect-video rounded-[8px] bg-white p-5 text-[#1f1f23] shadow-xl" style={at(0.9)}>
          <p className="text-[16px] font-semibold tracking-[-0.01em]">December was the best month</p>
          <div className="mt-3 flex h-[58%] items-end gap-5 border-b border-black/20 px-3">
            {(
              [
                ["Oct", 4.2],
                ["Nov", 5.1],
                ["Dec", 6.8],
              ] as const
            ).map(([m, v], i) => (
              <span key={m} className="relative flex h-full flex-1 flex-col justify-end text-center text-[11px] text-[#5c5c63]">
                <span className="tabular-nums">{v}</span>
                <span className="cs-grow-y mt-0.5 block rounded-t-[3px] bg-[#2F55E6]" style={{ ...at(1.5 + i * 0.25), height: `${(v / 6.8) * 74}%` }} />
                <span className="absolute inset-x-0 -bottom-[17px]">{m}</span>
              </span>
            ))}
          </div>
        </div>
        <span className="cs-drop absolute -right-2 -top-3 flex items-center gap-1.5 rounded-[8px] border border-white/15 bg-[#1C1D24] px-2.5 py-1.5 text-[12px] text-white shadow-lg" style={at(0.2)}>
          <FileTypeIcon ext="xlsx" family="sheet" size={14} /> Sales.xlsx
        </span>
      </div>
    </div>
  );
}

function TeamClip() {
  return (
    <div className="flex h-full flex-col justify-center gap-2.5 px-5 sm:px-8">
      <div className="rounded-[12px] border border-white/10 bg-[#141416] px-4 py-3.5">
        <p className="flex items-center gap-2 text-[14px] text-white">
          <span className="grid size-6 place-items-center rounded-full bg-[#0E7C66] text-[11px] font-semibold">R</span>
          Ravi needs your yes on
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            <FileTypeIcon ext="xlsx" family="sheet" size={14} /> <span className="truncate">Quotation.xlsx</span>
          </span>
        </p>
        <div className="mt-3 flex gap-2">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-white px-3.5 text-[13px] font-medium text-[#0A0A0A]">
            <ThumbsUp size={13} aria-hidden /> Yes
          </span>
          <span className="inline-flex h-8 items-center rounded-[8px] border border-white/15 px-3.5 text-[13px] text-white/80">Not yet</span>
        </div>
      </div>
      <p className="cs-pop flex items-center gap-2 rounded-[12px] border border-[#5CD08A]/40 bg-[#12251B] px-4 py-2.5 text-[13px] text-[#B8F0CC]" style={at(1.8)}>
        <Check size={14} aria-hidden /> Asha said yes, 14:05
      </p>
      <p className="cs-pop flex items-center gap-2 rounded-[12px] border border-[#FFB35C]/40 bg-[#2A2013] px-4 py-2.5 text-[13px] text-[#FFD9A6]" style={at(3.6)}>
        <CircleAlert size={14} aria-hidden /> The file changed after that. Ask again.
      </p>
    </div>
  );
}

const JOBS: { title: string; body: string; go: [label: string, href: string]; wide: boolean; Clip: () => ReactNode }[] = [
  { title: "A pile of bills, one Excel sheet", body: "Drop in photos and PDFs of bills. Each row opens the bill it came from, so you can check it in a second.", go: ["Bills to Excel", toolHref("bills")], wide: true, Clip: BillsClip },
  { title: "Catch the mistake before they do", body: "Wrong totals, dates that don't exist, blanks you forgot and names spelled two ways.", go: ["Check a file", toolHref("check")], wide: false, Clip: CheckClip },
  { title: "They sent it back. What changed?", body: "Every amount, date and sentence that's different, even when they didn't say.", go: ["Compare two files", toolHref("compare")], wide: false, Clip: ChangedClip },
  { title: "Which payments have no bill?", body: "Your bank statement beside your bills: what's paid, what isn't, and what's missing.", go: ["Match bills", toolHref("match")], wide: true, Clip: MatchClip },
  { title: "Say what you spent. It's written down.", body: "Speak, type or add a photo of the bill. Crate sorts it, adds up the month and tells you before you pass your limit.", go: ["Open Money", "/app/money/"], wide: true, Clip: MoneyClip },
  { title: "Study from your own notes", body: "What matters, cards and a quiz, each showing the page it came from.", go: ["Make a study pack", toolHref("study")], wide: false, Clip: StudyClip },
  { title: "From a sheet of numbers to slides", body: "A report or a sheet becomes a real PowerPoint file, with charts drawn from the numbers in it.", go: ["Make slides", toolHref("slides")], wide: false, Clip: SlidesClip },
  { title: "A yes you can point to", body: "Share folders and tasks with your team. Every approval is signed, and shows if the file changed afterwards.", go: ["Start a team", "/app/team/"], wide: true, Clip: TeamClip },
];

export function Jobs() {
  return (
    <ul className="grid gap-4 lg:grid-cols-12">
      {JOBS.map((j) => (
        <Job key={j.title} {...j} />
      ))}
    </ul>
  );
}

function Job({ title, body, go, wide, Clip }: (typeof JOBS)[number]) {
  const stage = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !stage.current) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const next = () => setRun((n) => n + 1);
    const io = new IntersectionObserver(
      ([e]) => {
        clearInterval(timer);
        if (!e?.isIntersecting) return;
        next();
        timer = setInterval(next, LOOP_MS);
      },
      { threshold: 0.4 },
    );
    io.observe(stage.current);
    return () => {
      clearInterval(timer);
      io.disconnect();
    };
  }, []);
  return (
    <li className={cx("flex flex-col overflow-hidden rounded-[22px] border crate-smoke", wide ? "lg:col-span-7" : "lg:col-span-5")}>
      <div ref={stage} role="img" aria-label={`${go[0]}, shown working`} className="h-[270px] border-b border-white/[0.08] bg-black/25">
        <div key={run} aria-hidden className="h-full">
          <Clip />
        </div>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-white">{title}</h3>
        <p className="mt-1.5 max-w-[56ch] text-[15px] leading-[1.5] text-white/70">{body}</p>
        <Link href={go[1]} className="mt-auto inline-flex min-h-6 items-center gap-1.5 self-start rounded-xs pt-4 text-[14px] font-medium text-white outline-none hover:underline focus-visible:shadow-focus">
          {go[0]} <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    </li>
  );
}
