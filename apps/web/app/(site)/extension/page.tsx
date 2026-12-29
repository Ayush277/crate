import type { Metadata } from "next";
import { Bookmark, Download, FileDown, FileText, Image as ImageIcon, MousePointerClick, ShieldCheck } from "lucide-react";
import { Btn, Frame, Head, INK, INK2, SitePageLight } from "@/components/marketing/site/ui";
import { REPO_URL } from "@/lib/creator";

export const metadata: Metadata = {
  title: "Save from the web: Crate's browser extension",
  description: "Save a web page, a picture or a file straight into Crate, from Chrome, Edge, Brave or Comet. Free, with nothing uploaded.",
  alternates: { canonical: "/extension/" },
};

const ZIP = "/vendor/crate-extension.zip";

const SAVES = [
  { icon: FileText, title: "The page, as a note", body: "Its words, headings, tables and links, with the address it came from. Or only the part you select." },
  { icon: FileDown, title: "The file itself", body: "A PDF, sheet or document open in a tab, or behind a link: right-click it and save." },
  { icon: ImageIcon, title: "A picture of the page", body: "Exactly what's showing, as a PNG." },
  { icon: Bookmark, title: "The link, for later", body: "A video or an article goes into Saved, to watch or read with your notes beside it." },
  { icon: Download, title: "Recent downloads", body: "Already downloaded something? Crate can fetch it again from the site it came from." },
  { icon: MousePointerClick, title: "Without leaving the page", body: "Crate opens behind the tab you're in. New files get a name and a folder like any others." },
];

const STEPS = [
  { title: "Download it and unpack it", body: "Double-click the ZIP. Keep the folder “crate-extension” somewhere it can stay, such as Documents: the browser runs it from there." },
  { title: "Open your browser's extensions page", body: "Type chrome://extensions in the address bar and press Enter. In Edge it's edge://extensions, and in Brave brave://extensions." },
  { title: "Switch on Developer mode", body: "The switch is on that page, at the top right in Chrome. It allows extensions that don't come from the store." },
  { title: "Click “Load unpacked”", body: "Choose the folder “crate-extension”. Then click the puzzle piece beside the address bar and pin Crate." },
];

const QUESTIONS = [
  { q: "Why isn't it in the Chrome Web Store?", a: "The store charges makers a fee, and Crate runs on no budget. That's also why it doesn't update by itself: for a new version, download it here again, replace the folder, and press the round arrow on the extensions page. Only load a copy from this page or from Crate's GitHub." },
  { q: "What can it see?", a: "The page you're on, only when you click Crate or its right-click menu. The first time you save a file from a site, the browser asks whether it may. It can list recent downloads only if you allow that." },
  { q: "Where do my files go?", a: "They wait in your browser until Crate has them, then into your library on this computer. Nothing is uploaded." },
  { q: "Does it work with the Mac app?", a: "Not yet. It saves into Crate in the same browser. With Google Drive sync on in both, files reach the Mac app that way." },
  { q: "Does it work in Safari or Firefox?", a: "No. It needs Chrome, Edge, Brave, Comet or another browser built on Chromium." },
  { q: "A file wouldn't save. Why?", a: "Some sites hand files on from another address, or give them only to their own page. Switch on “Any site” in the extension and try again, or download the file and drag it into Crate." },
];

export default function ExtensionPage() {
  return (
    <SitePageLight tag="Browser extension" title="Lost that page you meant to save?" dim="Keep it in one click." lead="A page, a picture or a file, kept with one click. No download folder in between.">
      <div className="mx-auto -mt-2 flex max-w-[1180px] flex-wrap items-center gap-x-6 gap-y-3 px-5 pb-10 md:px-8">
        <a href={ZIP} download="crate-extension.zip" className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-[#0A0A0A] outline-none transition-transform duration-200 hover:-translate-y-0.5 focus-visible:shadow-focus motion-reduce:transform-none">
          <Download size={17} aria-hidden /> Download the extension
        </a>
        <p className={`max-w-[40ch] text-[13px] leading-[1.5] ${INK2}`}>Free, for Chrome, Edge, Brave and Comet on a computer. Four steps to add it, below.</p>
      </div>

      <Frame label="What it saves">
        <Head tag="What it saves" title="What can you keep?" dim="Whatever you find." />
        <ul className="grid gap-4 px-6 pb-12 sm:grid-cols-2 md:px-12 md:pb-16 lg:grid-cols-3">
          {SAVES.map((p) => (
            <li key={p.title} className="rounded-[18px] border crate-pane p-5 crate-lift">
              <span className="grid size-11 place-items-center rounded-[13px] bg-white text-[#0A0A0A]">
                <p.icon size={20} aria-hidden />
              </span>
              <h3 className={`mt-4 text-[16px] font-semibold ${INK}`}>{p.title}</h3>
              <p className={`mt-1 text-[14px] leading-[1.5] ${INK2}`}>{p.body}</p>
            </li>
          ))}
        </ul>
      </Frame>

      <Frame id="install" label="How to add it" dark>
        <Head dark tag="How to add it" title="Is it hard to add?" dim="Four steps, two minutes." />
        <ol className="grid gap-4 px-6 pb-12 md:grid-cols-2 md:px-12 md:pb-16">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4 rounded-[18px] border crate-pane p-5">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-[15px] font-semibold tabular-nums text-[#0A0A0A]">
                {i + 1}
              </span>
              <div>
                <h3 className={`text-[16px] font-semibold ${INK}`}>{s.title}</h3>
                <p className={`mt-1 text-[14px] leading-[1.55] ${INK2}`}>{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Frame>

      <Frame label="Questions about the extension">
        <div className="grid gap-8 px-6 py-12 md:grid-cols-[0.8fr_1.2fr] md:px-12 md:py-16">
          <div>
            <h2 className={`text-[clamp(28px,3.4vw,40px)] font-semibold tracking-[-0.035em] ${INK}`}>Good to know</h2>
            <div className="mt-5 flex flex-wrap gap-3">
              <Btn href={`${REPO_URL}/tree/main/extension`} tone="ghost">
                <ShieldCheck size={15} aria-hidden /> Read the code
              </Btn>
            </div>
          </div>
          <dl className="space-y-5">
            {QUESTIONS.map((f) => (
              <div key={f.q} className="rounded-[14px] border crate-pane px-5 py-4">
                <dt className={`text-[16px] font-medium ${INK}`}>{f.q}</dt>
                <dd className={`mt-1.5 max-w-[62ch] text-[15px] leading-[1.55] ${INK2}`}>{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Frame>
    </SitePageLight>
  );
}
