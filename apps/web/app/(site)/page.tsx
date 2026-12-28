import type { Metadata } from "next";
import { everydayTools, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";
import { VIDEO } from "@/lib/video";
import { FileTypeIcon, FormatGlyph } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import {
  ArrowRight,
  FolderPlus,
  HardDrive,
  Lock,
  PenLine,
  Repeat2,
  ShieldCheck,
  StickyNote,
  WifiOff,
  Play,
  FolderOpen,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CrateOverview } from "@/components/marketing/crate-overview";
import { DownloadButton } from "@/components/marketing/download-button";
import { CrateIso } from "@/components/marketing/crate-iso";
import { Crosses, HeroArcs, HeroDawn } from "@/components/marketing/hero-sky";
import { FormatRow, NewsPill } from "@/components/marketing/hero-fx";
import { FirstVisit } from "@/components/marketing/first-visit";
import { InstallSection } from "@/components/marketing/install-app";
import { LighterSection } from "@/components/marketing/lighter";
import { AllFeatures } from "@/components/marketing/all-features";
import { AccountSection } from "@/components/marketing/account-section";
import { People } from "@/components/marketing/people";
import { OpenHere } from "@/components/marketing/open-here";
import { LivePreview } from "@/components/marketing/live-preview";
import { ProductVideo, WatchVideo } from "@/components/marketing/product-video";
import { FeedbackWall } from "@/components/account/feedback-wall";
import { StarRepo } from "@/components/account/star-repo";
import { FeatureTour } from "@/components/marketing/site/feature-tour";
import { Compare, Faq, FinalCta } from "@/components/marketing/site/sections";
import { OPEN_HREF } from "@/components/marketing/site/ui";

/* White on near black, whatever the app's theme. */
const INK = "text-white";
const INK2 = "text-white/70";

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
  { family: "doc", ext: "epub" },
  { family: "media", ext: "heic" },
];

/** Three things that are true of every copy of Crate. */
const FACTS = [
  ["200+", "Sheet formulas"],
  ["0", "Uploads to open a file"],
  ["Free", "During the beta"],
] as const;

const GLANCE: { icon: ReactNode; title: string; body: string; href: string; cta: string }[] = [
  { icon: <FolderOpen size={18} />, title: "Open anything", body: "PDFs, Word, Excel, PowerPoint, books, Markdown, data, photos, audio, video and archives, in one library with tabs.", href: "/formats/", cta: "Every format" },
  { icon: <Wand2 size={18} />, title: "Edit and connect", body: "Real editors for documents, sheets, slides and PDFs. Link files on a canvas, plan your week, take meeting notes.", href: "/features/", cta: "Every feature" },
  { icon: <ShieldCheck size={18} />, title: "Keep it private", body: "Files stay on your device. Nothing is uploaded, and AI stays off until you choose one.", href: "/why/", cta: "Why Crate" },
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
        <path d="M4 24c18-14 30-14 40-4s22 8 36-6 30-8 40 2 22 6 36-4" stroke="#1f1f1f" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="absolute right-[11.5rem] top-[4.6rem] grid size-6 place-items-center rounded-[5px] bg-[#f5a524] text-[11px] text-white shadow max-sm:hidden">✎</span>
      <span className="absolute right-4 top-[4.4rem] w-40 rounded-[8px] border border-black/10 bg-white p-2.5 text-[11px] leading-4 text-[#333] shadow-lg max-sm:hidden">Check with the agent whether the deposit scheme is DPS or TDS.</span>
      <div className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 whitespace-nowrap rounded-[10px] border border-white/10 bg-[#17171A] p-1.5 text-[10px] text-white/70 shadow-xl">
        {["Pen", "Highlight", "Note"].map((t) => (
          <span key={t} className="rounded-[6px] px-2 py-1">
            {t}
          </span>
        ))}
        <span className="rounded-[6px] bg-white px-2 py-1 font-medium text-[#0A0A0A]">Save to this PDF</span>
      </div>
    </div>
  );
}

function FormulaFragment() {
  return (
    <div aria-hidden className="mt-5 overflow-hidden rounded-[10px] border border-white/10 bg-black/30 font-mono text-[11px]">
      <div className="flex gap-3 border-b border-white/[0.07] px-3 py-2">
        <span className="text-white">C4</span>
        <span className="text-white">=IF(B4&gt;A4,&quot;Over&quot;,&quot;OK&quot;)</span>
      </div>
      {[
        ["Budget", "Spent", "Status"],
        ["1,200", "980", "OK"],
        ["800", "1,040", "Over"],
      ].map((r, i) => (
        <div key={i} className="grid grid-cols-3 border-b border-white/[0.05] last:border-0">
          {r.map((c, j) => (
            <span key={j} className={`px-3 py-1.5 ${i === 0 ? "text-white/55" : c === "Over" ? "text-[#FF8A80]" : "text-white/75"} ${i === 2 && j === 2 ? "shadow-[inset_0_0_0_2px_#ffffff]" : ""}`}>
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
    <div aria-hidden className="mt-5 rounded-[10px] border border-white/10 bg-black/30 p-2 text-[11px]">
      <div className="flex items-center gap-1">
        <span className="grid size-6 place-items-center rounded-[6px] bg-white/[0.06] text-white/60">+</span>
        <span className="rounded-[6px] bg-white/[0.1] px-2 py-1 text-white">Thesis draft.docx</span>
        <span className="rounded-[6px] px-2 py-1 text-white/55">notes.md</span>
        <span className="ml-auto rounded-[6px] border border-white/10 px-2 py-1 text-white/50">Close others</span>
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-[8px] border border-dashed border-white/15 px-3 py-2 text-white/55">
        <FolderPlus size={13} /> New folder with these 3 files…
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(
          [
            ["docx", "doc", "Thesis draft"],
            ["xlsx", "sheet", "Q3 invoices"],
            ["pdf", "pdf", "Lease, Flat 4B"],
            ["pptx", "slide", "Board update"],
          ] as const
        ).map(([ext, family, name]) => (
          <span key={ext} className="flex flex-col items-center gap-2.5 rounded-[8px] bg-white/[0.05] px-2 pb-3 pt-5 text-white/75">
            <FileTypeIcon ext={ext} family={family} size={44} />
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}

function LiveFragment() {
  return (
    <div aria-hidden className="mt-5 rounded-[10px] border border-white/10 bg-black/30 text-[11px]">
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
          <span key={k} className="rounded-[5px] border border-white/10 px-1.5 py-0.5 text-[10px] text-white/60" style={{ animationDelay: `${i * 1.2}s` }}>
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
      <div className="flex items-center gap-1.5 border-t border-white/[0.07] px-3 py-2 text-white/55">
        <Lock size={11} /> Encrypted before it leaves each device
      </div>
    </div>
  );
}

function Bento({ className, title, body, children, tone = "dark" }: { className?: string; title: string; body: string; children?: ReactNode; tone?: "dark" | "accent" }) {
  return (
    <div
      className={`relative overflow-hidden rounded-[18px] p-6 ${tone === "accent" ? "border border-white/25 bg-[linear-gradient(180deg,#2443D6,#3F6BFF_70%,#7DAAFF_130%)] text-white" : "crate-smoke border text-white"} ${className ?? ""}`}
    >
      <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h3>
      <p className={`mt-1.5 max-w-[42ch] text-[14px] leading-[1.45] ${tone === "accent" ? "text-white/90" : "text-white/65"}`}>{body}</p>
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
          <div key={name} className="flex items-center gap-3 rounded-[10px] border crate-pane px-3 py-2">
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
      <div className="rounded-[12px] border crate-pane p-4 text-[12px]">
        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px] text-white/70">
          {["Georgia", "14", "B", "I", "U", "A", "≡", "Note", "Find"].map((b) => (
            <span key={b} className="rounded-[6px] border border-white/15 px-2 py-0.5">
              {b}
            </span>
          ))}
        </div>
        <p className="text-center font-serif text-[18px] text-white">Chapter 3: Methods</p>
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
      <div className="relative rounded-[12px] border crate-pane p-4 text-[12px]">
        <p className={`leading-6 ${INK2}`}>
          Revenue grew <mark className="rounded-[2px] bg-[#fff59d] px-0.5">twelve percent</mark> while costs stayed flat.
        </p>
        <div className="absolute left-36 top-11 w-48 rounded-[10px] border border-white/15 bg-[#1C1C1F] p-1 text-[12px] shadow-xl">
          {["Add note here", "Highlight selected text", "Underline selected text", "Copy text"].map((m, i) => (
            <div key={m} className={`rounded-[7px] px-2.5 py-1.5 ${i === 1 ? "bg-white/10 text-white" : INK}`}>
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
          <div key={`${a}-${b}`} className="flex items-center gap-3 rounded-[10px] border crate-pane px-3 py-2.5">
            <span className="rounded-[6px] bg-white/[0.07] px-2 py-0.5 font-mono text-[11px] uppercase text-white/75">{a}</span>
            <ArrowRight size={13} className="text-white/55" />
            <span className="rounded-[6px] bg-white/10 px-2 py-0.5 font-mono text-[11px] uppercase text-white">{b}</span>
            <span className={`ml-auto ${INK2}`}>{note}</span>
          </div>
        ))}
      </div>
    ),
  },
];

export const metadata: Metadata = { alternates: { canonical: "/" } };

const SITE_LD = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
  },
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Any (web browser)",
    browserRequirements: "Requires a modern web browser",
    isAccessibleForFree: true,
    audience: { "@type": "Audience", audienceType: "Students, job and exam applicants, office teams, small businesses, freelancers, teachers, accountants, writers and researchers" },
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    featureList: ["Open and edit Excel spreadsheets", "Open and edit Word documents", "View, annotate and sign PDFs", "View and present PowerPoint decks", "CSV, Markdown, JSON and text editors", "Daily planner with Google Calendar links", "Reduce photos to 50 KB and make passport photos", "Scan documents to PDF", "GST invoices and QR codes", "Flashcards and expense tracking", "Files stay on your device"],
  },
  {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: VIDEO.name,
    description: VIDEO.description,
    thumbnailUrl: `${SITE_URL}${VIDEO.cover}`,
    contentUrl: `${SITE_URL}${VIDEO.src}`,
    uploadDate: VIDEO.added,
    duration: VIDEO.length,
  },
];

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_LD).replace(/</g, "\\u003c") }} />
      <FirstVisit />
      <main className="relative">
        {/* The headline, then Crate itself with the light rising behind it. */}
        <div className="relative overflow-x-clip">
          <HeroArcs />
          <section id="home" className="relative z-[1] mx-auto max-w-[1180px] px-5 pb-16 pt-14 text-center md:px-8 md:pb-20 md:pt-20">
            <NewsPill />
            <h1 className="mx-auto mt-7 max-w-[17ch] text-[clamp(38px,5.4vw,70px)] font-medium leading-[1.04] tracking-[-0.05em] text-white md:max-w-none">
              <span className="block text-balance">Can’t open the file they sent you?</span>
              <span className="site-ink block text-balance">Open it here, free.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-[60ch] text-balance text-[clamp(16px,1.4vw,18px)] leading-[1.5] text-white/85">
              Excel, Word, PDF, PowerPoint and more open right in your browser. No Office to buy, nothing to install, nothing uploaded. Read it, edit it, sign it and send it back.
            </p>
            <OpenHere sample className="mt-9">
              <Link href={OPEN_HREF} className="site-btn site-btn-blue">
                Open Crate <ArrowRight size={16} aria-hidden />
              </Link>
              <WatchVideo className="site-btn text-white/90 hover:bg-white/10 hover:text-white">
                <span className="grid size-6 place-items-center rounded-full border border-white/70">
                  <Play size={10} fill="currentColor" aria-hidden className="translate-x-px" />
                </span>
                Watch the video
              </WatchVideo>
            </OpenHere>
          </section>

          <section aria-label="A working preview of Crate" className="relative mx-auto max-w-[1180px] px-3 pb-20 md:px-6 md:pb-24">
            <HeroDawn />
            <div className="site-screen">
              <LivePreview />
            </div>
          </section>
        </div>

        <section aria-labelledby="formats-strip" className="site-strip relative mx-auto max-w-[1240px]">
          <Crosses />
          <div className="grid items-center lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0 px-5 py-7 md:px-8">
              <h2 id="formats-strip" className="mb-3 text-[13px] text-white/65">
                Got one of these? Crate opens it.
              </h2>
              <FormatRow formats={formats} />
            </div>
            <dl className="grid grid-cols-3 border-[rgb(190_208_255/0.1)] max-lg:border-t">
              {FACTS.map(([figure, what]) => (
                <div key={what} className="flex flex-col-reverse items-center justify-center gap-1 border-l border-[rgb(190_208_255/0.1)] px-3 py-7 text-center first:border-l-0 sm:px-8 lg:first:border-l">
                  <dt className="text-[13px] text-white/65">{what}</dt>
                  <dd className="site-ink text-[clamp(24px,2.6vw,34px)] font-medium leading-none tracking-[-0.04em]">{figure}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="people" aria-labelledby="people-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-24 pt-20 md:px-8 md:pt-24">
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-end">
            <h2 id="people-title" className={`text-[clamp(34px,4.4vw,56px)] font-medium leading-[1.04] tracking-[-0.045em] text-balance ${INK}`}>
              Which one is you? <span className="site-ink block">See what Crate does for you.</span>
            </h2>
            <p className={`max-w-[46ch] text-[17px] leading-[1.5] md:justify-self-end ${INK2}`}>Everyone&apos;s files get messy in their own way. Pick yours, and start with the button at the end.</p>
          </div>
          <div className="mt-10">
            <People />
          </div>
        </section>

        <div className="site-rise">
        <section id="video" aria-labelledby="video-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 pt-6 md:px-8">
          <div className="grid gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-end">
            <h2 id="video-title" className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
              Too busy to learn a new app? <span className="site-ink">It takes 75 seconds.</span>
            </h2>
            <p className={`max-w-[52ch] text-[17px] leading-[1.5] ${INK2}`}>What Crate is and how to use it. The video has captions, and the sound is one press away.</p>
          </div>
          <div className="site-screen mt-10">
            <ProductVideo />
          </div>
        </section>

        <InstallSection />

        <section id="what" aria-labelledby="what-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 py-20 md:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <div>
              <h2 id="what-title" className={`text-[clamp(34px,4.4vw,56px)] font-medium leading-[1.04] tracking-[-0.045em] text-balance ${INK}`}>
                How many apps did you open today? <span className="site-ink block">One crate is enough.</span>
              </h2>
              <p className={`mt-5 max-w-[46ch] text-[17px] leading-[1.55] ${INK2}`}>
                Most tools handle one kind of file and keep it on their servers. Crate opens every file you own in one workspace, with the right tools for each, and keeps them on your device.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={OPEN_HREF} className="site-btn site-btn-white">
                  Open Crate
                </Link>
                <span className="mouse-only">
                  <DownloadButton />
                </span>
              </div>
            </div>
            <CrateIso />
          </div>
          <div className="relative mt-14 grid gap-4 md:grid-cols-3">
            {GLANCE.map(({ icon, title, body, href, cta }) => (
              <Link key={title} href={href} className="group relative rounded-[22px] border crate-smoke p-7 outline-none crate-lift focus-visible:shadow-focus">
                <span className="grid size-10 place-items-center rounded-[11px] bg-white/10 text-white">{icon}</span>
                <h3 className={`mt-5 text-[18px] font-semibold tracking-[-0.015em] ${INK}`}>{title}</h3>
                <p className={`mt-1.5 text-[15px] leading-[1.5] ${INK2}`}>{body}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-white">
                  {cta} <ArrowRight size={14} aria-hidden className="transition-transform" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section id="tools" aria-labelledby="tools-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 md:px-8">
          <div className="grid gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-end">
            <h2 id="tools-title" className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
              Sending your ID to a website you don&apos;t know? <span className="site-ink">Do it here instead.</span>
            </h2>
            <p className={`max-w-[52ch] text-[17px] leading-[1.5] ${INK2}`}>
              Shrinking a photo for a form, resizing a signature, scanning a paper. Your photos, papers and numbers stay on your device while Crate works on them.
            </p>
          </div>
          <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {everydayTools.slice(0, 11).map((t) => (
              <li key={t.slug}>
                <Link href={`/tools/${t.slug}/`} className="flex h-full flex-col rounded-[16px] border crate-pane p-5 outline-none crate-lift focus-visible:shadow-focus">
                  <span className={`text-[16px] font-semibold tracking-[-0.015em] ${INK}`}>{t.name}</span>
                  <span className={`mt-1 text-[13px] ${INK2}`}>{t.tag}</span>
                </Link>
              </li>
            ))}
            <li>
              <Link href="/tools/" className="flex h-full items-center gap-1.5 rounded-[16px] border border-white/30 bg-white/[0.05] p-5 text-[15px] font-medium text-white outline-none hover:bg-white/[0.1] focus-visible:shadow-focus">
                Every free tool <ArrowRight size={14} aria-hidden />
              </Link>
            </li>
          </ul>
        </section>

        <section id="features" className="px-2 md:px-3">
          <div className="relative overflow-hidden rounded-[28px] crate-night pb-24 pt-20 text-white md:rounded-[44px] md:pt-24">
          <div className="relative mx-auto max-w-[1180px] px-5 md:px-8">
            <div className="mx-auto max-w-[860px] text-center">
              <h2 className="text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance">One app to read it, another to change it? <span className="site-ink">Do both here.</span></h2>
              <p className="mx-auto mt-4 max-w-[56ch] text-[17px] leading-[1.5] text-white/55">Read, edit, annotate, convert and organise, all without uploading a byte.</p>
            </div>

            <div id="tour" className="mt-14 scroll-mt-28 overflow-hidden rounded-[20px] border border-white/[0.08] bg-white/[0.02]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-6 py-4">
                <p className="flex items-center gap-2 text-[14px] font-medium text-white">
                  <Play size={14} aria-hidden className="text-white" /> Product tour <span className="font-normal text-white/55">· seven demos, about a minute</span>
                </p>
                <Link href="/features/" className="text-[13px] text-white/55 hover:text-white">
                  Every feature →
                </Link>
              </div>
              <FeatureTour />
            </div>

            <div className="mt-14 grid gap-4 md:grid-cols-3 md:grid-rows-[auto_auto]">
              <Bento className="md:col-span-2 md:row-span-2" title="Mark up PDFs, then save into the file" body="Pen, highlighter, shapes, text and sticky notes you can drag anywhere. Bookmark pages, then save the marks into the same PDF, or keep a copy.">
                <PdfFragment />
              </Bento>
              <Bento title="Spreadsheets that calculate" body="A formula bar with 200+ functions including VLOOKUP, XLOOKUP and SUMIFS, and references across sheets, recalculated as you type. Charts, fill down and cell notes.">
                <FormulaFragment />
              </Bento>
              <Bento tone="accent" title="Your files stay on your device" body="Crate opens them right here. It isn't a cloud drive.">
                <ul className="mt-5 grid gap-2 text-[13px]">
                  {[
                    [<ShieldCheck key="a" size={14} />, "No account to start"],
                    [<HardDrive key="b" size={14} />, "Nothing uploaded"],
                    [<WifiOff key="c" size={14} />, "Works offline"],
                  ].map(([icon, text]) => (
                    <li key={String(text)} className="flex items-center gap-2 rounded-[10px] bg-white/[0.12] px-3 py-2">
                      {icon} {text}
                    </li>
                  ))}
                </ul>
              </Bento>
              <Bento className="md:col-span-2" title="Tabs, split view and a tidy library" body="Open files in tabs or side by side, pin what you use to the sidebar, colour your folders, and gather scattered files into a new folder in one step.">
                <TabsFragment />
              </Bento>
              <Bento title="Edit together, live, on anything" body="Documents, Word files, spreadsheets, PDFs (everyone's marks), Markdown and code. Send an edit or view-only link and see changes and cursors as people type.">
                <LiveFragment />
              </Bento>
            </div>

            <h2 className="mt-24 text-center text-[clamp(28px,3.4vw,42px)] font-medium leading-[1.06] tracking-[-0.04em] text-balance">
              Need something else? <span className="site-ink">Look here first.</span>
            </h2>
            <AllFeatures />
          </div>
          </div>
        </section>

        <LighterSection />

        <AccountSection />

        <section id="how">
          <div className="mx-auto grid max-w-[1180px] gap-12 px-5 py-24 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:px-8">
            <div className="md:sticky md:top-28 md:self-start">
              <h2 className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>Files scattered everywhere? <span className="site-ink">Bring them into one window.</span></h2>
              <p className={`mt-4 max-w-[44ch] text-[17px] leading-[1.5] ${INK2}`}>Four steps, one window. No converting back and forth between apps.</p>
              <ol className="mt-8 space-y-1">
                {story.map((s, i) => (
                  <li key={s.title} className="flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] font-medium text-white/85">
                    <span className="grid size-8 place-items-center rounded-[9px] border crate-pane text-white">{s.icon}</span>
                    <span className="text-white/55">0{i + 1}</span> {s.title}
                  </li>
                ))}
              </ol>
              <Link href={OPEN_HREF} className="mt-8 inline-flex h-11 items-center gap-2 rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-white/85">
                Try it now <ArrowRight size={15} aria-hidden />
              </Link>
            </div>
            <div className="space-y-6">
              {story.map((s, i) => (
                <article key={s.title} className="rounded-[18px] border crate-pane p-6">
                  <p className="text-[12px] font-medium text-white">Step 0{i + 1}</p>
                  <h3 className={`mt-1 text-[20px] font-semibold tracking-[-0.015em] ${INK}`}>{s.title}</h3>
                  <p className={`mt-1.5 max-w-[56ch] text-[15px] leading-[1.5] ${INK2}`}>{s.body}</p>
                  <div className="mt-5">{s.shot}</div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="studios" className="px-2 md:px-3">
          <div className="mx-auto max-w-[1180px] rounded-[28px] border crate-pane px-5 py-20 md:rounded-[44px] md:px-12 md:py-24">
            <h2 className={`max-w-[18ch] text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>Will it work with your file? <span className="site-ink">Pick one and see.</span></h2>
            <p className={`mt-4 max-w-[52ch] text-[17px] leading-[1.5] ${INK2}`}>There&apos;s a studio for each kind, with the tools that kind needs.</p>
            <CrateOverview />
            <p className={`mt-6 text-[13px] ${INK2}`}>
              Every studio says what it can&apos;t keep before you save or export. <Link href="/formats/" className="font-medium text-white underline underline-offset-2">Read the format plan</Link>.
            </p>
          </div>
        </section>

        <Compare />

        <section id="open" aria-labelledby="open-title" className="px-2 md:px-3">
          <div className="mx-auto grid max-w-[1180px] gap-8 rounded-[28px] border crate-pane px-6 py-14 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] md:items-center md:rounded-[36px] md:px-12">
            <div>
              <h2 id="open-title" className={`text-[clamp(30px,3.6vw,44px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
                Where do your files really go? <span className="site-ink">Nowhere. Check the code.</span>
              </h2>
              <p className={`mt-4 max-w-[52ch] text-[16px] leading-[1.55] ${INK2}`}>
                Crate&apos;s code is public on GitHub, so anyone can check what it does with files: nothing leaves your device unless you send it. Follow the build, report a problem or ask for a feature.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 md:justify-end">
              <StarRepo className="h-11 rounded-[12px]" />
              <Link href="/open-source/" className="inline-flex h-11 items-center gap-2 rounded-[12px] border border-white/15 bg-white/[0.06] px-5 text-[15px] font-medium text-white hover:bg-white/[0.12]">
                Code and licences <ArrowRight size={15} aria-hidden />
              </Link>
            </div>
          </div>
        </section>

        <FeedbackWall />

        <Faq limit={6} more />

        <FinalCta />
        </div>
      </main>
    </>
  );
}
