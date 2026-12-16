import type { Metadata } from "next";
import { StarRepo } from "@/components/account/star-repo";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { FinalCta } from "@/components/marketing/site/sections";
import { Btn, Frame, Head, SitePageLight } from "@/components/marketing/site/ui";
import { LicenceTable } from "@/components/settings/settings-view";
import { REPO_URL } from "@/lib/creator";

export const metadata: Metadata = { title: "Open source", description: "Crate's code is public on GitHub, and it's built on open-source software, listed here with each licence.", alternates: { canonical: "/open-source/" } };

export default function OpenSourcePage() {
  return (
    <SitePageLight tag="Open source" title="Read every line." dim="Crate is built in the open." lead="Crate's code is public on GitHub, so anyone can check what it does with files: nothing leaves your device.">
      <RevealOnScroll />
      <Frame label="Code">
        <div className="flex flex-wrap items-center gap-3 border-t border-black/[0.06] px-6 py-8 md:px-12">
          <StarRepo className="h-11 rounded-[8px]" />
          <Btn href={REPO_URL} tone="ghost">
            View the code
          </Btn>
          <Btn href={`${REPO_URL}/issues`} tone="ghost">
            Report a problem
          </Btn>
        </div>
      </Frame>
      <Frame id="licences" label="Open-source licences">
        <Head tag="Licences" title="Standing on open source." dim="Every package inside Crate, with its licence." />
        <div className="max-w-[860px] border-t border-black/[0.06] px-6 py-10 md:px-12">
          <LicenceTable />
        </div>
      </Frame>
      <FinalCta />
    </SitePageLight>
  );
}
