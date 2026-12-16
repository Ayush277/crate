import type { Metadata } from "next";
import Link from "next/link";
import { Frame, INK, INK2, SitePageLight } from "@/components/marketing/site/ui";
import { TOOLS } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Free online file tools",
  description: "Free tools to open and edit Excel, Word, PDF, PowerPoint, CSV, Markdown, JSON and text files in your browser, plus a daily planner. No install; files stay on your device.",
  alternates: { canonical: "/tools/" },
};

export default function ToolsPage() {
  return (
    <SitePageLight tag="Free tools" title="Open any file online," dim="free and private." lead="Each of these runs in your browser. Your files are opened on your device, not uploaded.">
      <Frame label="Tools">
        <ul className="grid gap-3 p-6 sm:grid-cols-2 md:p-10 lg:grid-cols-3">
          {TOOLS.map((t) => (
            <li key={t.slug}>
              <Link href={`/tools/${t.slug}/`} className="block h-full rounded-2xl border border-black/[0.08] bg-white p-5 transition-colors hover:border-black/20">
                <span className="text-xs font-medium uppercase tracking-wider text-[#737373]">{t.tag}</span>
                <h2 className={`mt-2 text-lg font-semibold tracking-[-0.02em] ${INK}`}>{t.title}</h2>
                <p className={`mt-1.5 text-[15px] ${INK2}`}>{t.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      </Frame>
    </SitePageLight>
  );
}
