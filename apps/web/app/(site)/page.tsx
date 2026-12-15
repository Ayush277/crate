import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { formats } from "@crate/file-core";
import { ArrowUpRight, FolderOpen, Link2, ShieldCheck, Upload, Wand2 } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { FeedbackWall } from "@/components/account/feedback-wall";
import { StarRepo } from "@/components/account/star-repo";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { AppWindow } from "@/components/marketing/site/app-window";
import { BeforeAfter } from "@/components/marketing/site/before-after";
import { FeatureTour } from "@/components/marketing/site/feature-tour";
import { Compare, Faq, FinalCta, Pricing } from "@/components/marketing/site/sections";
import { Btn, Frame, Head, OPEN_HREF, Scenery, Tag } from "@/components/marketing/site/ui";
import { Wordmark } from "@/components/wordmark";
import { REPO_URL } from "@/lib/creator";
import { TEMPLATES } from "@/lib/templates/catalog";

const STRIP: { ext: string; family: FileFamily }[] = [
  { ext: "pdf", family: "pdf" },
  { ext: "docx", family: "doc" },
  { ext: "xlsx", family: "sheet" },
  { ext: "pptx", family: "slide" },
  { ext: "md", family: "doc" },
  { ext: "csv", family: "sheet" },
  { ext: "json", family: "code" },
  { ext: "png", family: "media" },
  { ext: "mp4", family: "media" },
  { ext: "zip", family: "archive" },
];

const GLANCE = [
  { icon: FolderOpen, title: "Open anything", body: "PDFs, Word, Excel, PowerPoint, Markdown, data, images, audio, video and archives, in one library with tabs." },
  { icon: Wand2, title: "Edit and connect", body: "Real editors for docs, sheets, slides and PDFs. Link files on a canvas, plan your week, take meeting notes." },
  { icon: ShieldCheck, title: "Keep it private", body: "Files stay in your browser or on your Mac's disk. Nothing is uploaded, it works offline, and AI is off until you pick one." },
];

const STEPS = [
  { icon: Upload, title: "Drop your files in", body: "Drag a folder, paste, or pick files. Crate reads what each one really is and opens the right studio." },
  { icon: Wand2, title: "Work as you type", body: "Every editor saves as you go. Tabs, split view and ⌘K keep everything a keystroke away." },
  { icon: Link2, title: "Connect and share", body: "Pin, link on a canvas, or share a read-only link. Edit together live when you want company." },
];

export default function HomePage() {
  const stats = [
    { n: String(formats.length), label: "file formats it opens" },
    { n: String(TEMPLATES.length), label: "templates to start from" },
    { n: "0", label: "files uploaded, ever" },
    { n: "9 MB", label: "Mac app download size" },
    { n: "4", label: "languages: English, हिन्दी, Español, Français" },
    { n: "₹0", label: "while Crate is in beta" },
  ];
  return (
    <main id="main">
      <RevealOnScroll />

      {/* Hero */}
      <Frame label="Introduction" className="overflow-hidden">
        <Scenery />
        <div className="relative px-6 pb-0 pt-20 text-center md:px-12 md:pt-28">
          <div className="cs-rise" style={{ "--t": "0ms" } as CSSProperties}>
            <Wordmark animate compact size={58} className="cs-logo-hero !text-white" />
          </div>
          <div className="cs-rise mt-7" style={{ "--t": "150ms" } as CSSProperties}>
            <Tag>Free in beta · {formats.length} formats · nothing uploaded</Tag>
          </div>
          <h1 className="cs-rise mx-auto mt-6 max-w-[16ch] text-balance text-[clamp(42px,6.6vw,84px)] font-medium leading-[0.98] tracking-[-0.045em] text-white" style={{ "--t": "250ms" } as CSSProperties}>
            Every file you own. <span className="text-white/45">One calm workspace.</span>
          </h1>
          <p className="cs-rise mx-auto mt-6 max-w-[56ch] text-[18px] leading-relaxed text-white/65" style={{ "--t": "380ms" } as CSSProperties}>
            Crate opens, edits and connects your PDFs, Office files, notes, plans and media in one private place. It runs in your browser or on your Mac, and your files never leave your device.
          </p>
          <div className="cs-rise mt-9 flex flex-wrap justify-center gap-3" style={{ "--t": "500ms" } as CSSProperties}>
            <Btn href={OPEN_HREF}>Open Crate</Btn>
            <Btn href="#tour" tone="ghost">
              Watch the 1-minute tour
            </Btn>
          </div>
          <div className="relative mx-auto mt-16 max-w-[1060px] md:mt-20">
            <AppWindow />
          </div>
        </div>
      </Frame>

      {/* Formats */}
      <Frame label="Formats">
        <div className="grid md:grid-cols-[260px_1fr]">
          <p className="flex items-center border-white/[0.07] px-6 py-6 text-[14px] leading-snug text-white/50 max-md:border-b md:border-r md:px-12">
            Opens the files
            <br className="max-md:hidden" /> you already have
          </p>
          <ul className="grid grid-cols-5 md:grid-cols-10">
            {STRIP.map((f, i) => (
              <li key={f.ext} data-reveal data-reveal-delay={i * 40} className="flex flex-col items-center justify-center gap-2 border-white/[0.07] py-6 [&:not(:last-child)]:border-r">
                <FileTypeIcon ext={f.ext} family={f.family} size={26} />
                <span className="font-mono text-[11px] uppercase text-white/45">{f.ext}</span>
              </li>
            ))}
          </ul>
        </div>
      </Frame>

      {/* At a glance */}
      <Frame id="what" label="What Crate is">
        <Head tag="What is Crate" title="A workspace for every file," dim="not just one kind." side="Most tools handle one kind of file. Crate handles all of them, and keeps them together." />
        <div className="grid border-t border-white/[0.07] md:grid-cols-3 md:divide-x md:divide-white/[0.07] max-md:divide-y max-md:divide-white/[0.07]">
          {GLANCE.map(({ icon: Icon, title, body }, i) => (
            <div key={title} data-reveal data-reveal-delay={i * 90} className="p-8 md:p-12">
              <span className="grid size-11 place-items-center rounded-[10px] border border-white/10 bg-white/[0.04] text-[#9DB0FF]">
                <Icon size={19} aria-hidden />
              </span>
              <h3 className="mt-6 text-[20px] font-medium tracking-[-0.02em] text-white">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-white/55">{body}</p>
            </div>
          ))}
        </div>
      </Frame>

      {/* Statement + numbers */}
      <Frame label="Why Crate">
        <div className="px-6 py-20 md:px-12 md:py-28">
          <Tag>Why we built it</Tag>
          <p data-reveal className="mt-7 max-w-[30ch] text-balance text-[clamp(28px,3.6vw,46px)] font-medium leading-[1.12] tracking-[-0.03em] text-white">
            Finishing one folder shouldn&apos;t take seven apps. <span className="text-white/40">Crate keeps every file in one calm place, opens each with the right tools, and never uploads a thing.</span>
          </p>
        </div>
        <dl className="grid grid-cols-2 border-t border-white/[0.07] md:grid-cols-3">
          {stats.map((s, i) => (
            <div key={s.label} data-reveal data-reveal-delay={(i % 3) * 80} className="border-b border-r border-white/[0.07] p-8 md:p-12 [&:nth-child(3n)]:md:border-r-0 max-md:[&:nth-child(2n)]:border-r-0">
              <dt className="sr-only">{s.label}</dt>
              <dd className="text-[clamp(40px,5vw,64px)] font-medium leading-none tracking-[-0.045em] text-white">{s.n}</dd>
              <dd className="mt-3 text-[14px] text-white/45">{s.label}</dd>
            </div>
          ))}
        </dl>
      </Frame>

      {/* Product tour */}
      <Frame id="tour" label="Product tour">
        <Head tag="See it work" title="Watch Crate work" dim="in about a minute." side="Seven short demos, one for each studio. Pick one, or let it play through." />
        <div className="border-t border-white/[0.07]">
          <FeatureTour />
        </div>
      </Frame>

      {/* Before and after */}
      <Frame id="before-after" label="Before and after">
        <Head tag="Before vs after" title="This is your desktop" dim="before and after Crate." side="Drag the handle. Same files, a very different afternoon." />
        <div className="border-t border-white/[0.07]">
          <BeforeAfter />
        </div>
      </Frame>

      <Compare />

      {/* How to use */}
      <Frame id="how" label="How it works">
        <Head tag="How to use" title="Three steps." dim="No setup, no import wizard." side={<>New to Crate? The guide covers every studio, shortcut and question. <Link href="/guide/" className="text-[#9DB0FF] hover:text-white">Read the guide →</Link></>} />
        <ol className="grid border-t border-white/[0.07] md:grid-cols-3 md:divide-x md:divide-white/[0.07] max-md:divide-y max-md:divide-white/[0.07]">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} data-reveal data-reveal-delay={i * 90} className="relative p-8 md:p-12">
              <span className="font-mono text-[12px] text-white/30">0{i + 1}</span>
              <span className="mt-6 grid size-11 place-items-center rounded-[10px] bg-[#2747D9] text-white shadow-[0_8px_30px_-8px_rgb(39_71_217/0.9)]">
                <Icon size={19} aria-hidden />
              </span>
              <h3 className="mt-6 text-[20px] font-medium tracking-[-0.02em] text-white">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-white/55">{body}</p>
            </li>
          ))}
        </ol>
      </Frame>

      <Pricing />

      {/* Open source */}
      <Frame id="open" label="Open code">
        <div className="grid md:grid-cols-[1.2fr_1fr]">
          <Head tag="Built in the open" title="Read every line." dim="Crate's code is public on GitHub." side={null} className="md:pb-20" />
          <div data-reveal className="flex flex-col justify-end gap-5 border-white/[0.07] px-6 pb-16 md:border-l md:px-12 md:pb-20">
            <p className="text-[16px] leading-relaxed text-white/55">See exactly what Crate does with your files: nothing leaves your device. Follow the build, report a bug or suggest a feature.</p>
            <div className="flex flex-wrap items-center gap-3">
              <StarRepo dark className="h-11 rounded-[8px]" />
              <Btn href={REPO_URL} tone="ghost">
                View the code
              </Btn>
            </div>
            <Link href="/open-source/" className="inline-flex items-center gap-1 text-[14px] text-white/50 hover:text-white">
              The open-source packages inside Crate <ArrowUpRight size={14} aria-hidden />
            </Link>
          </div>
        </div>
      </Frame>

      <FeedbackWall />
      <Faq limit={6} more />
      <FinalCta />
    </main>
  );
}
