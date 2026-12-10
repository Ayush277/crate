import { FormatGlyph, Kbd } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { CURRENT_PHASE } from "@/lib/format-plan";
import { shortcutKeys, shortcuts } from "@/lib/shortcuts";

const studios: { name: string; family: FileFamily; ext: string; body: string; status: string }[] = [
  { name: "Spreadsheet Studio", family: "sheet", ext: "xlsx", body: "Open workbooks and CSV, sort and filter, edit values, export. Tells you what a file would lose before you edit or export it.", status: "Available" },
  { name: "Document Studio", family: "doc", ext: "docx", body: "Write Crate documents with autosave. Preview Word files and convert them, with a list of what conversion drops.", status: "Available" },
  { name: "PDF & Media", family: "pdf", ext: "pdf", body: "PDF reading with zoom and page jumps; PNG, JPEG, GIF, WebP and SVG images; audio and video your browser can play; ZIP archives listed and extracted safely.", status: "Available" },
  { name: "Developer Studio", family: "code", ext: "json", body: "JSON, YAML, XML, SQL, logs and source code with tree views, syntax highlighting and errors shown where they are. Nothing is ever executed.", status: "Available" },
  { name: "Presentation Studio", family: "slide", ext: "pptx", body: "Approximate PowerPoint slide preview with thumbnails and present mode, plus an exact text outline with speaker notes. Viewing only.", status: "Available · preview is approximate" },
];

const sample: { name: string; family: FileFamily; ext: string; size: string; when: string }[] = [
  { name: "Q3 vendor invoices.xlsx", family: "sheet", ext: "xlsx", size: "248 KB", when: "Today 09:42" },
  { name: "Lease agreement, Flat 4B.pdf", family: "pdf", ext: "pdf", size: "1.8 MB", when: "Yesterday" },
  { name: "Thesis draft v7.docx", family: "doc", ext: "docx", size: "611 KB", when: "8 Dec" },
  { name: "Board update, November.pptx", family: "slide", ext: "pptx", size: "6.4 MB", when: "2 Dec" },
  { name: "orders-api-response.json", family: "code", ext: "json", size: "84 KB", when: "1 Dec" },
  { name: "site-survey-photos.zip", family: "archive", ext: "zip", size: "42.7 MB", when: "25 Nov" },
];

const faq = [
  { q: "Is Crate free?", a: "Yes. The local-first release needs no account, subscription or paid service." },
  { q: "Is there a Mac app?", a: "Yes, built from the same code, with native Open and Save dialogs, Finder drag-in and a menu bar. There's no signed download yet: for now it's built from source, and Apple's notarisation is a paid step that hasn't been taken." },
  { q: "Where are my files stored?", a: "In your browser's own storage on this device, or on your Mac's disk in the desktop app. Nothing is uploaded. Clearing this site's data in your browser deletes what Crate stored." },
  { q: "Can Crate replace Microsoft Office or Google Workspace?", a: "Not today. Crate opens and edits a defined set of formats with documented limits. The format plan lists exactly what each phase supports." },
  { q: "What works right now?", a: `This is Phase ${CURRENT_PHASE} of 8. You can import and organise files, view PDFs, images, code, spreadsheets, Word files, PowerPoint decks, ZIP archives, audio and video, and edit text, spreadsheets and Crate documents with autosave. The format plan lists the limits of each.` },
];

export default function HomePage() {
  const keyShortcuts = shortcuts.filter((s) => ["palette", "toggleSidebar", "goLibrary", "newTab", "reopenTab", "shortcuts"].includes(s.id));
  return (
    <div className="min-h-dvh bg-app">
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-[1200px] px-4 pb-10 pt-14 md:px-8 md:pt-20">
          <p className="mb-5 inline-flex items-center gap-2 rounded-sm border border-line bg-surface px-2 py-1 text-xs text-ink-2">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden /> In development · Phase {CURRENT_PHASE} of 8
          </p>
          <h1 className="max-w-[14ch] text-[clamp(40px,6.4vw,64px)] font-semibold leading-[1] tracking-[-0.035em] text-ink">
            Everything in one workspace.
          </h1>
          <p className="mt-5 max-w-[56ch] text-lg text-ink-2">
            Spreadsheets, documents, PDFs, slides, data files and media in one calm workspace, on the web and macOS. Local-first:
            your files stay on your device.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/app/" className="inline-flex h-10 items-center rounded-sm bg-accent px-4 text-md font-medium text-accent-ink outline-none hover:bg-accent-hover focus-visible:shadow-focus">
              Open Crate
            </Link>
            <Link href="/formats/" className="inline-flex h-10 items-center rounded-sm bg-surface px-4 text-md font-medium text-ink shadow-1 outline-none hover:bg-hover focus-visible:shadow-focus">
              See the format plan
            </Link>
          </div>
        </section>

        <section aria-label="Design preview" className="mx-auto max-w-[1200px] px-4 md:px-8">
          <div className="overflow-hidden rounded-xl bg-surface shadow-3">
            <div className="flex h-11 items-center gap-3 border-b border-line-subtle bg-app px-4">
              <span className="flex gap-1.5" aria-hidden>
                <i className="size-2.5 rounded-full bg-line" />
                <i className="size-2.5 rounded-full bg-line" />
                <i className="size-2.5 rounded-full bg-line" />
              </span>
              <span className="mx-auto flex h-7 w-full max-w-[360px] items-center justify-between rounded-sm border border-line bg-sunken px-2.5 text-sm text-ink-3">
                Search commands and places <Kbd keys={["⌘", "K"]} />
              </span>
            </div>
            <div className="grid md:grid-cols-[200px_minmax(0,1fr)]">
              <ul className="hidden border-r border-line-subtle bg-app p-2 text-sm text-ink-2 md:block" aria-hidden>
                {["Home", "Recent", "Starred", "Library", "Trash"].map((p) => (
                  <li key={p} className={`rounded-sm px-2.5 py-1.5 ${p === "Library" ? "bg-selected font-medium text-ink" : ""}`}>
                    {p}
                  </li>
                ))}
              </ul>
              <div className="min-w-0">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-6 border-b border-line-subtle px-4 py-2 text-2xs font-medium text-ink-3 max-sm:grid-cols-[minmax(0,1fr)_auto]">
                  <span>Name</span>
                  <span className="text-right">Size</span>
                  <span className="max-sm:hidden">Modified</span>
                </div>
                <ul>
                  {sample.map((f, i) => (
                    <li
                      key={f.name}
                      className={`grid h-10 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-6 border-b border-line-subtle px-4 text-sm last:border-b-0 max-sm:grid-cols-[minmax(0,1fr)_auto] ${i === 1 ? "bg-selected" : ""}`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <FormatGlyph family={f.family} ext={f.ext} className="w-14 shrink-0" />
                        <span className="truncate text-ink">{f.name}</span>
                      </span>
                      <span className="text-right font-mono text-xs text-ink-2">{f.size}</span>
                      <span className="font-mono text-xs text-ink-2 max-sm:hidden">{f.when}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-ink-3">Design preview with sample files. File features ship from Phase 2.</p>
        </section>

        <section className="mx-auto max-w-[1200px] px-4 py-20 md:px-8">
          <h2 className="max-w-[20ch] text-[clamp(28px,3.4vw,44px)] font-semibold leading-[1.05] tracking-[-0.03em]">
            One workspace, a purpose-built studio for each kind of file.
          </h2>
          <ul className="mt-10 divide-y divide-line border-y border-line">
            {studios.map((s) => (
              <li key={s.name} className="grid gap-2 py-5 md:grid-cols-[260px_minmax(0,1fr)_160px] md:items-baseline md:gap-8">
                <h3 className="flex items-center gap-3 text-lg font-semibold">
                  <FormatGlyph family={s.family} ext={s.ext} className="w-14" />
                  {s.name}
                </h3>
                <p className="max-w-[62ch] text-md text-ink-2">{s.body}</p>
                <p className="text-xs text-ink-3 md:text-right">{s.status}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-y border-line-subtle bg-surface">
          <div className="mx-auto grid max-w-[1200px] gap-12 px-4 py-20 md:grid-cols-2 md:px-8">
            <div>
              <h2 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.05] tracking-[-0.03em]">Your files stay with you.</h2>
              <ul className="mt-6 space-y-4 text-md text-ink-2">
                <li><b className="font-semibold text-ink">No account.</b> Open the app and start; nothing to sign up for.</li>
                <li><b className="font-semibold text-ink">Nothing uploaded.</b> Files are read and stored in your browser or on your Mac.</li>
                <li><b className="font-semibold text-ink">Honest about limits.</b> Before an export drops anything, Crate tells you what and asks.</li>
                <li><b className="font-semibold text-ink">Untrusted by default.</b> Scripts, macros and embedded code in files never run.</li>
              </ul>
            </div>
            <div>
              <h2 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.05] tracking-[-0.03em]">Keyboard first.</h2>
              <p className="mt-6 text-md text-ink-2">Everything is one palette away. These work today:</p>
              <dl className="mt-4 divide-y divide-line-subtle border-y border-line-subtle">
                {keyShortcuts.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-4 py-2.5 text-md">
                    <dt>{s.label}</dt>
                    <dd><Kbd keys={shortcutKeys(s, true)} /></dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-ink-3">Shown for macOS; Ctrl and Alt on Windows and Linux.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1200px] gap-10 px-4 py-20 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:px-8">
          <h2 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.05] tracking-[-0.03em]">Questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {faq.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xs text-md font-medium outline-none focus-visible:shadow-focus [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-ink-3 transition-transform duration-[var(--motion-fast)] group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 max-w-[62ch] text-md text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
