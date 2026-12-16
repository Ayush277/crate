import type { Metadata } from "next";
import { SitePage } from "@/components/marketing/site-chrome";
import { FormatTable } from "@/components/settings/settings-view";
import { CURRENT_PHASE } from "@/lib/format-plan";

export const metadata: Metadata = { title: "Format plan", alternates: { canonical: "/formats/" } };

export default function FormatsPage() {
  return (
    <SitePage
      title="Format plan"
      lead={`What Crate does with each kind of file, and the phase that delivers it. This build is Phase ${CURRENT_PHASE}: any file can be imported (stored in your browser and identified by its contents). Nothing is marked available until it has been tested on real files.`}
    >
      <FormatTable />
    </SitePage>
  );
}
