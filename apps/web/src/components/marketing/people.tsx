"use client";

import { cx } from "@crate/ui";
import {
  ArrowRight,
  AudioLines,
  BellRing,
  Bookmark,
  BookOpen,
  Bot,
  Briefcase,
  Calculator,
  CalendarDays,
  Columns2,
  Feather,
  FileSpreadsheet,
  FileText,
  GitCompare,
  ListChecks,
  Scale,
  SearchCheck,
  Files,
  FolderDown,
  GraduationCap,
  Highlighter,
  House,
  IdCard,
  ImageDown,
  Laptop,
  Layers,
  Link2,
  Lock,
  Mic,
  PenLine,
  Presentation,
  QrCode,
  ReceiptText,
  ScanLine,
  ScanText,
  School,
  Smartphone,
  Store,
  Table2,
  Timer,
  Users,
  Wallet,
  WandSparkles,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { toolHref } from "@/lib/tools/list";
import { OPEN_HREF } from "./site/ui";

type Use = [icon: LucideIcon, title: string, body: string, href: string];
interface Person {
  id: string;
  icon: LucideIcon;
  who: string;
  /** Something that really happens to them, and what Crate does about it. */
  ask: string;
  answer: string;
  uses: Use[];
  go: [label: string, href: string];
}

/** Who Crate is for. Every line is something it does today. */
const PEOPLE: Person[] = [
  {
    id: "students",
    icon: GraduationCap,
    who: "Students",
    ask: "Exam in two weeks and forty PDFs to read?",
    answer: "Get a plan for every day, and cards to test yourself.",
    uses: [
      [CalendarDays, "Exam plan", "Your syllabus and a date become a plan for each day.", toolHref("exam")],
      [Layers, "Study pack", "Your notes become what matters, cards, a quiz and questions.", toolHref("study")],
      [BookOpen, "Read mode", "Read aloud, night pages, and it opens where you stopped.", "/features/#read"],
      [Bookmark, "Lectures and playlists", "Your notes stay on the minute they're about.", toolHref("links")],
      [Mic, "Speak to write", "Talk, and get paragraphs, bullets or a checklist.", "/features/#canvas"],
      [Timer, "Focus", "One file, a timer, and nothing else on screen.", toolHref("focus")],
    ],
    go: ["Make my exam plan", toolHref("exam")],
  },
  {
    id: "applicants",
    icon: IdCard,
    who: "Job and exam applicants",
    ask: "Form rejected your photo again?",
    answer: "Get it under 50 KB in the exact size they want.",
    uses: [
      [ImageDown, "Photo under 50 KB", "Or 20, or 100, or exact pixels. The best photo that fits.", "/tools/compress-photo-to-50kb/"],
      [IdCard, "Passport photo", "Crop to the right size and make a sheet to print.", "/tools/passport-size-photo-maker/"],
      [PenLine, "Signature", "Clean the paper out from behind it and shrink it.", "/tools/signature-resize-20kb/"],
      [ScanLine, "Marksheets to PDF", "Photograph the pages and get one straight, clean PDF.", "/tools/document-scanner-online/"],
      [FileText, "Your CV", "Edit the Word file and save it as a PDF.", "/tools/open-word-online/"],
      [BellRing, "Last dates", "Found inside your files and shown before they arrive.", toolHref("dates")],
    ],
    go: ["Fix my photo", toolHref("photo")],
  },
  {
    id: "office",
    icon: Briefcase,
    who: "Office teams",
    ask: "Ten windows open to finish one report?",
    answer: "Keep the sheet, the document and the slides in one.",
    uses: [
      [FileSpreadsheet, "Excel files", "200+ formulas, charts and pivots, saved to the same .xlsx.", "/tools/open-excel-online/"],
      [Presentation, "Word and PowerPoint", "Edit the document and the slides, then save them back.", "/features/#edit"],
      [ListChecks, "Meeting to tasks", "Each with a person, a date and the line it came from.", toolHref("meeting")],
      [ScanText, "Search inside files", "Type a word and find the file it's in, scans included.", "/features/#find"],
      [Users, "Edit together, live", "See changes and cursors as people type.", "/features/#find"],
      [SearchCheck, "Check before you send", "Wrong totals, blanks and names that don't match, found first.", toolHref("check")],
    ],
    go: ["Open my files", OPEN_HREF],
  },
  {
    id: "business",
    icon: Store,
    who: "Shops and small businesses",
    ask: "Still typing every bill by hand?",
    answer: "Drop them in and get one Excel sheet.",
    uses: [
      [ReceiptText, "Invoice with GST", "Tax worked out, total in words, saved as a PDF.", "/tools/gst-invoice-generator/"],
      [QrCode, "QR codes", "For UPI, your Wi-Fi, a menu or a link.", "/tools/qr-code-generator/"],
      [Wallet, "Money", "Say or type what you spent. See where the month went.", "/tools/expense-tracker-online/"],
      [BellRing, "Due dates", "Crate finds them in your bills and reminds you.", toolHref("dates")],
      [FileSpreadsheet, "Bills to Excel", "One sheet from many bills. Each row opens its bill.", toolHref("bills")],
      [FolderDown, "Collect papers", "Send one link. Their files land in your folder.", toolHref("collect")],
    ],
    go: ["Turn bills into a sheet", toolHref("bills")],
  },
  {
    id: "freelancers",
    icon: Laptop,
    who: "Freelancers",
    ask: "Client sent a contract, a brief and a budget?",
    answer: "Read, sign and bill without leaving the window.",
    uses: [
      [PenLine, "Sign PDFs", "Sign on the page and save it into the same file.", "/tools/pdf-editor-online/"],
      [ReceiptText, "Invoices", "Fill in the work and send a clean PDF.", "/tools/gst-invoice-generator/"],
      [Link2, "Share links", "With a password and an end date, encrypted first.", "/features/#find"],
      [Lock, "Locked folders", "Client files behind a password, on your device.", "/tools/password-protect-files/"],
      [CalendarDays, "Plan", "Type “Call Sam tomorrow 3pm” and it lands on the hour.", "/tools/daily-planner-online/"],
      [GitCompare, "What changed?", "The new contract beside the old one, line by line.", toolHref("compare")],
    ],
    go: ["Open a contract", OPEN_HREF],
  },
  {
    id: "teachers",
    icon: School,
    who: "Teachers",
    ask: "Thirty assignments in thirty chats?",
    answer: "Send one link and get them all in one folder.",
    uses: [
      [FolderDown, "Collect assignments", "Students open the link and add a file. No account.", toolHref("collect")],
      [Highlighter, "Mark papers", "Pen, highlighter and notes, right on the PDF.", "/tools/pdf-editor-online/"],
      [Table2, "Marks in a sheet", "Totals, averages and charts worked out for you.", "/tools/open-excel-online/"],
      [Presentation, "Lesson slides", "Edit a PowerPoint and present it from Crate.", "/tools/open-powerpoint-online/"],
      [Layers, "Quick quiz", "Question cards made from your lesson notes.", "/tools/flashcard-maker/"],
      [Link2, "Share notes", "A link students can read but not change.", "/features/#find"],
    ],
    go: ["Collect assignments", toolHref("collect")],
  },
  {
    id: "accounts",
    icon: Calculator,
    who: "Accounts and finance",
    ask: "Which payment goes with which bill?",
    answer: "Put the statement beside the bills and see.",
    uses: [
      [WandSparkles, "Names from what's inside", "On your device, and you can undo any of them.", toolHref("names")],
      [Files, "Find duplicates", "The same file saved twice, whatever it's called.", toolHref("duplicates")],
      [Scale, "Match bills with the bank", "What's paid, what isn't, and payments with no bill.", toolHref("match")],
      [Table2, "CSV and Excel", "Open a bank export, filter it, save it as .xlsx.", "/tools/csv-viewer-online/"],
      [FolderDown, "Client papers", "A checklist for each client, ticked off as papers arrive.", toolHref("clients")],
      [Lock, "Locked folders", "Salary sheets behind a password.", "/tools/password-protect-files/"],
    ],
    go: ["Match my bills", toolHref("match")],
  },
  {
    id: "writers",
    icon: Feather,
    who: "Writers and researchers",
    ask: "Where did you read that?",
    answer: "Every card opens the page it came from.",
    uses: [
      [Columns2, "Split view", "The paper on the left, your draft on the right.", "/features/#canvas"],
      [Waypoints, "Boards from your files", "Sources become cards. Join them, then write from them.", "/app/?example"],
      [BookOpen, "Books and papers", "EPUB and PDF, in the size and light you like.", "/tools/epub-reader-online/"],
      [Bot, "Ask your files", "Answers with the page they came from, using an AI you choose.", "/features/#find"],
      [Mic, "Speak to write", "Say the paragraph and fix it later.", "/features/#canvas"],
      [Bookmark, "Saved", "Pages, videos and podcasts in lists of your own, with notes.", toolHref("links")],
    ],
    go: ["Open my sources", OPEN_HREF],
  },
  {
    id: "home",
    icon: House,
    who: "Everyone at home",
    ask: "Where did that insurance paper go?",
    answer: "Scan it once, then find it by any word on it.",
    uses: [
      [ScanLine, "Scan papers", "Photos of pages become one straight PDF.", "/tools/document-scanner-online/"],
      [BellRing, "Expiry dates", "Found inside your files and shown before they arrive.", toolHref("dates")],
      [Smartphone, "Phone to computer", "Scan a code and the files are there. No cable.", toolHref("phone")],
      [ImageDown, "iPhone photos", "HEIC photos open, and turn into JPG.", "/tools/heic-to-jpg/"],
      [Lock, "IDs and papers", "In a folder only your password opens.", "/tools/password-protect-files/"],
      [AudioLines, "Voice notes", "Record it now and keep it as a file.", "/tools/voice-recorder-online/"],
    ],
    go: ["Scan a paper", toolHref("scan")],
  },
];

/**
 * Pick who you are and see what Crate does for your day. Every panel is on the page from the start,
 * in one grid cell, so picking someone never moves what's below, and search engines read them all.
 */
export function People() {
  const [who, setWho] = useState(PEOPLE[0]!.id);
  const list = useRef<HTMLDivElement>(null);
  const move = (e: KeyboardEvent) => {
    const at = PEOPLE.findIndex((p) => p.id === who);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: PEOPLE.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + PEOPLE.length) % PEOPLE.length;
    setWho(PEOPLE[next]!.id);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)] lg:gap-5">
      <div ref={list} role="tablist" aria-label="Who are you?" onKeyDown={move} className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap lg:gap-1">
        {PEOPLE.map(({ id, icon: Icon, who: name }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`who-${id}`}
            aria-selected={who === id}
            aria-controls={`for-${id}`}
            tabIndex={who === id ? 0 : -1}
            onClick={() => setWho(id)}
            className="site-who"
          >
            <Icon size={17} aria-hidden className="shrink-0" />
            {name}
          </button>
        ))}
      </div>
      <div className="site-for relative grid overflow-hidden rounded-[24px] border">
        {PEOPLE.map(({ id, ask, answer, uses, go }) => (
          <div key={id} role="tabpanel" id={`for-${id}`} aria-labelledby={`who-${id}`} className={cx("site-for-one flex flex-col p-6 [grid-area:1/1] md:p-9", who === id ? null : "invisible")}>
            <h3 className="max-w-[22ch] text-balance text-[clamp(26px,3vw,38px)] font-medium leading-[1.08] tracking-[-0.035em] text-white">
              {ask} <span className="site-ink">{answer}</span>
            </h3>
            <ul className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
              {uses.map(([Icon, title, body, href]) => (
                <li key={title}>
                  <Link href={href} className="group flex gap-3 rounded-[10px] outline-none focus-visible:shadow-focus">
                    <Icon size={18} aria-hidden className="mt-0.5 shrink-0 text-[#9DB6FF]" />
                    <span>
                      <span className="block text-[15px] font-semibold text-white underline-offset-4 group-hover:underline">{title}</span>
                      <span className="mt-0.5 block text-[13.5px] leading-[1.45] text-white/70">{body}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-8">
              <Link href={go[1]} className="site-btn site-btn-white">
                {go[0]} <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
