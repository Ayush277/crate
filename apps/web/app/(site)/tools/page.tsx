import type { Metadata } from "next";
import Link from "next/link";
import { Frame, INK, INK2, SitePageLight } from "@/components/marketing/site/ui";
import { everydayTools, fileTools, type Tool } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Free online file tools",
  description: "Free tools in your browser: reduce a photo to 50 KB, make passport photos, GST invoices and QR codes, scan to PDF, and open Excel, Word, PDF and PowerPoint files. Nothing is uploaded.",
  alternates: { canonical: "/tools/" },
};

export default function ToolsPage() {
  return (
    <SitePageLight tag="Free tools" title="Another website asking for your file?" dim="Do it on your device." lead="Each of these runs in your browser. Your files are handled on your device, not uploaded.">
      <Group label="Everyday jobs" tools={everydayTools} />
      <Group id="files" label="Open and edit files" tools={fileTools} />
    </SitePageLight>
  );
}

function Group({ id, label, tools }: { id?: string; label: string; tools: Tool[] }) {
  return (
    <Frame id={id} label={label}>
      <h2 className={`px-6 pt-8 text-2xl font-semibold tracking-[-0.03em] md:px-10 md:pt-10 ${INK}`}>{label}</h2>
      <ul className="grid gap-3 p-6 sm:grid-cols-2 md:p-10 md:pt-6 lg:grid-cols-3">
        {tools.map((t) => (
          <li key={t.slug}>
            <Link href={`/tools/${t.slug}/`} className="block h-full rounded-2xl border crate-pane p-5 transition-colors hover:border-white/30">
              <span className="text-xs font-medium uppercase tracking-wider text-white/60">{t.tag}</span>
              <h3 className={`mt-2 text-lg font-semibold tracking-[-0.02em] ${INK}`}>{t.title}</h3>
              <p className={`mt-1.5 text-[15px] ${INK2}`}>{t.lead}</p>
            </Link>
          </li>
        ))}
      </ul>
    </Frame>
  );
}
