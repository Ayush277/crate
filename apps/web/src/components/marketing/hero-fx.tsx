import { FileTypeIcon } from "@crate/ui";
import { ArrowDown } from "lucide-react";
import type { FileFamily } from "@crate/design-system";

/** The pill above the headline: who Crate is for, one press from the part of the page about them. News about updates is inside Crate. */
export function NewsPill() {
  return (
    <a href="#people" className="site-lens group inline-flex items-center gap-2.5 rounded-full border py-1 pl-1 pr-3.5 text-[13px] text-white/85 outline-none transition-colors hover:text-white focus-visible:shadow-focus">
      <span className="rounded-full bg-[#3357F0] px-2.5 py-1 text-[11.5px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.4)]">Free</span>
      For students, offices and small shops
      <ArrowDown size={13} aria-hidden className="transition-transform duration-200 group-hover:translate-y-0.5" />
    </a>
  );
}

/** The kinds of file Crate opens, passing slowly by; the row stops under the pointer. */
export function FormatRow({ formats }: { formats: { family: FileFamily; ext: string }[] }) {
  const row = (copy: number) => (
    <ul aria-hidden={copy > 0 || undefined} className="flex shrink-0 items-center gap-11 pr-11">
      {formats.map((f) => (
        <li key={f.ext} className="transition-transform duration-300 hover:-translate-y-1">
          <FileTypeIcon ext={f.ext} family={f.family} size={42} title={f.ext} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="site-belt flex min-w-0 overflow-hidden py-2">
      <div className="site-belt-track flex">
        {row(0)}
        {row(1)}
      </div>
    </div>
  );
}
