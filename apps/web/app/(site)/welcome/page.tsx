import { Kbd } from "@crate/ui";
import type { Metadata } from "next";
import { BookOpen, DatabaseBackup, FolderInput, HardDrive, Keyboard, MessageCircleQuestion, Search, ShieldCheck, Upload } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { Btn, Frame, Head, OPEN_HREF, SitePageLight } from "@/components/marketing/site/ui";

export const metadata: Metadata = {
  title: "Welcome to Crate",
  description: "New to Crate? Try it with sample files, add your own, search inside them and make a full backup. How to bring files over from Google Drive.",
  alternates: { canonical: "/welcome/" },
};

const STEPS: { icon: typeof Upload; title: string; body: ReactNode }[] = [
  { icon: Upload, title: "Add a file", body: <>Drop it anywhere in Crate, or choose Add files. PDF, Word, Excel, PowerPoint, text, pictures and more.</> },
  {
    icon: Search,
    title: "Search inside it",
    body: (
      <>
        Press <Kbd keys={["⌘", "K"]} /> or <Kbd keys={["Ctrl", "K"]} /> and type a word you remember. Crate looks inside PDF, Word and Excel files, not just at names.
      </>
    ),
  },
  { icon: DatabaseBackup, title: "Back up", body: <>One click saves everything as a single ZIP. Crate reminds you until you&apos;ve made the first one.</> },
];

const KEEP: { icon: typeof Upload; title: string; body: string }[] = [
  { icon: HardDrive, title: "Your files stay on your device", body: "On the website they're kept inside this browser, and in the Mac app on your Mac. Crate doesn't upload them." },
  { icon: ShieldCheck, title: "So a backup matters", body: "Clearing this site's data in the browser deletes the files too. Crate asks the browser to keep them, but only a backup is certain." },
  { icon: DatabaseBackup, title: "What a backup holds", body: "Every file in its folders, plus your settings and planner. It's an ordinary ZIP: open it without Crate, or restore it into Crate on any computer." },
];

const DRIVE = ["In Google Drive, select your files or folders, right-click and choose Download. Google makes a ZIP.", "In Crate, choose Add files, then Google Drive download, and pick the ZIP.", "Your folders come across as they were. Google Docs, Sheets and Slides arrive as Word, Excel and PowerPoint files."];

const HELP = [
  { icon: BookOpen, title: "How to use Crate", body: "Tips for documents, spreadsheets, PDFs and the rest.", href: "/guide/", cta: "Read the guide" },
  { icon: Keyboard, title: "Shortcuts", body: "Every keyboard shortcut in one place.", href: "/shortcuts/", cta: "See shortcuts" },
  { icon: MessageCircleQuestion, title: "Questions", body: "Storage, accounts, AI and sharing, answered plainly.", href: "/guide/#faq", cta: "Read the answers" },
];

export default function WelcomePage() {
  return (
    <SitePageLight tag="Start here" title="Welcome to Crate." dim="All your files, one place." lead="Open, edit and search your documents, spreadsheets and PDFs in one window. Look around with sample files first, or bring your own.">
      <RevealOnScroll />
      <div className="relative mx-auto -mt-2 flex max-w-[1180px] flex-wrap gap-3 px-5 pb-8 md:px-8">
        <Btn href="/app/?sample">Try the sample workspace</Btn>
        <Btn href={OPEN_HREF} tone="ghost">
          Open Crate
        </Btn>
        <p className="w-full text-[14px] text-[#6B6B6B]">The samples need no account. They&apos;re made-up files, and one click removes them.</p>
      </div>

      <Frame id="steps" label="Three first steps">
        <Head tag="Three first steps" title="Set up in three steps." dim="Crate ticks them off as you go." />
        <ol className="grid border-t border-black/[0.06] md:grid-cols-3 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} data-reveal data-reveal-delay={i * 70} className="p-8 md:p-10">
              <span className="grid size-10 place-items-center rounded-[12px] bg-[#2747D9] text-white shadow-[0_8px_24px_-8px_rgb(39_71_217/0.9)]">
                <Icon size={18} aria-hidden />
              </span>
              <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">
                {i + 1}. {title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#525252]">{body}</p>
            </li>
          ))}
        </ol>
      </Frame>

      <Frame id="files" label="Where your files live">
        <Head tag="Your files" title="Where your files live." dim="And how to keep them safe." />
        <div className="grid border-t border-black/[0.06] md:grid-cols-3 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {KEEP.map(({ icon: Icon, title, body }) => (
            <div key={title} data-reveal className="p-8 md:p-10">
              <Icon size={20} aria-hidden className="text-[#2747D9]" />
              <h3 className="mt-5 text-[18px] font-semibold text-[#0A0A0A]">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#525252]">{body}</p>
            </div>
          ))}
        </div>
      </Frame>

      <Frame id="drive" label="Coming from Google Drive">
        <Head tag="Google Drive" title="Coming from Google Drive?" dim="Bring your folders along." />
        <ol className="border-t border-black/[0.06] px-6 py-8 md:px-12 md:py-10">
          {DRIVE.map((s, i) => (
            <li key={s} className="flex gap-4 py-2.5 text-[16px] leading-relaxed text-[#404040]">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2747D9]/10 text-[13px] font-semibold text-[#2747D9]">{i + 1}</span>
              <span className="max-w-[62ch]">{s}</span>
            </li>
          ))}
          <li className="mt-4 list-none">
            <Btn href="/app/library/" tone="ghost" arrow={false}>
              <FolderInput size={16} aria-hidden /> Go to your library
            </Btn>
          </li>
        </ol>
      </Frame>

      <Frame id="help" label="Help">
        <div className="grid md:grid-cols-3 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {HELP.map(({ icon: Icon, title, body, href, cta }) => (
            <div key={title} className="p-8 md:p-10">
              <Icon size={20} aria-hidden className="text-[#2747D9]" />
              <h3 className="mt-5 text-[18px] font-semibold text-[#0A0A0A]">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#525252]">{body}</p>
              <Link href={href} className="mt-4 inline-block text-[14px] font-medium text-[#2747D9] hover:underline">
                {cta} →
              </Link>
            </div>
          ))}
        </div>
      </Frame>
    </SitePageLight>
  );
}
