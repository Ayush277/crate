import { cx } from "@crate/ui";
import Link from "next/link";
import type { ReactNode } from "react";

/** A light that runs round the button's edge. Styles: `.site-get` in globals.css. */
export function RunningLight() {
  return (
    <svg className="site-get-light" aria-hidden>
      <rect pathLength={100} className="site-get-glow" />
      <rect pathLength={100} />
    </svg>
  );
}

/** An arrow that drops into its tray. */
export function DropArrow({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="site-get-icon">
      <path className="site-get-arrow" d="M12 3v12M6.5 10.5 12 16l5.5-5.5" />
      <path d="M4 20.5h16" />
    </svg>
  );
}

const SIZES = { sm: "h-9 gap-1.5 px-3 text-[13px] [--r:10px]", md: "h-12 gap-2.5 px-5 text-[15px] [--r:14px]", lg: "h-[64px] gap-3.5 pl-3 pr-6 [--r:18px]" };

/** Crate's download button: clear glass, a light running round it, and an arrow that lands. */
export function DownloadButton({ href = "/download/", size = "md", children = "Download for Mac", note, className }: { href?: string; size?: keyof typeof SIZES; children?: ReactNode; note?: ReactNode; className?: string }) {
  const cls = cx("site-get inline-flex items-center whitespace-nowrap font-medium", SIZES[size], className);
  const body = (
    <>
      <RunningLight />
      <span aria-hidden className="site-get-sheen" />
      {size === "lg" ? (
        <span aria-hidden className="grid size-10 place-items-center rounded-[11px] bg-white text-[#0A0A0A]">
          <DropArrow size={20} />
        </span>
      ) : (
        <DropArrow size={size === "sm" ? 14 : 17} />
      )}
      {note ? (
        <span className="flex flex-col items-start leading-tight">
          <span className="text-[16px] font-semibold tracking-[-0.01em]">{children}</span>
          <span className="text-[12.5px] font-normal text-white/70">{note}</span>
        </span>
      ) : (
        <span>{children}</span>
      )}
    </>
  );
  // A file downloads from a plain link; a page of the website opens without reloading.
  return href.startsWith("http") || /\.\w+$/.test(href) ? (
    <a href={href} className={cls}>
      {body}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {body}
    </Link>
  );
}
