import type { Metadata } from "next";
import {
  FolderDown,
  Timer,
  Archive,
  AudioLines,
  Bookmark,
  BookOpen,
  BookText,
  Braces,
  CalendarClock,
  CalendarDays,
  ClipboardCopy,
  Command,
  Files,
  FileSpreadsheet,
  FolderInput,
  Globe,
  FileText,
  GraduationCap,
  Highlighter,
  IdCard,
  ImageDown,
  Languages,
  LayoutTemplate,
  Link2,
  Lock,
  Mic,
  Monitor,
  Palette,
  PanelsTopLeft,
  Presentation,
  QrCode,
  ReceiptText,
  Repeat2,
  ScanLine,
  ScanText,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Users,
  WalletCards,
  Waypoints,
  WifiOff,
  WandSparkles,
} from "lucide-react";
import type { ComponentType } from "react";
import { CrateOverview } from "@/components/marketing/crate-overview";
import { Glance } from "@/components/marketing/glance";
import { Jobs } from "@/components/marketing/jobs";
import { FeatureTour } from "@/components/marketing/site/feature-tour";
import { FinalCta } from "@/components/marketing/site/sections";
import { Frame, Head, SitePageLight } from "@/components/marketing/site/ui";
import { formats } from "@crate/file-core";
import { ALL_FEATURES, FEATURE_COUNT } from "@/lib/all-features";
import { STYLES } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates/catalog";

export const metadata: Metadata = { title: "Features", description: "Everything Crate does: open, edit, connect, plan and share every file you own, privately on your device.", alternates: { canonical: "/features/" } };

type Feature = { icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>; title: string; body: string };

const GROUPS: { id: string; tag: string; title: string; dim: string; side: string; items: Feature[] }[] = [
  {
    id: "edit",
    tag: "Edit",
    title: "Only a preview again?",
    dim: "These are real editors.",
    side: "Not previews. Each kind of file gets a studio with the tools it needs, and everything saves as you type.",
    items: [
      { icon: FileText, title: "Documents", body: "Banners, a page icon, to-dos, tables, page breaks, a table of contents and sums worked out as you type. Export to Word or PDF." },
      { icon: FileSpreadsheet, title: "Spreadsheets", body: "A formula bar with 200+ functions, including VLOOKUP, XLOOKUP and SUMIFS, references across sheets, charts, fill down and cell notes. Opens and saves .xlsx." },
      { icon: Highlighter, title: "PDFs", body: "Pen, highlighter, shapes, text and sticky notes. Sign on the page, bookmark pages, then save the marks into the same PDF or keep a copy." },
      { icon: Presentation, title: "Slides", body: "Edit right on PowerPoint slides: move, resize and format text and pictures, add slides, shapes and tables, change the theme. Charts and animations you don't touch are kept." },
      { icon: Braces, title: "Markdown, data and code", body: "Markdown with a live preview. CSV and JSON you can query, format and convert. Code with highlighting." },
      { icon: AudioLines, title: "Images, audio and video", body: "View photos, play audio and video, and look inside ZIP archives without unpacking them first." },
    ],
  },
  {
    id: "work",
    tag: "Work it does for you",
    title: "Doing the same boring job every week?",
    dim: "Hand it over.",
    side: "These use the AI you choose. Crate checks each answer against your files and does the sums itself.",
    items: [
      { icon: FileSpreadsheet, title: "Bills to Excel", body: "Photos and PDFs of bills become one sheet. Each row opens the bill it came from, and anything unclear is marked." },
      { icon: ReceiptText, title: "Match bills with the bank", body: "Your statement beside your bills: what's paid, what isn't, and payments with no bill." },
      { icon: FolderDown, title: "Client papers", body: "A checklist for each client and one link for them. What they send is checked and ticked off." },
      { icon: ShieldCheck, title: "Check before you send", body: "Wrong totals, blanks, dates that don't exist and names that don't match, before the other person sees them." },
      { icon: Repeat2, title: "What changed?", body: "Two versions side by side: every amount, date and sentence that's different." },
      { icon: Highlighter, title: "Fill my form", body: "Fills a PDF form from your own papers and shows where each answer came from. You check it, then sign." },
      { icon: Presentation, title: "File to presentation", body: "A report or a sheet becomes a PowerPoint file, with charts drawn from the real numbers." },
      { icon: Languages, title: "Translate a file", body: "The same file in another language, with its layout, tables and pictures kept." },
      { icon: CalendarClock, title: "Dates that cost money", body: "Rent, insurance and contracts: when each renews, what it costs and when to give notice." },
      { icon: Users, title: "Meeting to tasks", body: "Notes become tasks, each with a person, a date and the line it came from." },
      { icon: GraduationCap, title: "Study pack", body: "Your notes become what matters, cards, a quiz and questions to answer in your own words." },
      { icon: Bookmark, title: "Saved videos and pages", body: "Keep YouTube videos, podcasts and web pages in lists of your own, with notes tied to the moment they're about." },
      { icon: Users, title: "Team", body: "Shared folders, tasks and approvals. A yes is signed, and shows if the file changed afterwards. Encrypted on each device." },
    ],
  },
  {
    id: "everyday",
    tag: "Everyday tools",
    title: "Yet another website for one small job?",
    dim: "Use the one in Crate.",
    side: "Small tools, all in one place. They're free with a free account, and what they make is an ordinary file you can keep or download.",
    items: [
      { icon: ImageDown, title: "Photo under 50 KB", body: "Pick a limit such as 20, 50 or 100 KB, or exact pixels, and get the best photo that fits. For exam, job and government forms." },
      { icon: IdCard, title: "Passport photo and signature", body: "Crop to 35 × 45 mm, 2 × 2 in or your own size, and make a sheet to print. Clean the paper out from behind a signature." },
      { icon: ScanLine, title: "Document scanner", body: "Photograph pages. Crate finds the corners, straightens the paper, clears the shadows and makes one PDF." },
      { icon: ReceiptText, title: "Invoice with GST", body: "CGST, SGST and IGST worked out, the total in words, and a UPI QR code to pay with. Saved as a PDF." },
      { icon: QrCode, title: "QR codes", body: "Make one for a link, text, Wi-Fi or a UPI payment. Read one with the camera or from a picture, and see the address before you open it." },
      { icon: WalletCards, title: "Money", body: "Say it, type it or photograph the bill. Totals, limits and charts for the month, kept in a file you own." },
      { icon: WandSparkles, title: "Names from what's inside", body: "Files called 94856.xlsx or document (3).pdf get a name from the words in them, on your device. Undo or change any of them." },
      { icon: FolderInput, title: "Files sort themselves", body: "A new bill, marksheet or rental agreement goes into the folder it belongs in. Choose the folders, add your own rules, or undo it." },
      { icon: CalendarClock, title: "Important dates", body: "Due dates, last dates and expiry dates found inside your files, shown on Home before they arrive. Add one to Plan or your calendar." },
      { icon: Globe, title: "Browser extension", body: "Save a web page, a picture or a file straight into Crate from Chrome, Edge, Brave or Comet." },
      { icon: Files, title: "Find duplicates", body: "See files you have more than once, by what's in them and not by name, and move the spare copies to Trash." },
      { icon: GraduationCap, title: "Flashcards and quiz", body: "Cards made from the questions and definitions in your own notes. The ones you miss come back sooner." },
      { icon: AudioLines, title: "Voice note", body: "Record, pause and save sound as a file. In the browser for now, not the Mac app." },
      { icon: Bookmark, title: "Saved", body: "Videos, podcasts and pages in lists of your own, with notes tied to the moment they're about." },
      { icon: CalendarDays, title: "Exam plan", body: "Your syllabus and the exam date become a plan for each day. If you fall behind, Catch up spreads what is left over the days you have." },
      { icon: Timer, title: "Focus", body: "One file, a timer, and everything else out of the way until you're done." },
      { icon: Smartphone, title: "Phone to computer", body: "Scan a code with your phone and its files land in Crate. No cable, app or account." },
      { icon: FolderDown, title: "Collect files", body: "Send one link, and other people's files arrive in a folder of yours. They need no account and can't see anything else." },
    ],
  },
  {
    id: "read",
    tag: "Read & keep",
    title: "Lost your place in a long PDF?",
    dim: "Crate remembers it.",
    side: "For long PDFs, books and documents, and for the files you'd like to keep to yourself.",
    items: [
      { icon: BookOpen, title: "Read mode", body: "Full screen, with warm, grey or night pages. Read aloud, let the page scroll by itself, and open the file again where you stopped." },
      { icon: BookText, title: "EPUB books", body: "Open .epub files with a chapter list, in the font and size you like. Books with copy protection can't be opened." },
      { icon: Smartphone, title: "iPhone photos", body: "HEIC photos open in the browser and convert to JPG, PNG, WebP or PDF." },
      { icon: ClipboardCopy, title: "Copy text from a photo", body: "The printed English words in a picture, read on your device, ready to copy or save as a note." },
      { icon: Lock, title: "Locked folders", body: "Put files behind a password. Names and contents are encrypted on your device; if you forget the password, nobody can open it." },
      { icon: Tag, title: "Tags and ZIP", body: "Tag files and filter by tag. Pack several files or folders into one ZIP." },
    ],
  },
  {
    id: "canvas",
    tag: "Connect & plan",
    title: "Notes here, plans there?",
    dim: "Keep them beside the files.",
    side: "Link files and ideas, plan your week, and turn talk into notes, right beside the files they're about.",
    items: [
      { icon: Waypoints, title: "Boards that show the proof", body: "Drop files on a board and AI turns them into short cards. Press one and the file opens at the exact place it came from. Things that don't match are marked in red. Turn the board into a report, slides or a list. Needs an AI you choose; free ones work." },
      { icon: Share2, title: "Graph of your files", body: "Every file, folder and tag by name, joined by mentions, tags, boards and shared words. Filter it, colour it, or see only what's around one file." },
      { icon: CalendarDays, title: "Plan", body: "Days, weeks and months. Type “Call Sam tomorrow 3pm” and it lands on the right hour. Drag tasks, set repeats and reminders, doodle notes." },
      { icon: LayoutTemplate, title: `${TEMPLATES.length} templates`, body: "Journals, to-dos, budgets, trackers, planners and meeting notes. Each makes a normal file you can edit, and you can save your own." },
      { icon: Mic, title: "Speak to write", body: "Press Dictate and talk. Say “my to-do list is…” and it becomes a checklist with boxes; list your points and they become bullets; anything else becomes tidy paragraphs. Uses your browser's speech service or, with one free download, listens on your device alone." },
      { icon: Users, title: "Meeting notes", body: "Take notes and, if everyone agrees, transcribe what your microphone hears. Get a summary, decisions and action items from the AI you choose." },
      { icon: PanelsTopLeft, title: "Tabs, groups and split view", body: "Keep files open in tabs, pin them, put them in named, coloured groups, or work on two side by side." },
    ],
  },
  {
    id: "find",
    tag: "Find & share",
    title: "Can't remember the file's name?",
    dim: "Search the words inside.",
    side: "Search reaches inside your files, and sharing keeps the file in the link instead of on a server.",
    items: [
      { icon: Command, title: "⌘K finds everything", body: "File names, the words inside files and every command, from anywhere in Crate." },
      { icon: ScanText, title: "Reads scanned pages", body: "Text in scanned PDFs and photos is read on your device (OCR), so search finds it too." },
      { icon: Sparkles, title: "Ask your files", body: "Ask a question and get an answer from your own files, with the page it came from. Choose a free AI, your own key, or a model on your own computer." },
      { icon: Repeat2, title: "Convert on your device", body: "Between formats, PDF to Word included, without sending the file anywhere." },
      { icon: Share2, title: "One share link", body: "Choose whether people can view or edit, an end date and a password. Files are encrypted on your device first, so only people with the link can read them." },
      { icon: Link2, title: "Edit together, live", body: "Documents, Word, sheets, PDFs and code. Changes and cursors appear as people type, encrypted on each device first." },
    ],
  },
  {
    id: "yours",
    tag: "Private & yours",
    title: "Who else can see your files?",
    dim: "Nobody, unless you share.",
    side: "Crate is a workspace on your device, not a cloud drive. Make it look and speak the way you like.",
    items: [
      { icon: ShieldCheck, title: "Nothing uploaded", body: "Files live in your browser's storage on your device. Crate runs no server that sees them." },
      { icon: WifiOff, title: "Works offline", body: "Once loaded, Crate keeps working without a connection." },
      { icon: Monitor, title: "Browser or Mac app", body: "Use it in any modern browser, or download the 19 MB Mac app: files open with a double-click and save back where they came from." },
      { icon: Palette, title: "Themes and colours", body: `${STYLES.length} styles that change the whole look, from Professional (clean white or soft black, nothing moving) to Nightfall, 25 themes or your own from any colour, light or dark, corners, density and custom file icons.` },
      { icon: Languages, title: "Four languages", body: "Menus and settings in English, Hindi, Spanish and French." },
      { icon: Archive, title: "Archive, don't delete", body: "Clear old files out of the way and restore them whenever you like. Versions let you go back and compare." },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <SitePageLight tag="Features" title="What can one app really do?" dim={`${formats.length} formats, and all of this.`} lead="Open, edit, connect, plan and share every file you own, privately, in your browser or on your Mac.">
      <Frame dark id="tour" label="Product tour">
        <Head dark tag="Product tour" title="Want to see it working?" dim="Seven demos, about a minute." side="Each one is drawn from the real app. Pick a tab, or let it play." />
        <div className="border-t border-white/[0.07]">
          <FeatureTour />
        </div>
        <Glance shown={7} className="mx-4 mb-4 md:mx-8 md:mb-8" />
      </Frame>
      <Frame id="jobs" label="Jobs Crate does">
        <Head tag="Jobs" title="What do your files need today?" dim="Crate does the slow part." side="Eight of them, drawn from the real app. Press one to start it with your own file." />
        <div className="border-t border-white/10 p-4 md:p-8">
          <Jobs />
          <Glance shown={8} />
        </div>
      </Frame>
      <Frame id="studios" label="A studio for each kind of file">
        <Head tag="Studios" title="Will it work with your file?" dim="Pick one and see." side="There's a studio for each kind, with the tools that kind needs. Every one says what it can't keep before you save or export." />
        <div className="border-t border-white/10 p-4 md:p-8">
          <CrateOverview />
          <Glance shown={18} />
        </div>
      </Frame>
      {GROUPS.map((g) => (
        <Frame key={g.id} id={g.id} label={g.tag}>
          <Head tag={g.tag} title={g.title} dim={g.dim} side={g.side} />
          <ul className="grid border-t border-white/10 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map(({ icon: Icon, title, body }) => (
              <li key={title} className="border-b border-white/10 p-8 sm:max-lg:[&:nth-child(odd)]:border-r lg:[&:not(:nth-child(3n))]:border-r md:p-10">
                <span className="grid size-10 place-items-center rounded-[10px] bg-white/10 text-white">
                  <Icon size={18} aria-hidden />
                </span>
                <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.015em] text-white">{title}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-white/70">{body}</p>
              </li>
            ))}
          </ul>
        </Frame>
      ))}
      <Frame id="everything" label="Everything">
        <Head tag="Everything" title={`${FEATURE_COUNT} things.`} dim="Count them." side="The whole list, one line each. If it's here, it works today." />
        <div className="everything border-t border-white/10 p-6 md:p-10 lg:columns-3 lg:gap-12 sm:max-lg:columns-2 sm:max-lg:gap-10">
          {ALL_FEATURES.map((g) => (
            <section key={g.group} className="mb-9">
              <h3 className="mb-2.5 break-after-avoid text-[17px] font-semibold tracking-[-0.015em] text-white">{g.group}</h3>
              <ul className="text-[14.5px] leading-[1.45] text-white/75">
                {g.items.map((item) => (
                  <li key={item} className="flex break-inside-avoid border-t border-white/[0.07] py-1.5">
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Frame>
      <FinalCta />
    </SitePageLight>
  );
}
