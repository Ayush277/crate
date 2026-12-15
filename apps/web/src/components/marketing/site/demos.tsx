import { FileTypeIcon } from "@crate/ui";
import { Check, FileText, Flag, Mic, StickyNote } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

/**
 * Short product demos, drawn in HTML and played with CSS. Each one is a few seconds of a real
 * Crate workflow, with nothing filmed or generated. Mounting a demo plays it from the start.
 */

const at = (t: number, extra?: Record<string, string | number>) => ({ "--t": `${t}s`, ...extra }) as CSSProperties;

function Pane({ title, ext, family, children, right }: { title: string; ext: string; family: Parameters<typeof FileTypeIcon>[0]["family"]; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[12px] border border-white/[0.1] bg-[#0F1117]">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-white/[0.07] px-3.5 text-[12.5px] text-white/80">
        <FileTypeIcon ext={ext} family={family} size={16} />
        {title}
        <span className="ml-auto flex items-center gap-1.5 font-mono text-[10.5px] text-[#7FE3A6]">{right ?? <><i className="size-1.5 rounded-full bg-[#7FE3A6]" /> SAVED</>}</span>
      </div>
      <div className="relative min-h-0 flex-1">{children}</div>
    </div>
  );
}

export function DocDemo() {
  return (
    <Pane title="Client proposal.cratedoc" ext="md" family="doc">
      <div className="h-24 bg-[linear-gradient(120deg,#2747D9,#0B1240)] cs-fade" style={at(0.1)} />
      <div className="px-8 py-5 text-white">
        <span className="cs-pop -mt-12 mb-4 grid size-14 place-items-center rounded-[12px] border border-white/15 bg-[#171A24] text-[#9DB0FF] shadow-lg" style={at(0.4)}>
          <FileText size={26} aria-hidden />
        </span>
        <h3 className="mt-1 text-[26px] font-semibold leading-[1.3] tracking-[-0.02em]">
          <span className="cs-type" style={at(0.6, { "--d": "0.9s", "--n": 15 })}>Client proposal</span>
        </h3>
        <p className="mt-3 text-[14px] text-white/60">
          <span className="cs-type" style={at(1.5, { "--d": "1.5s", "--n": 50 })}>Scope, timeline and cost for the website redesign.</span>
        </p>
        <ul className="mt-4 space-y-2 text-[14px] text-white/80">
          <li className="cs-pop flex items-center gap-2" style={at(3)}>
            <span className="grid size-4 place-items-center rounded-[4px] bg-[#2747D9]"><Check size={11} /></span> Send the first draft
          </li>
          <li className="cs-pop flex items-center gap-2" style={at(3.3)}>
            <span className="size-4 rounded-[4px] border border-white/30" /> Confirm the budget
          </li>
        </ul>
        <p className="mt-4 font-mono text-[13px] text-white/60">
          <span className="cs-type" style={at(3.8, { "--d": "0.9s", "--n": 24 })}>Design 12 days × 4500 = </span>
          <span className="cs-pop ml-1 rounded-[4px] bg-[#4A66F0]/35 px-1.5 text-white" style={at(4.8)}>54000</span>
          <span className="cs-fade ml-3 font-sans text-[11px] text-white/40" style={at(5.1)}>worked out as you type</span>
        </p>
        <div className="cs-pop absolute bottom-6 right-6 w-48 rounded-[10px] border border-white/10 bg-[#171A24] p-1.5 text-[12.5px] shadow-xl" style={at(5.8)}>
          <p className="px-2.5 pb-1 pt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/35">Insert</p>
          {["Today's date", "Current time", "Page break", "Table of contents"].map((m, i) => (
            <p key={m} className={`rounded-[6px] px-2.5 py-1.5 ${i === 1 ? "bg-[#2747D9]/30 text-white" : "text-white/60"}`}>
              {m}
            </p>
          ))}
        </div>
      </div>
    </Pane>
  );
}

export function SheetDemo() {
  const rows = [
    ["Month", "Income", "Spend", "Saved"],
    ["Jan", "52,000", "31,400", "20,600"],
    ["Feb", "52,000", "28,900", "23,100"],
    ["Mar", "54,500", "30,200", "24,300"],
  ];
  return (
    <Pane title="Budget 2026.xlsx" ext="xlsx" family="sheet">
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-3.5 py-2 font-mono text-[12px]">
        <span className="text-white">D5</span>
        <span className="text-[#9DB0FF]">
          <span className="cs-type cs-caret" style={at(0.5, { "--d": "1s", "--n": 12 })}>=SUM(D2:D4)</span>
        </span>
      </div>
      <div className="grid grid-cols-[32px_repeat(4,1fr)] text-[13px]">
        {["", "A", "B", "C", "D"].map((h) => (
          <span key={h} className="border-b border-r border-white/[0.06] bg-white/[0.02] py-1.5 text-center text-[11px] text-white/30">
            {h}
          </span>
        ))}
        {rows.map((r, i) => (
          <Row key={i} n={i + 1} cells={r} head={i === 0} />
        ))}
        <span className="border-b border-r border-white/[0.06] py-2 text-center text-[11px] text-white/30">5</span>
        <span className="col-span-3 border-b border-r border-white/[0.06] px-3 py-2 text-right text-white/40">Total saved</span>
        <span className="cs-pop border-b border-white/[0.06] px-3 py-2 font-medium text-white shadow-[inset_0_0_0_2px_#4A66F0]" style={at(1.7)}>
          68,000
        </span>
      </div>
      <div className="flex h-[150px] items-end gap-5 px-8 pb-6 pt-6">
        {[["Jan", 62], ["Feb", 70], ["Mar", 74]].map(([m, h], i) => (
          <div key={m} className="flex flex-1 flex-col items-center gap-2">
            <i className="cs-grow-y w-full max-w-[70px] rounded-t-[6px] bg-gradient-to-t from-[#2747D9]/40 to-[#4A66F0]" style={{ height: `${h}%`, ...at(2.4 + Number(i) * 0.15) }} />
            <span className="text-[11px] text-white/40">{m}</span>
          </div>
        ))}
        <p className="cs-fade self-start text-[12px] text-white/45" style={at(3.2)}>
          Chart from the selection, updated as numbers change
        </p>
      </div>
    </Pane>
  );
}

function Row({ n, cells, head }: { n: number; cells: string[]; head: boolean }) {
  return (
    <>
      <span className="border-b border-r border-white/[0.06] py-2 text-center text-[11px] text-white/30">{n}</span>
      {cells.map((c, j) => (
        <span key={j} className={`border-b border-r border-white/[0.06] px-3 py-2 ${head ? "font-medium text-[#C9D2FF]" : "text-white/70"}`}>
          {c}
        </span>
      ))}
    </>
  );
}

export function PdfDemo() {
  return (
    <Pane title="Lease agreement.pdf" ext="pdf" family="pdf" right={<span className="cs-fade text-[#7FE3A6]" style={at(5)}>● SAVED INTO THE PDF</span>}>
      <div className="grid h-full place-items-center bg-[#1A1C22] p-6">
        <div className="relative w-full max-w-[440px] rounded-[6px] bg-white p-7 pb-16 text-[#1f1f1f] shadow-2xl">
          <p className="text-[15px] font-semibold">Lease agreement, Flat 4B</p>
          <p className="mt-3 text-[12px] leading-6 text-[#555]">
            The tenant shall pay{" "}
            <span className="relative">
              <i className="cs-grow-x absolute inset-0 -z-0 rounded-[2px] bg-[#fff59d]" style={at(0.6, { "--d": "0.8s" })} />
              <span className="relative">rent of ₹38,000 on the first day</span>
            </span>{" "}
            of each month. The deposit is returned within <span className="relative">ten working days<i className="cs-grow-x absolute inset-x-0 -bottom-0.5 h-[2px] bg-[#c0392b]" style={at(1.6)} /></span> of the end of the tenancy.
          </p>
          <span className="cs-pop absolute right-4 top-16 w-36 rounded-[8px] border border-black/10 bg-white p-2 text-[11px] leading-4 shadow-lg" style={at(2.4)}>
            Ask about the parking space.
          </span>
          <svg className="absolute bottom-5 left-7 h-10 w-44" viewBox="0 0 160 32" fill="none">
            <path className="cs-draw" pathLength={1} style={at(3.2, { "--d": "1.3s" })} d="M4 24c18-14 30-14 40-4s22 8 36-6 30-8 40 2 22 6 36-4" stroke="#2747D9" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <span className="absolute bottom-5 right-6 text-[10px] text-[#888]">Signed on this device</span>
        </div>
      </div>
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1 rounded-[10px] border border-white/10 bg-[#17171A] p-1 text-[11px] text-white/65 shadow-xl">
        {["Highlight", "Note", "Sign"].map((t) => (
          <span key={t} className="rounded-[6px] px-2 py-1">
            {t}
          </span>
        ))}
        <span className="cs-pop rounded-[6px] bg-[#2747D9] px-2 py-1 font-medium text-white" style={at(4.6)}>
          Save to this PDF
        </span>
      </div>
    </Pane>
  );
}

export function CanvasDemo() {
  const node = "absolute flex items-center gap-2 rounded-[10px] border border-white/15 bg-[#151925] px-3 py-2 text-[12.5px] text-white shadow-lg";
  return (
    <Pane title="Launch plan.canvas" ext="json" family="code">
      <div className="absolute inset-0 [background-image:radial-gradient(rgb(255_255_255/0.08)_1px,transparent_1px)] [background-size:18px_18px]" />
      <svg className="absolute inset-0 h-full w-full" fill="none">
        <path className="cs-draw" pathLength={1} style={at(1.2)} d="M170 92 C 260 92, 260 190, 330 190" stroke="#4A66F0" strokeWidth="2" />
        <path className="cs-draw" pathLength={1} style={at(1.6)} d="M170 292 C 260 292, 260 210, 330 210" stroke="#9DB0FF" strokeWidth="1.5" strokeDasharray="5 5" />
        <path className="cs-draw" pathLength={1} style={at(2.4)} d="M520 200 C 580 200, 590 120, 640 110" stroke="#4A66F0" strokeWidth="2" />
      </svg>
      <span className={`${node} cs-pop left-[30px] top-[72px]`} style={at(0.2)}>
        <FileTypeIcon ext="docx" family="doc" size={16} /> Brief.docx
      </span>
      <span className={`${node} cs-pop left-[30px] top-[272px]`} style={at(0.45)}>
        <FileTypeIcon ext="xlsx" family="sheet" size={16} /> Costs.xlsx
      </span>
      <span className={`${node} cs-pop left-[330px] top-[176px] border-[#4A66F0] shadow-[0_0_24px_-4px_rgb(74_102_240/0.8)]`} style={at(0.8)}>
        <Flag size={14} aria-hidden className="text-[#9DB0FF]" /> Launch · March 3
      </span>
      <span className={`${node} cs-pop left-[640px] top-[92px] max-md:hidden`} style={at(2.6)}>
        <StickyNote size={14} aria-hidden className="text-[#9DB0FF]" /> Press notes
      </span>
      <span className="cs-pop absolute left-[205px] top-[118px] rounded-[5px] border border-[#4A66F0]/50 bg-[#0F1117] px-1.5 py-0.5 font-mono text-[10px] text-[#9DB0FF]" style={at(1.9)}>
        depends on
      </span>
      <p className="cs-fade absolute bottom-4 left-5 text-[12px] text-white/45" style={at(3.2)}>
        Files, notes and labelled links on one board. Saved as JSON Canvas, so Obsidian opens it too.
      </p>
    </Pane>
  );
}

export function PlannerDemo() {
  return (
    <Pane title="Planner · This week" ext="ics" family="code" right={<span className="text-white/45">FRI 14 MAR</span>}>
      <div className="p-5">
        <p className="flex items-center rounded-[10px] border border-white/15 bg-white/[0.03] px-3.5 py-2.5 text-[14px] text-white">
          <span className="cs-type cs-caret" style={at(0.4, { "--d": "1.4s", "--n": 19 })}>Call Sam friday 3pm</span>
          <span className="cs-pop ml-auto font-mono text-[11px] text-[#9DB0FF]" style={at(2)}>↵ Fri 15:00</span>
        </p>
        <div className="mt-5 grid grid-cols-[56px_1fr] gap-y-0 font-mono text-[11.5px] text-white/35">
          {["13:00", "14:00", "15:00", "16:00", "17:00"].map((h) => (
            <div key={h} className="contents">
              <span className="py-3">{h}</span>
              <span className="relative border-t border-dashed border-white/[0.08]">
                {h === "13:00" ? <span className="absolute inset-x-0 top-1.5 rounded-[6px] border-l-2 border-[#7FE3A6] bg-[#7FE3A6]/10 px-2.5 py-1.5 font-sans text-[12.5px] text-white/80">Lunch with Priya</span> : null}
                {h === "15:00" ? (
                  <span className="cs-drop absolute inset-x-0 top-1.5 rounded-[6px] border-l-2 border-[#4A66F0] bg-[#2747D9]/30 px-2.5 py-1.5 font-sans text-[12.5px] text-white" style={at(2.4)}>
                    Call Sam <span className="text-white/50">· reminder 10 min before</span>
                  </span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
        <p className="cs-fade mt-4 text-[12px] text-white/45" style={at(3.4)}>
          Type it the way you'd say it. Repeats, reminders and doodles on any day.
        </p>
      </div>
    </Pane>
  );
}

export function VoiceDemo() {
  return (
    <Pane title="Standup — 14 March.md" ext="md" family="doc" right={<span className="flex items-center gap-1.5 text-[#FF8A8D]"><i className="size-1.5 animate-pulse rounded-full bg-[#FF5A5F]" /> RECORDING</span>}>
      <div className="p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-[#2747D9] shadow-[0_0_24px_-2px_rgb(39_71_217/0.9)]">
            <Mic size={17} />
          </span>
          <div className="flex h-10 flex-1 items-center gap-[3px]">
            {Array.from({ length: 48 }, (_, i) => (
              <i key={i} className="cs-wave block w-full rounded-full bg-[#4A66F0]" style={{ height: `${25 + ((i * 37) % 70)}%`, ...at((i % 7) * 0.12) }} />
            ))}
          </div>
        </div>
        <div className="mt-5 space-y-2 text-[13px] leading-relaxed text-white/70">
          <p className="cs-fade" style={at(0.6)}><span className="font-mono text-[11px] text-white/35">[10:02]</span> Asha says the pricing page goes live on Monday.</p>
          <p className="cs-fade" style={at(1.4)}><span className="font-mono text-[11px] text-white/35">[10:04]</span> Ravi will send the screenshots to design by Friday.</p>
        </div>
        <div className="cs-pop mt-5 rounded-[10px] border border-white/[0.08] bg-white/[0.03] p-3.5" style={at(2.4)}>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/35">Summary · action items</p>
          <ul className="mt-2 space-y-1.5 text-[13px] text-white/85">
            <li className="cs-pop flex gap-2" style={at(2.8)}><span className="mt-0.5 size-3.5 rounded-[3px] border border-white/30" /> Ravi: screenshots to design, Friday</li>
            <li className="cs-pop flex gap-2" style={at(3.1)}><span className="mt-0.5 size-3.5 rounded-[3px] border border-white/30" /> Asha: pricing page live, Monday</li>
          </ul>
        </div>
        <p className="cs-fade mt-4 text-[12px] text-white/45" style={at(3.6)}>
          Records only after everyone agrees. Summary by the AI you choose, saved as a dated note.
        </p>
      </div>
    </Pane>
  );
}

export function AskDemo() {
  return (
    <Pane title="Ask your files" ext="txt" family="doc" right={<span className="text-white/45">CLAUDE · YOUR KEY</span>}>
      <div className="flex h-full flex-col justify-end gap-3 p-5 text-[13.5px]">
        <p className="cs-pop ml-auto rounded-[12px_12px_3px_12px] bg-[#1C2133] px-3.5 py-2 text-white" style={at(0.3)}>
          When does my lease end, and how much notice do I give?
        </p>
        <p className="cs-fade -mb-6 text-white/40" style={at(1)}>
          <span className="cs-dots"><i /><i /><i /></span>
        </p>
        <div className="cs-pop mr-10 rounded-[12px_12px_12px_3px] border border-[#4A66F0]/35 bg-[#2747D9]/15 px-3.5 py-3 leading-relaxed text-white/85" style={at(2.2)}>
          It ends on <b className="font-medium text-white">31 March 2027</b>. Either side can end it with <b className="font-medium text-white">two months&apos; written notice</b> after the first six months.
          <span className="mt-2 flex flex-wrap gap-1.5">
            {["Lease agreement.pdf · p. 1", "Lease agreement.pdf · p. 3"].map((c, i) => (
              <span key={c} className="cs-pop rounded-full border border-white/10 bg-[#0F1117] px-2 py-0.5 font-mono text-[10.5px] text-[#9DB0FF]" style={at(2.8 + i * 0.15)}>
                {c}
              </span>
            ))}
          </span>
        </div>
        <p className="cs-fade text-[12px] text-white/45" style={at(3.4)}>
          Answers come from your files, with the page they came from. Off until you choose an AI.
        </p>
      </div>
    </Pane>
  );
}

export const DEMOS = [
  { id: "docs", label: "Documents", line: "Write with banners, page icons, to-dos, tables and live maths.", Demo: DocDemo },
  { id: "sheets", label: "Spreadsheets", line: "Formulas, fills, charts and pivots. Opens and saves .xlsx.", Demo: SheetDemo },
  { id: "pdf", label: "PDFs", line: "Highlight, note and sign, then save the marks into the file.", Demo: PdfDemo },
  { id: "canvas", label: "Canvas", line: "Connect files and ideas on one board, like a mind map.", Demo: CanvasDemo },
  { id: "planner", label: "Planner", line: "Type a task the way you'd say it. It lands on the right hour.", Demo: PlannerDemo },
  { id: "voice", label: "Voice & meetings", line: "Speak instead of typing. Notes, summaries and action items.", Demo: VoiceDemo },
  { id: "ask", label: "Ask your files", line: "Questions answered from your own files, with sources.", Demo: AskDemo },
] as const;
