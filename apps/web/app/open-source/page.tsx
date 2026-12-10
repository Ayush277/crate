import type { Metadata } from "next";
import { SitePage } from "@/components/marketing/site-chrome";
import { LicenceTable } from "@/components/settings/settings-view";

export const metadata: Metadata = { title: "Open-source licences" };

export default function OpenSourcePage() {
  return (
    <SitePage title="Open-source licences" lead="Crate is built on open-source software. Every package shipped in the app is listed here with its licence.">
      <div className="max-w-[760px]">
        <LicenceTable />
      </div>
    </SitePage>
  );
}
