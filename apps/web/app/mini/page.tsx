import type { Metadata } from "next";
import { MiniWindow } from "@/components/mini/mini-window";

export const metadata: Metadata = { title: "Crate", robots: { index: false, follow: false } };

/** What the Mac app's small window shows: the menu bar panel, search from anywhere and the drop shelf. */
export default function MiniPage() {
  return <MiniWindow />;
}
