import type { Metadata } from "next";
import { everydayTools, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";
import { VIDEO } from "@/lib/video";
import type { FileFamily } from "@crate/design-system";
import { ArrowRight, Play } from "lucide-react";
import Link from "next/link";
import { CrateOverview } from "@/components/marketing/crate-overview";
import { Jobs } from "@/components/marketing/jobs";
import { Crosses, HeroArcs, HeroDawn } from "@/components/marketing/hero-sky";
import { FormatRow, NewsPill } from "@/components/marketing/hero-fx";
import { FirstVisit } from "@/components/marketing/first-visit";
import { InstallSection } from "@/components/marketing/install-app";
import { AllFeatures } from "@/components/marketing/all-features";
import { AccountSection } from "@/components/marketing/account-section";
import { People } from "@/components/marketing/people";
import { OpenHere } from "@/components/marketing/open-here";
import { BoardDemo } from "@/components/marketing/board-demo";
import { ProductVideo, WatchVideo } from "@/components/marketing/product-video";
import { FeedbackWall } from "@/components/account/feedback-wall";
import { StarRepo } from "@/components/account/star-repo";
import { Compare, Faq, FinalCta } from "@/components/marketing/site/sections";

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

/** Why an answer from Crate can be checked. */
const PROOF = [
  ["The words have to be there", "Crate looks for every card's words in the file itself. If it can't find them, the card says “No source”."],
  ["Crate does the adding up", "AI may choose what to add. The sum is worked out by Crate, from the numbers in your file."],
  ["Nothing goes to an AI by itself", "AI is off until you choose one. It reads a file only when you ask, and it can run on your own computer."],
] as const;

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
    featureList: ["Open and edit Excel spreadsheets", "Open and edit Word documents", "View, annotate and sign PDFs", "View and present PowerPoint decks", "CSV, Markdown, JSON and text editors", "Daily planner with Google Calendar links", "Reduce photos to 50 KB and make passport photos", "Scan documents to PDF", "GST invoices and QR codes", "Flashcards and expense tracking", "Boards made from your files, with the source of every card", "Files stay on your device"],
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
          <section id="home" className="relative z-[1] mx-auto max-w-[1180px] px-5 pb-12 pt-10 text-center md:px-8 md:pt-12">
            <NewsPill />
            <h1 className="mx-auto mt-6 max-w-[14ch] text-[clamp(38px,5vw,66px)] font-medium leading-[1.04] tracking-[-0.05em] text-white md:max-w-none">
              <span className="block text-balance">AI gives you answers.</span>
              <span className="site-ink block text-balance">Crate shows you the proof.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-[60ch] text-balance text-[clamp(16px,1.4vw,18px)] leading-[1.5] text-white/85">
              Drop in the files people send you. Crate turns them into a board, and every answer opens the exact line it came from. Try it below.
            </p>
            <OpenHere sample className="mt-7">
              <WatchVideo className="site-btn text-white/90 hover:bg-white/10 hover:text-white">
                <span className="grid size-6 place-items-center rounded-full border border-white/70">
                  <Play size={10} fill="currentColor" aria-hidden className="translate-x-px" />
                </span>
                Watch the video
              </WatchVideo>
            </OpenHere>
          </section>

          <section aria-label="A board you can try" className="relative mx-auto max-w-[1180px] px-3 pb-20 md:px-6 md:pb-24">
            <HeroDawn />
            <div className="site-screen">
              <BoardDemo />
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

        <section id="jobs" aria-labelledby="jobs-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 pt-20 md:px-8 md:pt-24">
          <h2 id="jobs-title" className={`max-w-[20ch] text-[clamp(34px,4.4vw,56px)] font-medium leading-[1.04] tracking-[-0.045em] text-balance ${INK}`}>
            What do your files need today? <span className="site-ink block">Crate does the slow part.</span>
          </h2>
          <div className="mt-10">
            <Jobs />
          </div>
          <dl className="mt-14 grid gap-x-10 gap-y-8 border-t border-white/[0.12] pt-10 md:grid-cols-3">
            {PROOF.map(([title, body]) => (
              <div key={title}>
                <dt className="text-[18px] font-semibold tracking-[-0.015em] text-white">{title}</dt>
                <dd className="mt-1.5 max-w-[42ch] text-[15px] leading-[1.5] text-white/70">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="site-rise">
        <section id="video" aria-labelledby="video-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 pt-6 md:px-8">
          <div className="grid gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-end">
            <h2 id="video-title" className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
              Too busy to learn a new app? <span className="site-ink">It takes a minute.</span>
            </h2>
            <p className={`max-w-[52ch] text-[17px] leading-[1.5] ${INK2}`}>Four messy files, one question, and an answer you can check. The words are on screen; the sound is only music.</p>
          </div>
          <div className="site-screen mt-10">
            <ProductVideo />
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

        <InstallSection />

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

        <AccountSection />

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

        <section aria-labelledby="all-title" className="mx-auto max-w-[1180px] px-5 py-20 md:px-8">
          <h2 id="all-title" className={`text-center text-[clamp(28px,3.4vw,42px)] font-medium leading-[1.06] tracking-[-0.04em] text-balance ${INK}`}>
            Need something else? <span className="site-ink">Look here first.</span>
          </h2>
          <AllFeatures />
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
