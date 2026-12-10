import type { FileFamily } from "@crate/design-system";
import { cx } from "./cx.ts";

export interface FormatGlyphProps {
  family: FileFamily;
  /** Extension label, e.g. "xlsx". Shown as text so colour is never the only signal. */
  ext: string;
  className?: string;
  /** "lg" stacks a larger swatch above the label, for tiles and headers. */
  size?: "sm" | "lg";
}

const bg: Record<FileFamily, string> = {
  sheet: "bg-ff-sheet",
  doc: "bg-ff-doc",
  slide: "bg-ff-slide",
  pdf: "bg-ff-pdf",
  code: "bg-ff-code",
  media: "bg-ff-media",
  archive: "bg-ff-archive",
  other: "bg-ff-other",
};

/** 16px family swatch followed by the extension in mono. */
export function FormatGlyph({ family, ext, className, size = "sm" }: FormatGlyphProps) {
  if (size === "lg") {
    return (
      <span className={cx("inline-flex flex-col items-center gap-1", className)}>
        <span aria-hidden className={cx("inline-block size-6 rounded-sm", bg[family])} />
        <span className="font-mono text-2xs uppercase leading-none text-ink-2">{ext}</span>
      </span>
    );
  }
  return (
    <span className={cx("inline-flex items-center gap-1.5", className)}>
      <span aria-hidden className={cx("inline-block size-3.5 rounded-xs", bg[family])} />
      <span className="font-mono text-2xs uppercase text-ink-2">{ext}</span>
    </span>
  );
}
