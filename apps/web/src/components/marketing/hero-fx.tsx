import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import Link from "next/link";
import { OPEN_HREF } from "./site/ui";
import { WHATS_NEW } from "@/lib/whats-new";

/** The "New" pill above the headline: the latest entry from What's new. */
export function NewsPill() {
  return (
    <Link href={OPEN_HREF} className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white py-1 pl-1 pr-3 text-[13px] text-[#404040] transition-colors hover:border-black/15">
      <span className="rounded-full bg-[#2747D9] px-2 py-0.5 text-[11px] font-semibold text-white">NEW</span>
      {WHATS_NEW[0]!.title}
    </Link>
  );
}

/** The kinds of file Crate opens, as a row of icons. */
export function FormatRow({ formats }: { formats: { family: FileFamily; ext: string }[] }) {
  return (
    <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
      {formats.map((f) => (
        <li key={f.ext}>
          <FileTypeIcon ext={f.ext} family={f.family} size={48} title={f.ext} />
        </li>
      ))}
    </ul>
  );
}
