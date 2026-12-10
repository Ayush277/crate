import type { Metadata } from "next";
import { SitePage } from "@/components/marketing/site-chrome";
import { FormatTable } from "@/components/settings/settings-view";
import { CURRENT_PHASE } from "@/lib/format-plan";

export const metadata: Metadata = { title: "Format plan" };

export default function FormatsPage() {
  return (
    <SitePage
      title="Format plan"
      lead={`What Crate will do with each kind of file, and the phase that delivers it. This build is Phase ${CURRENT_PHASE}; nothing is marked available until it has been tested on real files.`}
    >
      <FormatTable />
    </SitePage>
  );
}
