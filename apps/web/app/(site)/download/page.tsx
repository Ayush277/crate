import type { Metadata } from "next";
import { BellRing, ClipboardList, FilePlus2, FolderOpen, HardDrive, Inbox, LayoutGrid, MousePointerClick, PanelTop, Save, Search, ShieldCheck } from "lucide-react";
import { InstallApp } from "@/components/marketing/install-app";
import { MacDownload } from "@/components/marketing/mac-download";
import { MacInstaller } from "@/components/marketing/mac-installer";
import { Btn, Frame, Head, INK, INK2, SitePageLight } from "@/components/marketing/site/ui";
import { CrateAlive } from "@/components/crate-alive";
import { REPO_URL } from "@/lib/creator";
import { MAC_NEEDS } from "@/lib/mac-app";

export const metadata: Metadata = {
  title: "Download Crate for Mac",
  description: "Get the free Crate app for Mac: double-click Excel, Word, PDF and PowerPoint files and they open in Crate. With step-by-step install instructions.",
  alternates: { canonical: "/download/" },
};

const PERKS = [
  { icon: MousePointerClick, title: "Double-click to open", body: "Excel, Word, PDF, PowerPoint, CSV and Markdown files open straight in Crate, each in its own tab." },
  { icon: Save, title: "Save to the original", body: "Edits go back into the file you opened. Crate asks first if another app changed it." },
  { icon: HardDrive, title: "Your files, on your disk", body: "The library is a folder on your Mac. Nothing is uploaded, and opening files never needs an account." },
  { icon: BellRing, title: "Updates from inside", body: "When a new version is out, Crate shows it. Click Update now and carry on." },
  { icon: PanelTop, title: "In the menu bar", body: "A small panel with search, recent files, today's tasks, a quick note, and Snip to keep part of the screen." },
  { icon: Search, title: "Search from any app", body: "Press ⌥ Space, type a name and the file opens. Change the keys in Settings." },
  { icon: Inbox, title: "A shelf for files", body: "Drag a file and a shelf shows at the edge of the screen. Drop it there to keep a copy in Crate." },
  { icon: FilePlus2, title: "In Finder's menu", body: "Right-click files to add them to Crate, join PDFs into one, or turn them into a PDF." },
  { icon: ClipboardList, title: "Copy history", body: "Press ⌃⌥V to see what you copied today and use it again. Off until you switch it on, and never written to disk." },
  { icon: LayoutGrid, title: "Widgets on the desktop", body: "A glass panel with today's tasks, a note and recent files, under your windows. Switch it on in Settings." },
];

const QUESTIONS = [
  { q: "Why does macOS warn me the first time?", a: "Apple checks apps from makers in its paid developer programme, and Crate isn't in it yet, so macOS can't say who made it. You allow it once, in System Settings. Only do that for a copy you downloaded from this page or from Crate's GitHub." },
  { q: "Will it run on my Mac?", a: `It needs an ${MAC_NEEDS}. Not sure? Choose Apple menu → About This Mac: the chip should say Apple M1, M2 or newer. On an Intel Mac, install Crate from your browser instead.` },
  { q: "I have an older copy. How do I get the new one?", a: "Quit Crate, download it again from this page and drag it onto Applications, choosing Replace. Your files stay where they are. macOS may ask you to allow it once more." },
  { q: "Does it keep running when I close the window?", a: "Yes, so the menu bar, search and shelf work. To stop it, choose Quit Crate. If you switch everything off in Settings, Menu bar, closing the window quits it." },
  { q: "Does copy history keep my passwords?", a: "It skips what password managers mark as secret, and anything copied while one of the well-known ones is in front. A password copied from somewhere else, such as a web page, looks like any other text, so it would be kept until you clear it, quit Crate or a day passes." },
  { q: "How do I remove it?", a: "Quit Crate and drag it from Applications to the Trash. Files you saved to their original place stay there. Crate's own library stays in your Library folder until you delete it." },
];

export default function DownloadPage() {
  return (
    <SitePageLight tag="Free during the beta" title="Hunting for the right app again?" dim="Crate for Mac opens it." lead="The same workspace as the website, as an app on your Mac. Download it, drag it across, and make it the place your files open.">
      <div aria-hidden className="pointer-events-none absolute -top-[330px] right-[8%] hidden lg:block xl:right-[14%]">
        <span className="pointer-events-auto">
          <CrateAlive size={150} />
        </span>
      </div>
      <div className="mx-auto -mt-2 flex max-w-[1180px] flex-wrap items-center gap-x-6 gap-y-3 px-5 pb-10 md:px-8">
        <MacDownload />
        <p className={`max-w-[34ch] text-[13px] leading-[1.5] ${INK2}`}>
          Needs an {MAC_NEEDS}.
        </p>
      </div>

      <Frame id="install" label="How to install Crate" dark>
        <Head dark tag="How to install" title="Not sure how to install it?" dim="Try it here first." side="This is a working model, so nothing on your computer changes. Drag the crate, click the buttons, and you'll know every step." />
        <MacInstaller />
      </Frame>

      <Frame label="What the Mac app adds">
        <Head tag="Why the app" title="Why get the app?" dim="The whole website, plus your Mac." />
        <ul className="grid gap-4 px-6 pb-12 sm:grid-cols-2 md:px-12 md:pb-16 lg:grid-cols-5">
          {PERKS.map((p) => (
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

      <Frame id="browser" label="Windows, Chromebook and Intel Macs">
        <div className="grid items-center gap-8 px-6 py-12 md:grid-cols-[1.2fr_1fr] md:px-12 md:py-14">
          <div>
            <h2 className={`text-balance text-[clamp(26px,3vw,36px)] font-semibold leading-[1.08] tracking-[-0.03em] ${INK}`}>Windows, Chromebook or an Intel Mac?</h2>
            <p className={`mt-3 max-w-[52ch] text-[16px] leading-[1.55] ${INK2}`}>Install Crate from Chrome or Edge. It gets its own window and icon, and can open your files too.</p>
          </div>
          <div className="md:justify-self-end">
            <InstallApp />
          </div>
        </div>
      </Frame>

      <Frame label="Browser extension">
        <div className="grid items-center gap-8 px-6 py-12 md:grid-cols-[1.2fr_1fr] md:px-12 md:py-14">
          <div>
            <h2 className={`text-balance text-[clamp(26px,3vw,36px)] font-semibold leading-[1.08] tracking-[-0.03em] ${INK}`}>Found something worth keeping? Save it into Crate</h2>
            <p className={`mt-3 max-w-[52ch] text-[16px] leading-[1.55] ${INK2}`}>A small extension for Chrome, Edge, Brave and Comet. Keep a page, a picture or a file without downloading it first. It works with Crate in the browser, not with the Mac app yet.</p>
          </div>
          <div className="md:justify-self-end">
            <Btn href="/extension/">Get the extension</Btn>
          </div>
        </div>
      </Frame>

      <Frame label="Questions about the Mac app">
        <div className="grid gap-8 px-6 py-12 md:grid-cols-[0.8fr_1.2fr] md:px-12 md:py-16">
          <div>
            <h2 className={`text-[clamp(28px,3.4vw,40px)] font-semibold tracking-[-0.035em] ${INK}`}>Good to know</h2>
            <div className="mt-5 flex flex-wrap gap-3">
              <Btn href={REPO_URL} tone="ghost">
                <ShieldCheck size={15} aria-hidden /> Read the code
              </Btn>
            </div>
          </div>
          <div className="space-y-2">
            {QUESTIONS.map((f) => (
              <details key={f.q} className="group rounded-[14px] border crate-pane px-5 py-4">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-xs text-[16px] font-medium outline-none focus-visible:shadow-focus [&::-webkit-details-marker]:hidden ${INK}`}>
                  {f.q}
                  <FolderOpen size={17} aria-hidden className="shrink-0 text-white transition-transform duration-200 group-open:-rotate-12 group-open:scale-110" />
                </summary>
                <p className={`mt-2 max-w-[62ch] text-[15px] leading-[1.55] ${INK2}`}>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </Frame>
    </SitePageLight>
  );
}
