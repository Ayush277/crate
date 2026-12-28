import type { Metadata } from "next";
import { StarRepo } from "@/components/account/star-repo";
import { FinalCta } from "@/components/marketing/site/sections";
import { Btn, Frame, Head, SitePageLight } from "@/components/marketing/site/ui";
import { LicenceTable } from "@/components/settings/settings-view";
import { COPYRIGHT, REPO_URL } from "@/lib/creator";

export const metadata: Metadata = { title: "Code and licences", description: "Crate's code is public to read on GitHub, and all rights are reserved. See the open-source software it is built with, and each licence.", alternates: { canonical: "/open-source/" } };

export default function OpenSourcePage() {
  return (
    <SitePageLight tag="Code and licences" title="How do you know it's private?" dim="Read every line." lead="Crate's code is public on GitHub, so anyone can check what it does with files: nothing leaves your device unless you send it.">
      <Frame label="Code">
        <div className="flex flex-wrap items-center gap-3 border-t border-white/10 px-6 py-8 md:px-12">
          <StarRepo className="h-11 rounded-[8px]" />
          <Btn href={REPO_URL} tone="ghost">
            View the code
          </Btn>
          <Btn href={`${REPO_URL}/issues`} tone="ghost">
            Report a problem
          </Btn>
        </div>
      </Frame>
      <Frame id="copyright" label="Copyright">
        <Head tag="Copyright" title="Can you use the code?" dim="Read it, yes. Copy it, no." />
        <div className="max-w-[860px] space-y-4 border-t border-white/10 px-6 py-10 text-[16px] leading-[1.6] text-white/70 md:px-12">
          <p>{COPYRIGHT}</p>
          <p>You can read the code and use Crate for free. Copying the code, the design or the artwork, changing it, or publishing another app made from it needs written permission.</p>
          <p>
            <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer" className="font-medium text-white underline underline-offset-4">
              Read the full licence
            </a>
          </p>
        </div>
      </Frame>
      <Frame id="licences" label="Open-source licences">
        <Head tag="Licences" title="What is Crate built on?" dim="These packages, each under its own licence." />
        <div className="max-w-[860px] border-t border-white/10 px-6 py-10 md:px-12">
          <LicenceTable />
        </div>
      </Frame>
      <FinalCta />
    </SitePageLight>
  );
}
