import type { Metadata } from "next";
import { AccountSection } from "@/components/marketing/account-section";
import { PricingPlans } from "@/components/marketing/pricing-plans";
import { SitePageLight } from "@/components/marketing/site/ui";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Crate is free, with free sync through your own Google Drive. Crate Server sync, encrypted with version history, is coming from ₹149 a month.",
  alternates: { canonical: "/pricing/" },
};

const FAQ = [
  { q: "Is Crate free?", a: "Yes. Opening, editing and organising files is free, and so is sync through your own Google Drive. Without an account you can read three files, in up to three tabs; a free Google account unlocks editing and the rest." },
  { q: "What's the difference between the two kinds of sync?", a: "Google Drive sync saves your library in a “Crate” folder in your own Drive, using Google's free 15 GB. Crate Server sync keeps it on Crate's storage instead, encrypted on your computer first so only you can read it, with 30 days of version history and no Google account needed." },
  { q: "Can I use both?", a: "Yes. Turn on either or both in Profile → Sync." },
  { q: "When can I buy a Crate Server plan?", a: "Not yet: payments aren't open, and nothing is charged. Watch the GitHub repository's releases to hear when it opens." },
  { q: "Are prices with GST?", a: "Prices are in Indian rupees and don't include GST, which is added at checkout where it applies." },
];

export default function PricingPage() {
  return (
    <SitePageLight tag="Pricing" title="What does it cost?" dim="Nothing. Crate is free." lead="Every file type, every editor and Google Drive sync cost nothing. Pay only if you want Crate to keep your library on its own encrypted storage.">
      <PricingPlans />
      <section aria-labelledby="pricing-faq" className="mx-auto max-w-[860px] px-5 pb-20 pt-6 md:px-8">
        <h2 id="pricing-faq" className="text-[26px] font-semibold tracking-[-0.03em] text-white">Questions</h2>
        <dl className="mt-6 divide-y divide-white/10 border-y border-white/10">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="py-5">
              <dt className="text-[16px] font-semibold text-white">{q}</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-white/70">{a}</dd>
            </div>
          ))}
        </dl>
      </section>
      <AccountSection />
    </SitePageLight>
  );
}
