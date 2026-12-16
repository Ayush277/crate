import type { Metadata } from "next";
import { SitePage } from "@/components/marketing/site-chrome";
import { ShortcutTable } from "@/components/shell/app-shell";
import { shortcuts } from "@/lib/shortcuts";

export const metadata: Metadata = { title: "Keyboard shortcuts", alternates: { canonical: "/shortcuts/" } };

export default function ShortcutsPage() {
  return (
    <SitePage
      title="Keyboard shortcuts"
      lead="Generated from the same list the app uses. Shown for macOS; use Ctrl and Alt on Windows and Linux. Two-key shortcuts: press G, then the letter."
    >
      <div className="max-w-[560px]">
        <ShortcutTable groups={[...new Set(shortcuts.map((s) => s.group))]} mac />
      </div>
    </SitePage>
  );
}
