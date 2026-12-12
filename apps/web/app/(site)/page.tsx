import { defaultRelay } from "@/lib/live/default-relay";
import { FormatGlyph, Kbd } from "@crate/ui";
import { accountsEnabled } from "@/lib/account/config";
import type { FileFamily } from "@crate/design-system";
import {
  ArrowRight,
  Bot,
  Command,
  FolderPlus,
  HardDrive,
  Languages,
  Laptop,
  Lock,
  PanelsTopLeft,
  PenLine,
  Printer,
  Repeat2,
  Search,
  ShieldCheck,
  SpellCheck,
  StickyNote,
  WifiOff,
  Link2,
  UserRound,
  Star,
  Gauge,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { FormatMarquee, NewsPill, Ticker } from "@/components/marketing/hero-fx";
import { LighterSection } from "@/components/marketing/lighter";
import { AccountSection } from "@/components/marketing/account-section";
import { LivePreview } from "@/components/marketing/live-preview";
import { Wordmark } from "@/components/wordmark";
import { FeedbackWall } from "@/components/account/feedback-wall";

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
  { q: "Is Crate free?", a: "Yes, while it's in beta: no subscription or paid service, and no account needed. Paid plans are coming soon; their prices haven't been set." },
  { q: "Do I need an account?", a: accountsEnabled ? "You can open two files without one. Signing up is free with one Google button and unlocks everything: every file, live editing, short links, PDF tools, convert, Ask, Extract and Team, plus a profile (name, what you do, organisation, a picture or GIF) and feedback. Your files are never uploaded to your account, and AI keys stay on each device. You can delete the account any time." : "No. Everything works without one, and nothing is uploaded. Optional sign-in with Google, for a profile and to rate Crate, is coming soon." },
  { q: "How much memory does Crate use?", a: "Little. Crate runs in a browser tab or as a 9 MB Mac app; right after launch the Mac app used about 0.2 GB on a MacBook Air. Microsoft 365 lists 4 GB of memory as its minimum, WPS Office and ONLYOFFICE 2 GB, LibreOffice 512 MB. Like any app, Crate uses more with big files open." },
  { q: "Where are my files stored?", a: "In your browser's own storage on this device, or on your Mac's disk in the desktop app. Nothing is uploaded. Clearing this site's data in your browser deletes what Crate stored." },
  { q: "Can I edit Word, Excel and PowerPoint files?", a: "Yes, with honest limits. Spreadsheets keep values, formulas, formats, merged cells, widths and notes, and Crate recalculates common functions. Word files can be edited in place; the first save rebuilds the file, so Word-only layout such as headers and page setup is lost, and Crate says so before you start. In PowerPoint decks you edit the words on slides and in speaker notes, and everything else in the file stays as it was." },
  { q: "Do my PDF marks stay in Crate or go into the PDF?", a: "Both are possible. Marks are kept beside the PDF while you work; “Save to this PDF” writes them into the file itself so any PDF reader shows them. You can also save a marked-up copy instead." },
  { q: "Is there a Mac app?", a: "Yes, built from the same code, with native Open and Save dialogs, Finder drag-in and connected folders. There's no signed download yet: for now it's built from source, and Apple's notarisation is a paid step that hasn't been taken." },
  { q: "Does Crate use AI?", a: "Only if you choose one. Search inside files and reading scans (OCR) run on your device with no AI. Ask your files and Extract to spreadsheet need an AI you pick in Settings: Claude with your own Anthropic API key, which sends the question and the passages shown under the answer (or, for Extract, each chosen file's text) to Anthropic; or a model on your own computer with Ollama, where nothing leaves the device. Crate runs no AI service and sees none of it. The Assistant pane also puts the AI chat you already use beside your file; you sign in to it yourself." },
  { q: "Can I share a file?", a: accountsEnabled ? "Yes, read-only, two ways. A long link carries the file inside it (the part after #, which browsers never send to a server), so nothing is uploaded. With an account you can also make a short link of about 60 characters: the file is encrypted on your device first and the key is only in the link, so Crate's account service stores bytes it can't read. You can delete a short link any time." : "Yes, as a read-only link. The file is compressed into the link itself (the part after #, which browsers never send to a server), so nothing is uploaded and anyone with the link can open it." },
  { q: "Can my team edit together?", a: `Yes: Crate documents, Word files, spreadsheets (Excel, CSV, TSV), PDFs (everyone's marks), Markdown, text and code. Choose Live on a file and send an edit or view-only link; everyone sees changes and cursors as they happen. Changes are encrypted on each device before they reach the relay, which can't read them. ${defaultRelay ? "Crate's shared relay is ready to use, or your team can run its own (one command)" : "Your team runs the relay (one command)"}, and each person keeps their own copy of the file.` },
  { q: "Is Crate available in my language?", a: "Menus, navigation, the library and settings are in English, Hindi, Spanish and French (Settings → Appearance → Language). Longer messages are still in English for now. Spell check uses your browser's own dictionaries, so it follows the languages your browser has." },
  { q: "Does Crate track me?", a: "The website counts page visits with Vercel Web Analytics, which uses no cookies and records only the page's path, never your files, their names or what's in them. The Mac app sends nothing." },
];

/* ---------------------------------------------------------------------------------------------
 * Product fragments: small, static slices of the real interface used as illustrations.
 */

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

function LiveFragment() {
  return (
    <div aria-hidden className="mt-5 rounded-[10px] border border-white/10 bg-[#131315] text-[11px]">
      <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2 text-white/60">
        <span className="size-2 rounded-full bg-[#3FCF8E]" /> Live · 3 connected
        <span className="ml-auto flex -space-x-1.5">
          {[
            ["A", "#2f6fdb"],
            ["B", "#d9480f"],
            ["M", "#2b8a3e"],
          ].map(([l, c]) => (
            <span key={l} style={{ background: c }} className="grid size-5 place-items-center rounded-full text-[10px] font-semibold text-white ring-2 ring-[#131315]">
              {l}
            </span>
          ))}
        </span>
      </div>
      <div className="flex gap-1 px-3 pt-3">
        {["Doc", "Sheet", "PDF", "Word", "Code"].map((k, i) => (
          <span key={k} className="crate-live-chip rounded-[5px] border border-white/10 px-1.5 py-0.5 text-[10px] text-white/60" style={{ animationDelay: `${i * 1.2}s` }}>
            {k}
          </span>
        ))}
      </div>
      <div className="mx-3 mt-3 grid grid-cols-[1fr_1fr_1fr] overflow-hidden rounded-[6px] border border-white/10 font-mono text-[10px] text-white/60">
        {["Item", "Qty", "Total", "Paper", "12", "=B2*4"].map((c, i) => (
          <span key={i} className={`relative border-b border-r border-white/[0.06] px-2 py-1 ${i === 4 ? "crate-live-cell" : ""}`}>
            {c}
            {i === 4 ? <span className="absolute -top-[13px] right-1 rounded-[3px] bg-[#2b8a3e] px-1 text-[8px] leading-3 text-white">Mia</span> : null}
          </span>
        ))}
      </div>
      <p className="px-3 pb-3 pt-4 leading-6 text-white/75">
        Launch checklist for the beta.
        <br />
        Ben: I&apos;ll write the release notes
        <span className="relative mx-px inline-block h-4 w-[2px] translate-y-0.5 bg-[#d9480f]">
          <span className="absolute -top-4 left-0 whitespace-nowrap rounded-[4px] bg-[#d9480f] px-1 text-[9px] leading-4 text-white">Ben</span>
        </span>
      </p>
      <div className="flex items-center gap-1.5 border-t border-white/[0.07] px-3 py-2 text-white/45">
        <Lock size={11} /> Encrypted before it leaves each device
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
    body: "Save back into the same file, or export: PDFs to Word, PDF pages to images, workbooks to CSV, documents to Word, Markdown or a printed PDF. Crate lists what a format can't keep before you export.",
    shot: (
      <div className="grid gap-2 text-[12px]">
        {[
          ["xlsx", "csv", "One CSV per sheet"],
          ["pdf", "docx", "The text, scans read with OCR"],
          ["pdf", "png", "Every page as an image"],
          ["md", "docx", "Headings, lists, tables, links"],
        ].map(([a, b, note]) => (
          <div key={`${a}-${b}`} className="flex items-center gap-3 rounded-[10px] border border-black/[0.06] bg-white px-3 py-2.5">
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
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[980px] overflow-hidden" aria-hidden>
        {/* Crate's own backdrop: a faint grid of file "cells" fading out, with a soft blue light below. */}
        <div className="absolute inset-0 [background-image:linear-gradient(#0000000d_1px,transparent_1px),linear-gradient(90deg,#0000000d_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_55%_at_50%_38%,#000_20%,transparent_75%)]" />
        <div className="absolute left-1/2 top-[430px] h-[520px] w-[1100px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D933,transparent)]" />
      </div>
      <RevealOnScroll />
      <main className="relative">
        <section id="home" className="relative mx-auto max-w-[1180px] px-5 pb-14 pt-16 text-center md:px-8 md:pt-24">
          <NewsPill />
          <h1 style={{ animationDelay: "80ms" }} className={`crate-enter mx-auto mt-6 text-[clamp(40px,6vw,72px)] font-semibold leading-[1.02] tracking-[-0.045em] ${INK}`}>
            <span className="sr-only">All your files, opened and edited in one place</span>
            <span aria-hidden className="block whitespace-nowrap">
              All your <Ticker words={["files", "PDFs", "spreadsheets", "documents", "slides"]} className="text-[#2747D9]" />
            </span>
            <span aria-hidden className="block text-balance">opened and edited in one place</span>
          </h1>
          <p style={{ animationDelay: "160ms" }} className={`crate-enter mx-auto mt-5 max-w-[52ch] text-[clamp(17px,1.6vw,20px)] leading-[1.45] ${INK2}`}>
            Spreadsheets, documents, slides, PDFs and data files in one calm workspace. Local-first: your files stay on your device unless you choose to send them.
          </p>
          <div style={{ animationDelay: "240ms" }} className="crate-enter mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/app/" data-magnet="0.25" className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-[#0A0A0A] px-5 text-[15px] font-medium text-white shadow-[0_6px_16px_rgb(0_0_0/0.18)] outline-none hover:bg-[#262626] focus-visible:shadow-focus">
              Open Crate <ArrowRight size={15} aria-hidden />
            </Link>
            <Link href="/formats/" data-magnet="0.25" className="inline-flex h-11 items-center rounded-[12px] border border-black/10 bg-white px-5 text-[15px] font-medium text-[#0A0A0A] outline-none hover:bg-[#FAFAFA] focus-visible:shadow-focus">
              See every format
            </Link>
          </div>
          <p className={`mt-4 text-[13px] ${INK2}`}>{accountsEnabled ? "Free · Try 2 files without signing up · Works offline" : "Free · No account needed · Works offline"}</p>
        </section>

        <section aria-label="A working preview of Crate" style={{ animationDelay: "320ms" }} className="crate-enter mx-auto max-w-[1180px] px-3 md:px-8">
          <LivePreview />
        </section>

        <section data-reveal aria-labelledby="formats-strip" className="mx-auto max-w-[1180px] px-5 pb-16 pt-20 text-center md:px-8">
          <h2 id="formats-strip" className={`text-[14px] font-medium ${INK2}`}>
            Opens the files you already have
          </h2>
          <FormatMarquee formats={formats} />
        </section>

        {/* The dark half of the page is a rounded panel that rises out of the light page as it scrolls in. */}
        <section id="features" className="px-2 md:px-3">
          <div className="crate-panel relative overflow-hidden rounded-[28px] bg-[#0B0B0C] pb-24 pt-20 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] md:rounded-[44px] md:pt-24">
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[min(1100px,120%)] -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#3B5BFF59,transparent)]" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgb(140_160_255/0.55),transparent)]" />
          <div className="relative mx-auto max-w-[1180px] px-5 md:px-8">
            <div className="mx-auto max-w-[860px] text-center">
              <h2 className="text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance">Everything a file needs, nothing it doesn&apos;t</h2>
              <p className="mx-auto mt-4 max-w-[56ch] text-[17px] leading-[1.5] text-white/55">Read, edit, annotate, convert and organise, all without uploading a byte.</p>
            </div>

            <div className="mt-14 grid gap-4 md:grid-cols-3 md:grid-rows-[auto_auto]">
              <Bento className="md:col-span-2 md:row-span-2" title="Mark up PDFs, then save into the file" body="Pen, highlighter, shapes, text and sticky notes you can drag anywhere. Bookmark pages, then save the marks into the same PDF, or keep a copy.">
                <PdfFragment />
              </Bento>
              <Bento delay={80} title="Spreadsheets that calculate" body="A formula bar with 140+ functions including VLOOKUP, XLOOKUP and SUMIFS, and references across sheets, recalculated as you type. Charts, fill down and cell notes.">
                <FormulaFragment />
              </Bento>
              <Bento delay={160} tone="accent" title="Local-first by default" body="Crate is a workspace on your device, not a cloud drive.">
                <ul className="mt-5 grid gap-2 text-[13px]">
                  {[
                    [<ShieldCheck key="a" size={14} />, "No account needed"],
                    [<HardDrive key="b" size={14} />, "Nothing uploaded"],
                    [<WifiOff key="c" size={14} />, "Works offline"],
                  ].map(([icon, text]) => (
                    <li key={String(text)} className="flex items-center gap-2 rounded-[10px] bg-white/[0.12] px-3 py-2">
                      {icon} {text}
                    </li>
                  ))}
                </ul>
              </Bento>
              <Bento delay={120} className="md:col-span-2" title="Tabs, split view and a tidy library" body="Open files in tabs or side by side, pin what you use to the sidebar, colour your folders, and gather scattered files into a new folder in one step.">
                <TabsFragment />
              </Bento>
              <Bento delay={200} title="Edit together, live, on anything" body="Documents, Word files, spreadsheets, PDFs (everyone's marks), Markdown and code. Send an edit or view-only link and see changes and cursors as people type.">
                <LiveFragment />
              </Bento>
            </div>

            <ul className="mt-16 grid gap-8 border-t border-white/[0.08] pt-10 sm:grid-cols-2 lg:grid-cols-4">
              {[
                [<Command key="k" size={18} />, "Keyboard first", "Every action is one palette away."],
                [<PanelsTopLeft key="p" size={18} />, "Details on demand", "Show or hide the details panel when you need the space."],
                [<Search key="s" size={18} />, "Search inside files", "Find the words in PDFs, Word files, sheets and slides, scanned pages included. Read on your device."],
                [<Bot key="b" size={18} />, "Ask your files", "Answers with the passages they came from, using your own Claude key or a model on your computer."],
                [<Printer key="pr" size={18} />, "Print or save as PDF", "From documents, notes and spreadsheets, through your browser's own print dialog."],
                [<Languages key="la" size={18} />, "Your language", "Menus and settings in English, Hindi, Spanish or French."],
                [<SpellCheck key="sc" size={18} />, "Spell check", "Underlines typos in documents, notes and cells, never in code or formulas."],
                [<Laptop key="l" size={18} />, "Web and Mac", "The same workspace in the browser or as a 9 MB Mac app."],
                [<Link2 key="sl" size={18} />, "Short share links", "A 60-character link for chat and email. The file is encrypted before it's stored; the key is only in the link."],
                [<UserRound key="pr" size={18} />, "Your profile", "Sign up with Google: your picture (GIFs too), role and organisation, beside your cursor and feedback."],
                [<Star key="st" size={18} />, "Rate what you like", "Stars and the features you love, in about ten seconds. Shown on this page."],
                [<Gauge key="ga" size={18} />, "Light on memory", "No gigabytes to install. Runs in a browser tab you already have open."],
              ].map(([icon, title, body]) => (
                <li key={String(title)}>
                  <span className="grid size-9 place-items-center rounded-[10px] border border-white/10 bg-white/[0.04] text-white/80">{icon}</span>
                  <h3 className="mt-4 text-[15px] font-semibold">{title}</h3>
                  <p className="mt-1 text-[14px] leading-[1.45] text-white/50">{body}</p>
                </li>
              ))}
            </ul>
          </div>
          </div>
        </section>

        <LighterSection />

        {accountsEnabled ? <AccountSection /> : null}

        <section data-reveal id="how">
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

        <section data-reveal id="studios" className="px-2 md:px-3">
          <div className="mx-auto max-w-[1180px] rounded-[28px] bg-white px-5 py-20 shadow-[0_1px_0_rgb(0_0_0/0.04),0_20px_60px_rgb(0_0_0/0.04)] md:rounded-[44px] md:px-12 md:py-24">
            <h2 className={`max-w-[18ch] text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance ${INK}`}>A studio for each kind of file</h2>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ["sheet", "xlsx", "Spreadsheets", "Excel, ODS, CSV and TSV. Formulas, fill handle, find and replace, sorting, filters."],
                ["doc", "docx", "Documents", "Word files and Crate documents. Fonts, line spacing, tables, page breaks, contents, notes, spell check, print to PDF, and live editing with your team."],
                ["slide", "pptx", "Presentations", "PowerPoint preview, present mode, and editing of slide text and speaker notes."],
                ["pdf", "pdf", "PDFs", "Read, search, select text, annotate, sign, fill forms, compress, split, merge, and turn into Word or text."],
                ["code", "json", "Data and code", "JSON, YAML, XML, Markdown and code. Query JSON and save it as CSV, YAML or TypeScript. Markdown and text files can be edited live together. Never executed."],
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

        <FeedbackWall />

        <section data-reveal id="faq">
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

        <section className="px-2 pt-8 md:px-3">
          <div className="crate-panel relative overflow-hidden rounded-[28px] bg-[#0B0B0C] text-center text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] md:rounded-[44px]">
          <div aria-hidden className="absolute left-1/2 top-[-120px] h-[300px] w-[900px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D966,transparent)]" />
          <div className="relative mx-auto max-w-[1180px] px-5 py-28 md:px-8">
            <span className="mx-auto grid size-14 place-items-center rounded-[18px] border border-white/10 bg-white/[0.04] text-white" data-depth style={{ ["--depth" as string]: 10 }}>
              <Wordmark compact animate size={30} className="!text-white" />
            </span>
            <h2 className="mx-auto mt-5 max-w-[16ch] text-[clamp(34px,4.6vw,56px)] font-semibold leading-[1] tracking-[-0.04em]">Open your first file in seconds</h2>
            <p className="mx-auto mt-4 max-w-[44ch] text-[17px] text-white/55">{accountsEnabled ? "No install. Try two files right away, then sign up free with Google for everything." : "No sign-up, no install. Drop a file on the window and start."}</p>
            <Link href="/app/" data-magnet="0.25" className="crate-shine mt-8 inline-flex h-11 items-center gap-2 rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-white/90">
              Open Crate <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
          </div>
        </section>
      </main>
    </>
  );
}
