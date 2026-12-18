import type { Metadata } from "next";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { PricingPlans } from "@/components/marketing/pricing-plans";
import { SitePageLight } from "@/components/marketing/site/ui";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Crate is free, with free sync through your own Google Drive. Crate Server sync, encrypted with version history, is coming from ₹79 a month.",
  alternates: { canonical: "/pricing/" },
};

const FAQ = [
  { q: "Is Crate free?", a: "Yes. Opening, editing and organising files is free, and so is sync through your own Google Drive. Guests can open two files; a free Google account unlocks the rest." },
  { q: "What's the difference between the two kinds of sync?", a: "Google Drive sync saves your library in a “Crate” folder in your own Drive, using Google's free 15 GB. Crate Server sync keeps it on Crate's storage instead, encrypted on your computer first so only you can read it, with 30 days of version history and no Google account needed." },
  { q: "Can I use both?", a: "Yes. Turn on either or both in Profile → Sync." },
  { q: "When can I buy a Crate Server plan?", a: "Not yet: payments aren't open, and nothing is charged. Watch the GitHub repository's releases to hear when it opens." },
  { q: "Are prices with GST?", a: "Prices are in Indian rupees and don't include GST, which is added at checkout where it applies." },
];

export default function PricingPage() {
  return (
    <SitePageLight tag="Pricing" title="Crate is free." dim="Sync is up to you." lead="Every file type, every editor and Google Drive sync cost nothing. Pay only if you want Crate to keep your library on its own encrypted storage.">
      <RevealOnScroll />
      <PricingPlans />
      <section aria-labelledby="pricing-faq" className="mx-auto max-w-[860px] px-5 pb-20 pt-6 md:px-8">
        <h2 id="pricing-faq" className="text-[26px] font-semibold tracking-[-0.03em] text-[#0A0A0A]">Questions</h2>
        <dl className="mt-6 divide-y divide-black/[0.06] border-y border-black/[0.06]">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="py-5">
              <dt className="text-[16px] font-semibold text-[#0A0A0A]">{q}</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-[#525252]">{a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </SitePageLight>
  );
}
