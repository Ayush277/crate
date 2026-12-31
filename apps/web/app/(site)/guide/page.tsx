import { Kbd } from "@crate/ui";
import type { Metadata } from "next";
import { Bug, Keyboard, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Faq, FinalCta } from "@/components/marketing/site/sections";
import { Btn, Frame, Head, OPEN_HREF, SitePageLight } from "@/components/marketing/site/ui";
import { REPO_URL } from "@/lib/creator";

export const metadata: Metadata = { title: "How to use Crate", description: "Get started with Crate in a minute: add files, edit, plan, connect and share. Tips for every studio, shortcuts and answers.", alternates: { canonical: "/guide/" } };

const START: { title: string; body: ReactNode }[] = [
  { title: "Open Crate", body: <>Drop a file on this site's home page, or click Open Crate. Reading your first three files needs no account; to edit, make files or open more, a free one with Google unlocks everything.</> },
  { title: "Add your files", body: <>Drop files or a whole folder anywhere in Crate, paste them, or use Add files, which also brings in a Google Drive download. They&apos;re stored on this device, not uploaded.</> },
  { title: "Open and edit", body: <>Click a file to open it in a tab. Each kind of file gets its own studio, and everything saves as you type.</> },
  { title: "Find anything", body: <>Press <Kbd keys={["⌘", "K"]} /> (or <Kbd keys={["Ctrl", "K"]} />) to search file names, the words inside files and every command.</> },
  { title: "Make it yours", body: <>Settings has colour presets, your own accent colour, light or dark, density and language. Press <Kbd keys={["?"]} /> for every shortcut.</> },
];

const STUDIOS: { id: string; name: string; tips: ReactNode[] }[] = [
  { id: "library", name: "Files", tips: ["Make folders, star files and colour them.", "Right-click any file for everything it can do: rename, convert, share, archive.", "Type a few words in the box on Home: they come up marked in the page, row or photo they're in, with no AI. Press one to open the file there.", "Make a full backup from Home or Settings → Storage: one ZIP you can restore anywhere."] },
  { id: "docs", name: "Documents", tips: ["Add a banner and a page icon from above the first line.", "Write a sum like 4 × 3200 = and the answer appears as you type.", "Insert dates, page breaks and a table of contents; export to Word, Markdown or PDF."] },
  { id: "sheets", name: "Spreadsheets", tips: ["Type = in a cell or the formula bar: 200+ functions, references across sheets.", "Fill down a column, add cell notes, and select numbers to make a chart.", "Excel files open and save as .xlsx, with values, formulas and formats kept."] },
  { id: "pdf", name: "PDFs", tips: ["Pen, highlighter, shapes, text, sticky notes and your signature.", "“Save to this PDF” writes the marks into the file so any reader shows them.", "Or save a marked-up copy and keep the original as it was."] },
  { id: "canvas", name: "Boards", tips: ["Drop files on a board and AI turns them into short cards. Press a card's source to see the exact place in the file.", "Red lines join cards that don't agree, like two different rents. “No source” means Crate couldn't find the words, so check that card yourself.", "Turn into makes a Word report, slides or an Excel list from the board, with the sources listed.", "Add your own notes and draw lines between them. Boards are JSON Canvas files, so Obsidian opens them too."] },
  { id: "planner", name: "Plan", tips: ["Type a task the way you'd say it: “Call Sam tomorrow 3pm”.", "Drag tasks onto an hour; set repeats and reminders.", "Doodle notes on any day."] },
  { id: "meetings", name: "Voice and meeting notes", tips: ["Click a mic button to speak instead of typing. If your browser has no speech service, Crate offers one that runs on your device, about 80 MB, once.", "Start meeting notes, tick that everyone agrees, and Crate transcribes your microphone.", "With an AI chosen in Settings, get a summary, decisions and action items."] },
  { id: "ask", name: "Ask your files", tips: ["Ask in your own words and Crate finds the passages in your files, with no AI.", "For written answers, choose an AI: free ones work without a card, or use your own key.", "Press Ask AI beside any open file. Every answer points to the exact page or cell.", "Tell it what to change, like total this by month. You see each change first, and the old version is kept.", "Nothing is sent anywhere until you choose one."] },
  { id: "money", name: "Money", tips: ["Say or type “lunch 180” and it goes under Food and drink, today.", "Add a photo of a bill or a bank statement and check what Crate read before it's saved.", "Set a limit for the month, or for one kind of spending, and Crate tells you before you pass it."] },
  { id: "saved", name: "Saved", tips: ["Paste a YouTube, podcast or web link in the box on Home.", "Write a note while a video plays and it keeps the moment. Press it to go back there.", "Make lists of your own, and link PDFs and notes to a video."] },
  { id: "team", name: "Team", tips: ["Start a team and send the invite link. Share a folder with everyone, or keep one between a few people.", "Ask for a yes on a file. It's signed, and marked if the file changes afterwards.", "Files go through a relay that can't read them. Two people have to be online, or have been, for changes to arrive."] },
  { id: "share", name: "Share and edit together", tips: ["Share makes a link. Choose View to let people read the file, or Edit to let them change it any time.", "Add an end date or a password if you like, and stop sharing whenever you want. An Edit link lasts up to 7 days; everyone keeps their copy after that.", "To work at the same moment, choose Edit together live and see everyone's cursor."] },
];

export default function GuidePage() {
  return (
    <SitePageLight tag="How to use" title="Never used Crate before?" dim="Get going in a minute." lead="Five steps to start, a few tips for each studio, and answers to the questions people ask.">
      <Frame id="start" label="Getting started">
        <ol className="grid border-t border-white/10 md:grid-cols-5 md:divide-x md:divide-white/10 max-md:divide-y max-md:divide-white/10">
          {START.map((s, i) => (
            <li key={s.title} className="p-7 md:p-8">
              <span className="grid size-9 place-items-center rounded-full bg-white font-mono text-[13px] text-[#0A0A0A]">{i + 1}</span>
              <h2 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-white">{s.title}</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-white/70">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3 border-t border-white/10 px-6 py-6 md:px-12">
          <Btn href={OPEN_HREF}>Open Crate</Btn>
          <Btn href="/#video" tone="ghost">
            Watch the video
          </Btn>
        </div>
      </Frame>

      <Frame id="studios" label="Tips for each studio">
        <Head tag="Studio by studio" title="Want to work faster?" dim="Tips for every studio." />
        <div className="grid border-t border-white/10 md:grid-cols-3">
          {STUDIOS.map((s) => (
            <section key={s.id} id={`guide-${s.id}`} aria-labelledby={`h-${s.id}`} className="border-b border-white/10 p-8 md:p-10 md:[&:not(:nth-child(3n))]:border-r">
              <h3 id={`h-${s.id}`} className="text-[18px] font-semibold tracking-[-0.015em] text-white">
                {s.name}
              </h3>
              <ul className="mt-4 space-y-3 text-[14.5px] leading-relaxed text-white/70">
                {s.tips.map((t, j) => (
                  <li key={j} className="flex gap-3">
                    <span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-[1px] bg-white" />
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
        <div className="grid border-t border-white/10 md:grid-cols-3 md:divide-x md:divide-white/10 max-md:divide-y max-md:divide-white/10">
          {[
            { icon: Keyboard, title: "Every shortcut", body: "Press ? inside Crate, or see the full list here.", href: "/shortcuts/", cta: "Shortcuts" },
            { icon: MessageCircleQuestion, title: "Questions", body: "Storage, accounts, AI, sharing and file support, answered plainly below.", href: "#faq", cta: "Read the answers" },
            { icon: Bug, title: "Something wrong?", body: "Report a problem or ask for a feature on GitHub.", href: `${REPO_URL}/issues`, cta: "Open an issue" },
          ].map(({ icon: Icon, title, body, href, cta }) => (
            <div key={title} className="p-8 md:p-10">
              <Icon size={20} aria-hidden className="text-white" />
              <h3 className="mt-5 text-[18px] font-semibold text-white">{title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-white/70">{body}</p>
              {href.startsWith("http") ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-[14px] font-medium text-white hover:underline">
                  {cta} →
                </a>
              ) : (
                <Link href={href} className="mt-4 inline-block text-[14px] font-medium text-white hover:underline">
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
