import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import { Archive, CalendarDays, Clock3, Library, Search, Sparkles, Star, Waypoints } from "lucide-react";
import type { CSSProperties } from "react";
import { Wordmark } from "@/components/wordmark";

/**
 * The hero's picture of Crate: the library, drawn in HTML from the real app's layout. After a
 * moment the ⌘K search opens and finds a file by a word inside it, as it does in the app.
 */

const FILES: { name: string; ext: string; family: FileFamily; meta: string }[] = [
  { name: "Lease agreement", ext: "pdf", family: "pdf", meta: "2.1 MB · Today" },
  { name: "Budget 2026", ext: "xlsx", family: "sheet", meta: "48 KB · Today" },
  { name: "Trip to Goa", ext: "docx", family: "doc", meta: "12 KB · Yesterday" },
  { name: "Pitch deck", ext: "pptx", family: "slide", meta: "3.4 MB · Mon" },
  { name: "Launch plan", ext: "md", family: "doc", meta: "6 KB · Mon" },
  { name: "Demo", ext: "mp4", family: "media", meta: "21 MB · Sun" },
  { name: "Customers", ext: "csv", family: "sheet", meta: "320 KB · Sat" },
  { name: "Photos", ext: "zip", family: "archive", meta: "88 MB · Sat" },
];

const PLACES = [
  { icon: Library, label: "Library", on: true },
  { icon: Star, label: "Starred" },
  { icon: Clock3, label: "Recent" },
  { icon: CalendarDays, label: "Planner" },
  { icon: Waypoints, label: "Canvas" },
  { icon: Sparkles, label: "Ask your files" },
  { icon: Archive, label: "Archive" },
];

export function AppWindow() {
  return (
    <div aria-hidden className="cs-tilt-in relative overflow-hidden rounded-[14px] border border-white/[0.12] bg-[#0E1016]/95 text-left text-white shadow-[0_-20px_120px_-30px_rgb(39_71_217/0.6),0_50px_100px_-30px_#000] backdrop-blur">
      <div className="flex h-11 items-center gap-3 border-b border-white/[0.07] px-4">
        <span className="flex gap-1.5">
          <i className="size-2.5 rounded-full bg-white/15" />
          <i className="size-2.5 rounded-full bg-white/15" />
          <i className="size-2.5 rounded-full bg-white/15" />
        </span>
        <span className="ml-3 flex h-7 w-[min(360px,45%)] items-center gap-2 rounded-[7px] border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12px] text-white/35">
          <Search size={12} /> Search files, words inside them, commands
          <span className="ml-auto font-mono text-[10.5px]">⌘K</span>
        </span>
        <span className="ml-auto grid size-7 place-items-center rounded-full bg-gradient-to-br from-[#4A66F0] to-[#1B2C8F] text-[11px] font-semibold">AK</span>
      </div>
      <div className="grid h-[440px] grid-cols-[190px_1fr_230px] max-lg:grid-cols-[170px_1fr] max-md:grid-cols-1">
        <div className="border-r border-white/[0.07] p-3 text-[12.5px] text-white/60 max-md:hidden">
          <Wordmark className="!text-white" size={18} nameClassName="text-[14px]" />
          <ul className="mt-4 space-y-0.5">
            {PLACES.map(({ icon: Icon, label, on }) => (
              <li key={label} className={on ? "flex items-center gap-2.5 rounded-[7px] bg-[#2747D9]/20 px-2.5 py-1.5 text-white shadow-[inset_0_0_0_1px_rgb(74_102_240/0.4)]" : "flex items-center gap-2.5 px-2.5 py-1.5"}>
                <Icon size={14} /> {label}
              </li>
            ))}
          </ul>
          <p className="mb-1 mt-5 px-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/30">Pinned</p>
          <ul className="space-y-0.5">
            {["🏝️ Trip to Goa", "📊 Budget 2026", "🧭 Launch plan"].map((p) => (
              <li key={p} className="flex items-center gap-2 px-2.5 py-1.5">
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative p-5">
          <p className="flex items-baseline gap-3 text-[16px] font-medium">
            Library <span className="font-mono text-[10.5px] font-normal uppercase tracking-[0.12em] text-white/30">8 files · all on this device</span>
          </p>
          <ul className="mt-4 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
            {FILES.map((f, i) => (
              <li
                key={f.name}
                className={`cs-pop rounded-[10px] border p-2.5 ${i === 1 ? "border-[#4A66F0] shadow-[0_0_24px_-6px_rgb(74_102_240/0.9)]" : "border-white/[0.07] bg-white/[0.02]"}`}
                style={{ "--t": `${0.9 + i * 0.07}s` } as CSSProperties}
              >
                <div className="grid h-[70px] place-items-center rounded-[7px] bg-white/[0.04]">
                  <FileTypeIcon ext={f.ext} family={f.family} size={30} />
                </div>
                <p className="mt-2 truncate text-[12px] font-medium">
                  {f.name}.{f.ext}
                </p>
                <p className="text-[10.5px] text-white/35">{f.meta}</p>
              </li>
            ))}
          </ul>
          {/* ⌘K: opens over the library and finds the lease by a word inside it. */}
          <div className="absolute inset-0 grid place-items-start justify-center bg-black/40 pt-12 backdrop-blur-[2px] cs-fade" style={{ "--t": "2.4s" } as CSSProperties}>
            <div className="cs-pop w-[min(420px,90%)] overflow-hidden rounded-[12px] border border-white/[0.12] bg-[#13151D] shadow-2xl" style={{ "--t": "2.5s" } as CSSProperties}>
              <p className="flex items-center gap-2 border-b border-white/[0.07] px-3.5 py-3 text-[13px]">
                <Search size={14} className="text-white/40" />
                <span className="cs-type cs-caret" style={{ "--t": "2.9s", "--d": "0.7s", "--n": 7 } as CSSProperties}>deposit</span>
              </p>
              <ul className="p-1.5 text-[12.5px]">
                <li className="cs-pop flex items-center gap-2.5 rounded-[8px] bg-[#2747D9]/25 px-2.5 py-2" style={{ "--t": "3.8s" } as CSSProperties}>
                  <FileTypeIcon ext="pdf" family="pdf" size={18} />
                  <span>
                    Lease agreement.pdf
                    <span className="block text-[11px] text-white/45">
                      …the <mark className="rounded-[2px] bg-[#4A66F0]/40 px-0.5 text-white">deposit</mark> is returned within ten working days…
                    </span>
                  </span>
                  <span className="ml-auto font-mono text-[10px] text-white/40">page 2</span>
                </li>
                <li className="cs-pop flex items-center gap-2.5 px-2.5 py-2 text-white/60" style={{ "--t": "3.95s" } as CSSProperties}>
                  <FileTypeIcon ext="xlsx" family="sheet" size={18} />
                  Budget 2026.xlsx <span className="text-white/35">· “Deposit” in B7</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="border-l border-white/[0.07] p-4 text-[12px] text-white/55 max-lg:hidden">
          <p className="text-[13.5px] font-medium text-white">Budget 2026.xlsx</p>
          <div className="mt-3 flex h-16 items-end gap-1">
            {[40, 55, 48, 70, 62, 85, 76, 95].map((h, i) => (
              <i key={i} className="cs-grow-y flex-1 rounded-t-[2px] bg-gradient-to-t from-[#2747D9]/30 to-[#4A66F0]" style={{ height: `${h}%`, "--t": `${1.2 + i * 0.06}s` } as CSSProperties} />
            ))}
          </div>
          {[
            ["Kind", "Excel workbook"],
            ["Sheets", "3"],
            ["Stored", "This device"],
          ].map(([k, v]) => (
            <p key={k} className="flex justify-between border-b border-dashed border-white/[0.08] py-2">
              {k}
              <b className="font-medium text-white">{v}</b>
            </p>
          ))}
          <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-white/30">Connected files</p>
          <p className="mt-2 rounded-full border border-white/[0.08] px-2.5 py-1 text-[11.5px] text-[#C9D2FF]">🧭 Launch plan · depends on</p>
          <p className="mt-1.5 rounded-full border border-white/[0.08] px-2.5 py-1 text-[11.5px] text-[#C9D2FF]">🏝️ Trip to Goa · pinned</p>
        </div>
      </div>
    </div>
  );
}
