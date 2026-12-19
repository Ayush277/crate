import { ArrowDownToLine } from "lucide-react";
import { MAC_DOWNLOAD, MAC_SIZE } from "@/lib/mac-app";

/** The Mac app's download button: a plain link to the file, in the glowing install-button look. */
export function MacDownload() {
  return (
    <a href={MAC_DOWNLOAD} className="crate-install group">
      <span className="crate-install-glow" aria-hidden />
      <span className="crate-install-shine" aria-hidden />
      <span className="crate-install-tile" aria-hidden>
        <ArrowDownToLine size={18} strokeWidth={2.4} className="crate-install-arrow" />
      </span>
      <span className="flex flex-col items-start leading-tight">
        <span className="text-[16px] font-semibold tracking-[-0.01em]">Download for Mac</span>
        <span className="text-[12.5px] font-normal text-white/65">Free · {MAC_SIZE} · Apple silicon</span>
      </span>
    </a>
  );
}
