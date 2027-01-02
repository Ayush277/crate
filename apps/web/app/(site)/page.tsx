import type { Metadata } from "next";
import { FEATURE_COUNT, FEATURE_NAMES } from "@/lib/all-features";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";
import { FILMS, HERO_FILM } from "@/lib/video";
import type { FileFamily } from "@crate/design-system";
import { ArrowRight, Play } from "lucide-react";
import Link from "next/link";
import { Crosses, HeroArcs, HeroDawn } from "@/components/marketing/hero-sky";
import { FormatRow, NewsPill } from "@/components/marketing/hero-fx";
import { FirstVisit } from "@/components/marketing/first-visit";
import { InstallSection } from "@/components/marketing/install-app";
import { OpenHere } from "@/components/marketing/open-here";
import { BoardDemo } from "@/components/marketing/board-demo";
import { Glance } from "@/components/marketing/glance";
import { HeroFilm } from "@/components/marketing/hero-film";
import { HookLines } from "@/components/marketing/hook-lines";
import { PagesDemo } from "@/components/marketing/pages-demo";
import { TourDemo } from "@/components/marketing/tour-demo";
import { ProductVideo, WatchVideo } from "@/components/marketing/product-video";
import { FeedbackWall } from "@/components/account/feedback-wall";
import { StarRepo } from "@/components/account/star-repo";
import { StarNote } from "@/components/marketing/star-note";
import { Faq, FinalCta } from "@/components/marketing/site/sections";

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
  [`${FEATURE_COUNT}`, "Things it does"],
  ["0", "Uploads to open a file"],
  ["Free", "During the beta"],
] as const;

/** The whole of Crate, in the order it happens. */
const STEPS = [
  ["Drop in your files", "One or a hundred: PDF, Word, Excel, PowerPoint, scans and photos. They open in tabs, in your browser, and stay on your device."],
  ["Search, or ask", "Type a word on Home and see it marked in every file, no AI needed. Or ask “When can I cancel?” and get an answer."],
  ["See the exact line", "Press a result and the file opens there, with the words marked. Then edit it, sign it, compare it or send it."],
] as const;

/** Why an answer from Crate can be checked. */
const PROOF = [
  ["Every answer has an address", "A page, a cell or a slide, looked up by Crate in the file itself. A number it can't find there is underlined, so you check it."],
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
    audience: { "@type": "Audience", audienceType: "Anyone with files to read" },
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    featureList: ["Search inside every file at once and see the words marked", "Ask a file anything and see the exact line the answer came from", "Open and edit Excel spreadsheets", "Open and edit Word documents", "View, annotate and sign PDFs", "View and present PowerPoint decks", "CSV, Markdown, JSON and text editors", "Daily planner with Google Calendar links", "Reduce photos to 50 KB and make passport photos", "Scan documents to PDF", "GST invoices and QR codes", "Flashcards and expense tracking", "Boards made from your files, with the source of every card", "Files stay on your device"],
  },
  ...[HERO_FILM, ...FILMS].map((f) => ({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: f.name,
    description: f.description,
    thumbnailUrl: `${SITE_URL}${f.cover}`,
    contentUrl: `${SITE_URL}${f.src}`,
    uploadDate: f.added,
    duration: f.length,
  })),
];

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_LD).replace(/</g, "\\u003c") }} />
      <FirstVisit />
      <main className="relative">
        {/* The headline, then a file nobody wants to read, with the light rising behind it. */}
        <div className="relative overflow-x-clip">
          <HeroArcs />
          <section id="home" className="relative z-[1] mx-auto max-w-[1180px] px-5 pb-12 pt-10 text-center md:px-8 md:pt-12">
            <NewsPill />
            <HookLines />
            <p className="mx-auto mt-5 max-w-[56ch] text-balance text-[clamp(16px,1.5vw,19px)] leading-[1.5] text-white/85">
              Open all your files in one place: Excel, Word, PDF, slides, scans and photos. Search once and see the exact line in every one of them.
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

          <section aria-label="Crate in 19 seconds" className="relative mx-auto max-w-[1180px] px-3 pb-20 md:px-6 md:pb-24">
            <HeroDawn />
            <div className="site-screen">
              <HeroFilm />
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

        <section id="tour" aria-labelledby="tour-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-3 pt-20 md:px-6 md:pt-24">
          <h2 id="tour-title" className={`mb-8 max-w-[22ch] px-2 text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
            Got a hundred files and no time? <span className="site-ink">Watch where they go.</span>
          </h2>
          <div className="site-screen">
            <TourDemo features={FEATURE_NAMES} />
          </div>
        </section>

        <section id="how" aria-labelledby="how-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 pt-20 md:px-8 md:pt-24">
          <h2 id="how-title" className={`max-w-[20ch] text-[clamp(34px,4.4vw,56px)] font-medium leading-[1.04] tracking-[-0.045em] text-balance ${INK}`}>
            How hard is it to start? <span className="site-ink block">Three steps, no lessons.</span>
          </h2>
          <ol className="mt-10 grid gap-3 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="rounded-[20px] border crate-pane p-6 md:p-7">
                <span aria-hidden className="site-ink text-[34px] font-medium leading-none tracking-[-0.04em]">
                  {i + 1}
                </span>
                <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.02em] text-white">{title}</h3>
                <p className="mt-2 text-[15px] leading-[1.55] text-white/70">{body}</p>
              </li>
            ))}
          </ol>
          <p className={`mt-5 text-[14px] leading-[1.5] ${INK2}`}>Without an account you can open and read 3 files. A free one opens everything else. Asking also needs an AI you pick once: some cost nothing and ask for no card.</p>
          <dl className="mt-14 grid gap-x-10 gap-y-8 border-t border-white/[0.12] pt-10 md:grid-cols-3">
            {PROOF.map(([title, body]) => (
              <div key={title}>
                <dt className="text-[18px] font-semibold tracking-[-0.015em] text-white">{title}</dt>
                <dd className="mt-1.5 max-w-[42ch] text-[15px] leading-[1.5] text-white/70">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="pages-title" className="mx-auto max-w-[1180px] px-3 pb-20 md:px-6">
          <h2 id="pages-title" className={`mb-8 max-w-[24ch] px-2 text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
            Is it on page 31 of 40? <span className="site-ink">Ask, and it opens there.</span>
          </h2>
          <div className="site-screen">
            <PagesDemo />
          </div>
          <Glance />
        </section>

        <div className="site-rise">
        <section id="board" aria-labelledby="board-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 pt-6 md:px-8">
          <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-end">
            <h2 id="board-title" className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
              Is the answer in four different files? <span className="site-ink">Put them on one board.</span>
            </h2>
            <p className={`max-w-[52ch] text-[17px] leading-[1.5] ${INK2}`}>Crate turns the files into cards, joins the ones that belong together and marks the ones that don&apos;t agree. Press a card and its file opens at that line.</p>
          </div>
          <div className="site-screen mt-10">
            <BoardDemo />
          </div>
          <Glance />
        </section>

        <section id="video" aria-labelledby="video-title" className="mx-auto max-w-[1180px] scroll-mt-24 px-5 pb-20 pt-6 md:px-8">
          <div className="grid gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-end">
            <h2 id="video-title" className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>
              Too busy to learn a new app? <span className="site-ink">It takes a minute.</span>
            </h2>
            <p className={`max-w-[52ch] text-[17px] leading-[1.5] ${INK2}`}>A hundred files, one app, and everything you'd do with them. Or pick the short one made for you. Turn the sound on: a voice takes you through it.</p>
          </div>
          <ProductVideo notes={FILMS.map((f) => <Glance key={f.src} shown={f.shown} />)} />
        </section>

        <InstallSection />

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
            <div className="flex flex-wrap gap-x-7 gap-y-6 pt-20 md:justify-end md:pt-16">
              <StarNote side="above" words="A star helps a lot!">
                <StarRepo className="h-11 rounded-[12px]" />
              </StarNote>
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
