import { Kbd } from "@crate/ui";
import type { Metadata } from "next";
import { Bug, Keyboard, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { Faq, FinalCta } from "@/components/marketing/site/sections";
import { Btn, Frame, Head, OPEN_HREF, SitePageLight } from "@/components/marketing/site/ui";
import { REPO_URL } from "@/lib/creator";

export const metadata: Metadata = { title: "How to use Crate", description: "Get started with Crate in a minute: add files, edit, plan, connect and share. Tips for every studio, shortcuts and answers.", alternates: { canonical: "/guide/" } };

const START: { title: string; body: ReactNode }[] = [
  { title: "Open Crate", body: <>Click Open Crate on this site and continue with Google. It's free, and the first time makes your account.</> },
  { title: "Add your files", body: <>Drop files or a whole folder anywhere in Crate, paste them, or use Add files, which also brings in a Google Drive download. They&apos;re stored on this device, not uploaded.</> },
  { title: "Open and edit", body: <>Click a file to open it in a tab. Each kind of file gets its own studio, and everything saves as you type.</> },
  { title: "Find anything", body: <>Press <Kbd keys={["⌘", "K"]} /> (or <Kbd keys={["Ctrl", "K"]} />) to search file names, the words inside files and every command.</> },
  { title: "Make it yours", body: <>Settings has colour presets, your own accent colour, light or dark, density and language. Press <Kbd keys={["?"]} /> for every shortcut.</> },
];

const STUDIOS: { id: string; name: string; tips: ReactNode[] }[] = [
  { id: "library", name: "Library", tips: ["Make folders, star files and colour them.", "Right-click any file for everything it can do: rename, convert, share, archive.", "Search finds words inside PDFs, Word and Excel files, not just names.", "Make a full backup from Home or Settings → Storage: one ZIP you can restore anywhere."] },
  { id: "docs", name: "Documents", tips: ["Add a banner and a page icon from above the first line.", "Write a sum like 4 × 3200 = and the answer appears as you type.", "Insert dates, page breaks and a table of contents; export to Word, Markdown or PDF."] },
  { id: "sheets", name: "Spreadsheets", tips: ["Type = in a cell or the formula bar: 140+ functions, references across sheets.", "Fill down a column, add cell notes, and select numbers to make a chart.", "Excel files open and save as .xlsx, with values, formulas and formats kept."] },
  { id: "pdf", name: "PDFs", tips: ["Pen, highlighter, shapes, text, sticky notes and your signature.", "“Save to this PDF” writes the marks into the file so any reader shows them.", "Or save a marked-up copy and keep the original as it was."] },
  { id: "canvas", name: "Canvas", tips: ["Drag files and notes onto the board, then draw lines between them.", "Label a line, like “depends on”, to say how things connect.", "Canvases are JSON Canvas files, so Obsidian opens them too."] },
  { id: "planner", name: "Planner", tips: ["Type a task the way you'd say it: “Call Sam tomorrow 3pm”.", "Drag tasks onto an hour; set repeats and reminders.", "Doodle notes on any day."] },
  { id: "meetings", name: "Voice and meeting notes", tips: ["Click a mic button to speak instead of typing.", "Start meeting notes, tick that everyone agrees, and Crate transcribes your microphone.", "With an AI chosen in Settings, get a summary, decisions and action items."] },
  { id: "ask", name: "Ask your files", tips: ["Ask in your own words and Crate finds the passages in your files, with no AI.", "For written answers, bring your own AI: Claude with your own key, or a free model on your computer.", "Nothing is sent anywhere until you set one up."] },
  { id: "share", name: "Share and edit together", tips: ["Share makes a link to view the file. Add an end date or a password if you like.", "Choose Live on a file and send an edit or view-only link.", "Everyone sees changes and cursors as they type, encrypted on each device."] },
];

export default function GuidePage() {
  return (
    <SitePageLight tag="How to use" title="Get going in a minute." dim="Then go deeper." lead="Five steps to start, a few tips for each studio, and answers to the questions people ask.">
      <RevealOnScroll />
      <Frame id="start" label="Getting started">
        <ol className="grid border-t border-black/[0.06] md:grid-cols-5 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {START.map((s, i) => (
            <li key={s.title} data-reveal data-reveal-delay={i * 70} className="p-7 md:p-8">
              <span className="grid size-9 place-items-center rounded-full bg-[#2747D9] font-mono text-[13px] text-white shadow-[0_8px_24px_-8px_rgb(39_71_217/0.9)]">{i + 1}</span>
              <h2 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">{s.title}</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#525252]">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3 border-t border-black/[0.06] px-6 py-6 md:px-12">
          <Btn href={OPEN_HREF}>Open Crate</Btn>
          <Btn href="/features/#tour" tone="ghost">
            Watch the tour
          </Btn>
        </div>
      </Frame>

      <Frame id="studios" label="Tips for each studio">
        <Head tag="Studio by studio" title="Tips for every studio." dim="The things worth knowing first." />
        <div className="grid border-t border-black/[0.06] md:grid-cols-3">
          {STUDIOS.map((s, i) => (
            <section key={s.id} id={`guide-${s.id}`} data-reveal data-reveal-delay={(i % 3) * 70} aria-labelledby={`h-${s.id}`} className="border-b border-black/[0.06] p-8 md:p-10 md:[&:not(:nth-child(3n))]:border-r">
              <h3 id={`h-${s.id}`} className="text-[18px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">
                {s.name}
              </h3>
              <ul className="mt-4 space-y-3 text-[14.5px] leading-relaxed text-[#525252]">
                {s.tips.map((t, j) => (
                  <li key={j} className="flex gap-3">
                    <span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-[1px] bg-[#2747D9]" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Frame>

      <Frame id="help" label="Help">
        <Head tag="Help" title="Stuck?" dim="Here's where to look." />
        <div className="grid border-t border-black/[0.06] md:grid-cols-3 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {[
            { icon: Keyboard, title: "Every shortcut", body: "Press ? inside Crate, or see the full list here.", href: "/shortcuts/", cta: "Shortcuts" },
            { icon: MessageCircleQuestion, title: "Questions", body: "Storage, accounts, AI, sharing and file support, answered plainly below.", href: "#faq", cta: "Read the answers" },
            { icon: Bug, title: "Something wrong?", body: "Report a problem or ask for a feature on GitHub.", href: `${REPO_URL}/issues`, cta: "Open an issue" },
          ].map(({ icon: Icon, title, body, href, cta }) => (
            <div key={title} data-reveal className="p-8 md:p-10">
              <Icon size={20} aria-hidden className="text-[#2747D9]" />
              <h3 className="mt-5 text-[18px] font-semibold text-[#0A0A0A]">{title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#525252]">{body}</p>
              {href.startsWith("http") ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-[14px] font-medium text-[#2747D9] hover:underline">
                  {cta} →
                </a>
              ) : (
                <Link href={href} className="mt-4 inline-block text-[14px] font-medium text-[#2747D9] hover:underline">
                  {cta} →
                </Link>
              )}
            </div>
          ))}
        </div>
      </Frame>

      <Faq />
      <FinalCta />
    </SitePageLight>
  );
}
