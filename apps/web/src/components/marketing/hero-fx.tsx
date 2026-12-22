import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import Link from "next/link";
import { OPEN_HREF } from "./site/ui";
import { WHATS_NEW } from "@/lib/whats-new";

/** The "New" pill above the headline: the latest entry from What's new. */
export function NewsPill() {
  return (
    <Link href={OPEN_HREF} className="site-lens inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13px] text-white/80 outline-none transition-colors hover:text-white focus-visible:shadow-focus">
      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0A0A0A]">NEW</span>
      {WHATS_NEW[0]!.title}
    </Link>
  );
}

/** The kinds of file Crate opens, moving slowly along a glass belt; it stops under the pointer. */
export function FormatRow({ formats }: { formats: { family: FileFamily; ext: string }[] }) {
  const row = (copy: number) => (
    <ul aria-hidden={copy > 0 || undefined} className="flex shrink-0 items-center gap-12 pr-12">
      {formats.map((f) => (
        <li key={f.ext} className="transition-transform duration-300 hover:-translate-y-1">
          <FileTypeIcon ext={f.ext} family={f.family} size={50} title={f.ext} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="site-belt mt-7 flex overflow-hidden rounded-[24px] border crate-pane py-7">
      <div className="site-belt-track flex">
        {row(0)}
        {row(1)}
      </div>
    </div>
  );
}
