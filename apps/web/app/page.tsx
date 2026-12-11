import { FormatGlyph, Kbd } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import {
  ArrowRight,
  Bot,
  Command,
  FolderPlus,
  HardDrive,
  Laptop,
  PanelsTopLeft,
  PenLine,
  Repeat2,
  ShieldCheck,
  StickyNote,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { FloatingFormats, FormatMarquee, NewsPill, RotatingWords } from "@/components/marketing/hero-fx";
import { Wordmark } from "@/components/wordmark";

/* Fixed colours: the page is designed as light and dark bands regardless of the app's theme. */
const INK = "text-[#0A0A0A]";
const INK2 = "text-[#525252]";
const BLUE = "#2747D9";

const formats: { family: FileFamily; ext: string }[] = [
  { family: "sheet", ext: "xlsx" },
  { family: "doc", ext: "docx" },
  { family: "slide", ext: "pptx" },
  { family: "pdf", ext: "pdf" },
  { family: "sheet", ext: "csv" },
  { family: "code", ext: "json" },
  { family: "doc", ext: "md" },
  { family: "media", ext: "png" },
  { family: "archive", ext: "zip" },
  { family: "media", ext: "mp4" },
];

const faq = [
  { q: "Is Crate free?", a: "Yes, while it's in beta: no account, subscription or paid service. Paid plans with sign-in are coming soon; their prices haven't been set." },
  { q: "Where are my files stored?", a: "In your browser's own storage on this device, or on your Mac's disk in the desktop app. Nothing is uploaded. Clearing this site's data in your browser deletes what Crate stored." },
  { q: "Can I edit Word, Excel and PowerPoint files?", a: "Yes, with honest limits. Spreadsheets keep values, formulas, formats, merged cells, widths and notes, and Crate recalculates common functions. Word files can be edited in place; the first save rebuilds the file, so Word-only layout such as headers and page setup is lost, and Crate says so before you start. In PowerPoint decks you edit the words on slides and in speaker notes, and everything else in the file stays as it was." },
  { q: "Do my PDF marks stay in Crate or go into the PDF?", a: "Both are possible. Marks are kept beside the PDF while you work; “Save to this PDF” writes them into the file itself so any PDF reader shows them. You can also save a marked-up copy instead." },
  { q: "Is there a Mac app?", a: "Yes, built from the same code, with native Open and Save dialogs, Finder drag-in and connected folders. There's no signed download yet: for now it's built from source, and Apple's notarisation is a paid step that hasn't been taken." },
  { q: "Does Crate use AI?", a: "Not by itself. The Assistant pane puts the AI chat you already use (ChatGPT, Gemini, Claude, Perplexity or Copilot) beside your file: inside the panel in the Mac app, and in a window docked over the panel in a browser, because those sites don't allow being shown inside other pages. You sign in to them yourself; Crate sends nothing anywhere on its own." },
];

/* ---------------------------------------------------------------------------------------------
 * Product fragments: small, static slices of the real interface used as illustrations.
 */

function AppFrame() {
  const rows: (string | number)[][] = [
    ["Vendor", "Invoice", "Due", "Amount"],
    ["Northwind Paper", "INV-2041", "12 Oct", 1840],
    ["Atlas Freight", "INV-2042", "15 Oct", 3275.5],
    ["Kiln & Co.", "INV-2047", "18 Oct", 960],
    ["Harbor Print", "INV-2050", "21 Oct", 2410],
    ["Larch Studio", "INV-2053", "28 Oct", 4120],
    ["Total", "", "", 12605.5],
  ];
  return (
    <div aria-hidden className="overflow-hidden rounded-[18px] border border-white/10 bg-[#0F0F11] text-[12px] text-white/80 shadow-[0_0_0_4px_#F7F6F2,0_30px_80px_rgb(0_0_0/0.25)]">
      <div className="grid grid-cols-[200px_minmax(0,1fr)] max-md:grid-cols-1">
        <aside className="border-r border-white/[0.07] bg-[#0B0B0C] p-3 max-md:hidden">
          <div className="flex items-center gap-2 px-1.5 pb-3 font-semibold text-white">
            <span className="grid size-5 place-items-center rounded-[6px] bg-white/10">▢</span> Crate
          </div>
          <div className="mb-3 flex h-7 items-center justify-between rounded-[7px] border border-white/10 px-2 text-white/40">
            Search <span className="text-[10px]">⌘K</span>
          </div>
          {["Home", "Recent", "Starred", "Library", "Trash"].map((p) => (
            <div key={p} className={`rounded-[7px] px-2 py-1.5 ${p === "Library" ? "bg-white/[0.08] text-white" : "text-white/55"}`}>
              {p}
            </div>
          ))}
          <p className="mt-4 px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-white/30">Folders</p>
          {[
            ["Finance", 14],
            ["Thesis", 9],
            ["Client work", 23],
          ].map(([n, c]) => (
            <div key={n} className="flex justify-between rounded-[7px] px-2 py-1.5 text-white/55">
              {n} <span className="text-white/30">{c}</span>
            </div>
          ))}
        </aside>
        <div className="min-w-0">
          <div className="flex h-10 items-end gap-1 border-b border-white/[0.07] px-2">
            <span className="mb-1.5 grid size-6 place-items-center rounded-[6px] text-white/50">+</span>
            {["Q3 vendor invoices.xlsx", "Lease agreement.pdf", "Board update.pptx"].map((t, i) => (
              <span key={t} className={`flex h-8 min-w-0 items-center gap-2 truncate rounded-t-[8px] px-3 ${i === 0 ? "bg-[#17171A] text-white" : "text-white/45"}`}>
                {t}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] bg-[#17171A] px-4 py-2.5">
            <span className="text-[15px] font-semibold text-white">Q3 vendor invoices.xlsx</span>
            <span className="rounded-[5px] bg-[#1E8449]/25 px-1.5 py-0.5 text-[10px] font-medium text-[#6FDC9A]">Saved</span>
            <span className="ml-auto flex gap-1.5 text-white/50">
              {["Σ", "Functions", "Note", "Export"].map((b) => (
                <span key={b} className="rounded-[6px] border border-white/10 px-2 py-1">
                  {b}
                </span>
              ))}
            </span>
          </div>
          <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#131315] px-4 py-1.5 font-mono text-[11px]">
            <span className="w-8 text-white">D7</span>
            <span className="text-[#9DB0FF]">=SUM(D2:D6)</span>
          </div>
          <div className="overflow-hidden bg-[#131315]">
            <div className="grid grid-cols-[36px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)] font-mono text-[11px]">
              {["", "A", "B", "C", "D"].map((h) => (
                <div key={h} className="border-b border-r border-white/[0.06] bg-[#0F0F11] py-1 text-center text-white/35">
                  {h}
                </div>
              ))}
              {rows.map((r, i) => (
                <Row key={i} n={i + 1} cells={r} head={i === 0} total={i === rows.length - 1} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ n, cells, head, total }: { n: number; cells: (string | number)[]; head: boolean; total: boolean }) {
  return (
    <>
      <div className="border-b border-r border-white/[0.06] bg-[#0F0F11] py-1.5 pr-2 text-right text-white/30">{n}</div>
      {cells.map((c, j) => (
        <div
          key={j}
          className={`relative truncate border-b border-r border-white/[0.06] px-2 py-1.5 ${typeof c === "number" ? "text-right tabular-nums" : ""} ${head || total ? "font-semibold text-white" : "text-white/75"} ${total && j === 3 ? "shadow-[inset_0_0_0_2px_#7088FF] text-[#9DB0FF]" : ""}`}
        >
          {typeof c === "number" ? c.toLocaleString("en-GB", { minimumFractionDigits: 2 }) : c}
          {n === 3 && j === 3 ? <i className="absolute right-0 top-0 size-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-amber-400" /> : null}
        </div>
      ))}
    </>
  );
}

function PdfFragment() {
  return (
    <div aria-hidden className="relative mx-auto mt-8 w-full max-w-[540px] rounded-[10px] bg-white p-7 pb-14 pr-[13.5rem] max-sm:pr-7 text-[#1f1f1f] shadow-[0_20px_60px_rgb(0_0_0/0.5)]">
      <p className="text-[15px] font-semibold">Lease agreement, Flat 4B</p>
      <p className="mt-3 text-[11px] leading-5 text-[#555]">
        The tenant shall pay <mark className="rounded-[2px] bg-[#fff59d] px-0.5 text-[#1f1f1f]">rent of £1,450 on the first day</mark> of each month by bank transfer. The deposit is held in a
        government-approved scheme and returned within <span className="border-b-2 border-[#c0392b]">ten working days</span> of the end of the tenancy.
      </p>
      <p className="mt-2 text-[11px] leading-5 text-[#555]">Either party may end the agreement with two months&apos; written notice after the first six months.</p>
      <svg className="absolute bottom-6 left-8 h-8 w-40" viewBox="0 0 160 32" fill="none">
        <path d="M4 24c18-14 30-14 40-4s22 8 36-6 30-8 40 2 22 6 36-4" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="absolute right-[11.5rem] top-[4.6rem] grid size-6 place-items-center rounded-[5px] bg-[#f5a524] text-[11px] text-white shadow max-sm:hidden">✎</span>
      <span className="absolute right-4 top-[4.4rem] w-40 rounded-[8px] border border-black/10 bg-white p-2.5 text-[11px] leading-4 text-[#333] shadow-lg max-sm:hidden">Check with the agent whether the deposit scheme is DPS or TDS.</span>
      <div className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 whitespace-nowrap rounded-[10px] border border-white/10 bg-[#17171A] p-1.5 text-[10px] text-white/70 shadow-xl">
        {["Pen", "Highlight", "Note"].map((t) => (
          <span key={t} className="rounded-[6px] px-2 py-1">
            {t}
          </span>
        ))}
        <span className="rounded-[6px] bg-[#2747D9] px-2 py-1 font-medium text-white">Save to this PDF</span>
      </div>
    </div>
  );
}

function FormulaFragment() {
  return (
    <div aria-hidden className="mt-5 overflow-hidden rounded-[10px] border border-white/10 bg-[#131315] font-mono text-[11px]">
      <div className="flex gap-3 border-b border-white/[0.07] px-3 py-2">
        <span className="text-white">C4</span>
        <span className="text-[#9DB0FF]">=IF(B4&gt;A4,&quot;Over&quot;,&quot;OK&quot;)</span>
      </div>
      {[
        ["Budget", "Spent", "Status"],
        ["1,200", "980", "OK"],
        ["800", "1,040", "Over"],
      ].map((r, i) => (
        <div key={i} className="grid grid-cols-3 border-b border-white/[0.05] last:border-0">
          {r.map((c, j) => (
            <span key={j} className={`px-3 py-1.5 ${i === 0 ? "text-white/40" : c === "Over" ? "text-[#FF8A80]" : "text-white/75"} ${i === 2 && j === 2 ? "shadow-[inset_0_0_0_2px_#7088FF]" : ""}`}>
              {c}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

function TabsFragment() {
  return (
    <div aria-hidden className="mt-5 rounded-[10px] border border-white/10 bg-[#131315] p-2 text-[11px]">
      <div className="flex items-center gap-1">
        <span className="grid size-6 place-items-center rounded-[6px] bg-white/[0.06] text-white/60">+</span>
        <span className="rounded-[6px] bg-white/[0.1] px-2 py-1 text-white">Thesis draft.docx</span>
        <span className="rounded-[6px] px-2 py-1 text-white/40">notes.md</span>
        <span className="ml-auto rounded-[6px] border border-white/10 px-2 py-1 text-white/50">Close others</span>
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-[8px] border border-dashed border-white/15 px-3 py-2 text-white/55">
        <FolderPlus size={13} /> New folder with these 3 files…
      </div>
    </div>
  );
}

function Bento({ className, title, body, children, tone = "dark", delay = 0 }: { className?: string; title: string; body: string; children?: ReactNode; tone?: "dark" | "accent"; delay?: number }) {
  return (
    <div
      data-reveal
      data-reveal-delay={delay}
      data-spot
      data-tilt="4"
      style={{ ["--spot" as string]: tone === "accent" ? "rgb(255 255 255 / 0.18)" : "rgb(77 107 255 / 0.16)" }}
      className={`relative overflow-hidden rounded-[18px] p-6 ${tone === "accent" ? "bg-[#2747D9] text-white" : "border border-white/[0.08] bg-[#141416] text-white"} ${className ?? ""}`}
    >
      <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h3>
      <p className={`mt-1.5 max-w-[42ch] text-[14px] leading-[1.45] ${tone === "accent" ? "text-white/80" : "text-white/55"}`}>{body}</p>
      {children}
    </div>
  );
}

const story: { icon: ReactNode; title: string; body: string; shot: ReactNode }[] = [
  {
    icon: <HardDrive size={16} />,
    title: "Bring files in",
    body: "Drop files or whole folders onto the window, or connect a folder on your disk. Crate reads them where they are; nothing is uploaded.",
    shot: (
      <div className="grid gap-1.5 text-[12px]">
        {[
          ["xlsx", "sheet", "Q3 vendor invoices.xlsx", "248 KB"],
          ["pdf", "pdf", "Lease agreement, Flat 4B.pdf", "1.8 MB"],
          ["docx", "doc", "Thesis draft v7.docx", "611 KB"],
          ["pptx", "slide", "Board update, November.pptx", "6.4 MB"],
        ].map(([ext, fam, name, size]) => (
          <div key={name} className="flex items-center gap-3 rounded-[10px] border border-black/[0.06] bg-white px-3 py-2">
            <FormatGlyph family={fam as FileFamily} ext={ext!} className="w-12 shrink-0" />
            <span className={`truncate ${INK}`}>{name}</span>
            <span className={`ml-auto font-mono text-[11px] ${INK2}`}>{size}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    icon: <PenLine size={16} />,
    title: "Open and edit in place",
    body: "Each kind of file opens in a studio built for it: formulas in spreadsheets, fonts and alignment in documents, words on slides, marks on PDFs.",
    shot: (
      <div className="rounded-[12px] border border-black/[0.06] bg-white p-4 text-[12px]">
        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px] text-[#525252]">
          {["Georgia", "14", "B", "I", "U", "A", "≡", "Note", "Find"].map((b) => (
            <span key={b} className="rounded-[6px] border border-black/10 px-2 py-0.5">
              {b}
            </span>
          ))}
        </div>
        <p className="text-center font-serif text-[18px] text-[#1f5fbf]">Chapter 3: Methods</p>
        <p className={`mt-2 leading-6 ${INK2}`}>
          Interviews were held with <span className="border-b-2 border-[#f5a524] bg-[#f5a524]/15">twelve participants</span> over four weeks, and each was
          <mark className="mx-1 rounded-[2px] bg-[#c8f7c5] px-0.5">recorded with consent</mark>.
        </p>
      </div>
    ),
  },
  {
    icon: <StickyNote size={16} />,
    title: "Mark it up",
    body: "Right-click anywhere to leave a note: on a PDF page, a spreadsheet cell or a word in a document. Notes travel with the file as real comments.",
    shot: (
      <div className="relative rounded-[12px] border border-black/[0.06] bg-white p-4 text-[12px]">
        <p className={`leading-6 ${INK2}`}>
          Revenue grew <mark className="rounded-[2px] bg-[#fff59d] px-0.5">twelve percent</mark> while costs stayed flat.
        </p>
        <div className="absolute left-36 top-11 w-48 rounded-[10px] border border-black/10 bg-white p-1 text-[12px] shadow-xl">
          {["Add note here", "Highlight selected text", "Underline selected text", "Copy text"].map((m, i) => (
            <div key={m} className={`rounded-[7px] px-2.5 py-1.5 ${i === 1 ? "bg-[#2747D9]/10 text-[#2747D9]" : INK}`}>
              {m}
            </div>
          ))}
        </div>
        <div className="h-28" />
      </div>
    ),
  },
  {
    icon: <Repeat2 size={16} />,
    title: "Save it the way you need",
    body: "Save back into the same file, or export: PDF pages to images, workbooks to CSV, documents to Word or Markdown. Crate lists what a format can't keep before you export.",
    shot: (
      <div className="grid gap-2 text-[12px]">
        {[
          ["xlsx", "csv", "One CSV per sheet"],
          ["pdf", "png", "Every page as an image"],
          ["md", "docx", "Headings, lists, tables, links"],
        ].map(([a, b, note]) => (
          <div key={a} className="flex items-center gap-3 rounded-[10px] border border-black/[0.06] bg-white px-3 py-2.5">
            <span className="rounded-[6px] bg-[#F1F0EC] px-2 py-0.5 font-mono text-[11px] uppercase text-[#404040]">{a}</span>
            <ArrowRight size={13} className="text-[#A1A1A1]" />
            <span className="rounded-[6px] bg-[#2747D9]/10 px-2 py-0.5 font-mono text-[11px] uppercase text-[#2747D9]">{b}</span>
            <span className={`ml-auto ${INK2}`}>{note}</span>
          </div>
        ))}
      </div>
    ),
  },
];

export default function HomePage() {
  return (
    <div className="min-h-dvh bg-[#F7F6F2]">
      <div className="absolute inset-x-0 top-0 -z-0 h-[980px] overflow-hidden" aria-hidden>
        {/* Crate's own backdrop: a faint grid of file "cells" fading out, with a soft blue light below. */}
        <div data-depth style={{ ["--depth" as string]: -10 }} className="absolute inset-0 [background-image:linear-gradient(#0000000d_1px,transparent_1px),linear-gradient(90deg,#0000000d_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_55%_at_50%_38%,#000_20%,transparent_75%)]" />
        <div className="crate-aurora absolute left-1/2 top-[430px] h-[520px] w-[1100px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D933,transparent)]" />
        <div className="crate-aurora absolute left-[15%] top-[120px] h-[320px] w-[420px] rounded-[50%] bg-[radial-gradient(closest-side,#8B5CF61f,transparent)]" style={{ animationDelay: "-5s" }} />
      </div>
      <SiteHeader />
      <RevealOnScroll />
      <main className="relative">
        <FloatingFormats />
        <section id="home" data-spot style={{ ["--spot-size" as string]: "560px", ["--spot" as string]: "#2747D91a" }} className="relative mx-auto max-w-[1180px] rounded-[40px] px-5 pb-14 pt-16 text-center md:px-8 md:pt-24">
          <div className="crate-enter mb-6 flex justify-center">
            <span data-depth style={{ ["--depth" as string]: 8 }} className="grid size-16 place-items-center rounded-[20px] border border-black/[0.06] bg-white shadow-[0_12px_30px_rgb(39_71_217/0.18)]">
              <Wordmark compact animate size={34} />
            </span>
          </div>
          <NewsPill />
          <h1 style={{ animationDelay: "80ms" }} className={`crate-enter mx-auto mt-6 max-w-[16ch] text-[clamp(42px,6.2vw,72px)] font-semibold leading-[1] tracking-[-0.045em] text-balance ${INK}`}>
            <span className="sr-only">All your files, opened and edited in one place</span>
            <span aria-hidden>
              All your{" "}
              <span className="whitespace-nowrap">
                <RotatingWords words={["files", "PDFs", "spreadsheets", "documents", "slides", "notes"]} />,
              </span>{" "}
              opened and edited in one place
            </span>
          </h1>
          <p style={{ animationDelay: "160ms" }} className={`crate-enter mx-auto mt-5 max-w-[52ch] text-[clamp(17px,1.6vw,20px)] leading-[1.45] ${INK2}`}>
            Spreadsheets, documents, slides, PDFs and data files in one calm workspace. Local-first: your files never leave your device.
          </p>
          <div style={{ animationDelay: "240ms" }} className="crate-enter mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/app/" data-magnet="0.25" className="crate-shine inline-flex h-11 items-center gap-2 rounded-[12px] bg-[#0A0A0A] px-5 text-[15px] font-medium text-white shadow-[0_6px_16px_rgb(0_0_0/0.18)] outline-none hover:bg-[#262626] focus-visible:shadow-focus">
              Open Crate <ArrowRight size={15} aria-hidden />
            </Link>
            <Link href="/formats/" data-magnet="0.25" className="inline-flex h-11 items-center rounded-[12px] border border-black/10 bg-white px-5 text-[15px] font-medium text-[#0A0A0A] outline-none hover:bg-[#FAFAFA] focus-visible:shadow-focus">
              See every format
            </Link>
          </div>
          <p className={`mt-4 text-[13px] ${INK2}`}>Free · No account · Works offline</p>
        </section>

        <section aria-label="Crate, showing a spreadsheet with a formula" style={{ animationDelay: "320ms" }} className="crate-enter mx-auto max-w-[1180px] px-3 md:px-8">
          <div data-tilt="3">
            <AppFrame />
          </div>
        </section>

        <section data-reveal aria-labelledby="formats-strip" className="mx-auto max-w-[1180px] px-5 pb-16 pt-20 text-center md:px-8">
          <h2 id="formats-strip" className={`text-[14px] font-medium ${INK2}`}>
            Opens the files you already have
          </h2>
          <FormatMarquee formats={formats} />
        </section>

        {/* Horizon: the light half of the page turns into the dark half. */}
        <div aria-hidden className="relative h-40 overflow-hidden bg-[linear-gradient(#F7F6F2,#0B0B0C)]">
          <div className="absolute inset-x-[-10%] bottom-[-60px] h-[140px] rounded-[50%] bg-[radial-gradient(closest-side,#4D6BFF99,transparent)] blur-md" />
        </div>

        <section id="features" className="bg-[#0B0B0C] pb-24 text-white">
          <div className="mx-auto max-w-[1180px] px-5 md:px-8">
            <div className="mx-auto max-w-[860px] pt-10 text-center">
              <h2 className="text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance">Everything a file needs, nothing it doesn&apos;t</h2>
              <p className="mx-auto mt-4 max-w-[56ch] text-[17px] leading-[1.5] text-white/55">Read, edit, annotate, convert and organise, all without uploading a byte.</p>
            </div>

            <div className="mt-14 grid gap-4 md:grid-cols-3 md:grid-rows-[auto_auto]">
              <Bento className="md:col-span-2 md:row-span-2" title="Mark up PDFs, then save into the file" body="Pen, highlighter, shapes, text and sticky notes you can drag anywhere. Bookmark pages, then save the marks into the same PDF, or keep a copy.">
                <PdfFragment />
              </Bento>
              <Bento delay={80} title="Spreadsheets that calculate" body="A formula bar with 70+ functions including VLOOKUP, XLOOKUP and SUMIFS, recalculated as you type. Charts, fill down and cell notes.">
                <FormulaFragment />
              </Bento>
              <Bento delay={160} tone="accent" title="Local-first by default" body="Crate is a workspace on your device, not a cloud drive.">
                <ul className="mt-5 grid gap-2 text-[13px]">
                  {[
                    [<ShieldCheck key="a" size={14} />, "No account, ever"],
                    [<HardDrive key="b" size={14} />, "Nothing uploaded"],
                    [<WifiOff key="c" size={14} />, "Works offline"],
                  ].map(([icon, text]) => (
                    <li key={String(text)} className="flex items-center gap-2 rounded-[10px] bg-white/[0.12] px-3 py-2">
                      {icon} {text}
                    </li>
                  ))}
                </ul>
              </Bento>
              <Bento delay={120} className="md:col-span-3" title="Tabs, split view and a tidy library" body="Open files in tabs or side by side, pin what you use to the sidebar, colour your folders, and gather scattered files into a new folder in one step.">
                <TabsFragment />
              </Bento>
            </div>

            <ul className="mt-16 grid gap-8 border-t border-white/[0.08] pt-10 sm:grid-cols-2 lg:grid-cols-4">
              {[
                [<Command key="k" size={18} />, "Keyboard first", "Every action is one palette away."],
                [<PanelsTopLeft key="p" size={18} />, "Details on demand", "Show or hide the details panel when you need the space."],
                [<Bot key="b" size={18} />, "Your own AI", "Copy text to the chat you already use and paste the answer back."],
                [<Laptop key="l" size={18} />, "Web and Mac", "The same workspace in the browser or as a Mac app."],
              ].map(([icon, title, body]) => (
                <li key={String(title)}>
                  <span className="grid size-9 place-items-center rounded-[10px] border border-white/10 bg-white/[0.04] text-white/80">{icon}</span>
                  <h3 className="mt-4 text-[15px] font-semibold">{title}</h3>
                  <p className="mt-1 text-[14px] leading-[1.45] text-white/50">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section data-reveal id="how" className="bg-[#F7F6F2]">
          <div className="mx-auto grid max-w-[1180px] gap-12 px-5 py-24 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:px-8">
            <div className="md:sticky md:top-28 md:self-start">
              <h2 className={`text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance ${INK}`}>From a messy folder to finished work</h2>
              <p className={`mt-4 max-w-[44ch] text-[17px] leading-[1.5] ${INK2}`}>Four steps, one window. No converting back and forth between apps.</p>
              <ol className="mt-8 space-y-1">
                {story.map((s, i) => (
                  <li key={s.title} className="flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] font-medium text-[#262626]">
                    <span className="grid size-8 place-items-center rounded-[9px] border border-black/[0.08] bg-white text-[#2747D9]">{s.icon}</span>
                    <span className="text-[#A1A1A1]">0{i + 1}</span> {s.title}
                  </li>
                ))}
              </ol>
              <Link href="/app/" className="mt-8 inline-flex h-11 items-center gap-2 rounded-[12px] bg-[#0A0A0A] px-5 text-[15px] font-medium text-white hover:bg-[#262626]">
                Try it now <ArrowRight size={15} aria-hidden />
              </Link>
            </div>
            <div className="space-y-6">
              {story.map((s, i) => (
                <article key={s.title} className="rounded-[18px] border border-black/[0.06] bg-[#EFEDE7] p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
                  <p className="text-[12px] font-medium text-[#2747D9]">Step 0{i + 1}</p>
                  <h3 className={`mt-1 text-[20px] font-semibold tracking-[-0.015em] ${INK}`}>{s.title}</h3>
                  <p className={`mt-1.5 max-w-[56ch] text-[15px] leading-[1.5] ${INK2}`}>{s.body}</p>
                  <div className="mt-5">{s.shot}</div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section data-reveal id="studios" className="border-t border-black/[0.06] bg-white">
          <div className="mx-auto max-w-[1180px] px-5 py-24 md:px-8">
            <h2 className={`max-w-[18ch] text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance ${INK}`}>A studio for each kind of file</h2>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ["sheet", "xlsx", "Spreadsheets", "Excel, ODS, CSV and TSV. Formulas, notes, sheets, sorting, filters."],
                ["doc", "docx", "Documents", "Word files and Crate documents. Fonts, colours, alignment, tables, notes, find and replace."],
                ["slide", "pptx", "Presentations", "PowerPoint preview, present mode, and editing of slide text and speaker notes."],
                ["pdf", "pdf", "PDFs", "Read, search, select text, annotate, rotate, split, merge and extract pages."],
                ["code", "json", "Data and code", "JSON, YAML, XML, SQL, logs and source with tree views and highlighting. Never executed."],
                ["media", "mp4", "Images and media", "Images, audio and video your browser can play; ZIP archives listed and extracted safely."],
              ].map(([fam, ext, title, body]) => (
                <div key={title} className="rounded-[16px] border border-black/[0.07] bg-[#FAFAF8] p-5">
                  <FormatGlyph family={fam as FileFamily} ext={ext!} className="w-14" />
                  <h3 className={`mt-4 text-[16px] font-semibold ${INK}`}>{title}</h3>
                  <p className={`mt-1 text-[14px] leading-[1.5] ${INK2}`}>{body}</p>
                </div>
              ))}
            </div>
            <p className={`mt-6 text-[13px] ${INK2}`}>
              Every studio says what it can&apos;t keep before you save or export. <Link href="/formats/" className="font-medium text-[#2747D9] underline underline-offset-2">Read the format plan</Link>.
            </p>
          </div>
        </section>

        <section data-reveal id="pricing" aria-labelledby="pricing-title" className="border-t border-black/[0.06] bg-white">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-6 px-5 py-14 md:px-8">
            <div>
              <p className="inline-flex items-center gap-2 text-[13px] font-medium text-[#2747D9]">
                Pricing <span className="rounded-full bg-[#2747D9]/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider">Soon</span>
              </p>
              <h2 id="pricing-title" className={`mt-1 text-[clamp(24px,3vw,34px)] font-semibold tracking-[-0.03em] ${INK}`}>Free while in beta. Plans with sign-in are coming soon.</h2>
              <p className={`mt-2 max-w-[60ch] text-[15px] ${INK2}`}>Prices haven&apos;t been set. Today everything works without an account or payment.</p>
            </div>
            <Link href="/pricing/" data-magnet="0.25" className="inline-flex h-11 items-center gap-2 rounded-[12px] border border-black/10 bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-[#FAFAFA]">
              See pricing <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </section>

        <section data-reveal id="faq" className="bg-[#F7F6F2]">
          <div className="mx-auto grid max-w-[1180px] gap-10 px-5 py-24 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:px-8">
            <div>
              <h2 className={`text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance ${INK}`}>Questions</h2>
              <p className={`mt-4 max-w-[36ch] text-[16px] ${INK2}`}>
                Straight answers, including the limits. Shortcuts: <Kbd keys={["⌘", "K"]} /> opens everything.
              </p>
            </div>
            <div className="space-y-2">
              {faq.map((f) => (
                <details key={f.q} className="group rounded-[14px] border border-black/[0.07] bg-white px-5 py-4 open:shadow-[0_2px_8px_rgb(0_0_0/0.04)]">
                  <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-xs text-[16px] font-medium outline-none focus-visible:shadow-focus [&::-webkit-details-marker]:hidden ${INK}`}>
                    {f.q}
                    <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-[#F1F0EC] text-[#525252] transition-transform duration-200 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className={`mt-2 max-w-[62ch] text-[15px] leading-[1.55] ${INK2}`}>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden bg-[#0B0B0C] text-center text-white">
          <div aria-hidden className="absolute left-1/2 top-[-120px] h-[300px] w-[900px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D966,transparent)]" />
          <div className="relative mx-auto max-w-[1180px] px-5 py-28 md:px-8">
            <span className="mx-auto grid size-14 place-items-center rounded-[18px] border border-white/10 bg-white/[0.04] text-white" data-depth style={{ ["--depth" as string]: 10 }}>
              <Wordmark compact animate size={30} className="!text-white" />
            </span>
            <h2 className="mx-auto mt-5 max-w-[16ch] text-[clamp(34px,4.6vw,56px)] font-semibold leading-[1] tracking-[-0.04em]">Open your first file in seconds</h2>
            <p className="mx-auto mt-4 max-w-[44ch] text-[17px] text-white/55">No sign-up, no install. Drop a file on the window and start.</p>
            <Link href="/app/" data-magnet="0.25" className="crate-shine mt-8 inline-flex h-11 items-center gap-2 rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-white/90">
              Open Crate <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
