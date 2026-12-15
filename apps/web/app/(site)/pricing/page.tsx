import type { Metadata } from "next";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { Faq, FinalCta, Pricing } from "@/components/marketing/site/sections";
import { SitePageLight } from "@/components/marketing/site/ui";

export const metadata: Metadata = { title: "Pricing", description: "Crate is free while it's in beta. Paid plans for sync and teams are planned; prices haven't been set." };

export default function PricingPage() {
  return (
    <SitePageLight tag="Pricing" title="Free now." dim="Fair later." lead="Crate is free while it's in beta, with nothing to pay. Paid plans are planned for sync and teams; their prices haven't been set yet.">
      <RevealOnScroll />
      <Pricing head={false} />
      <Faq limit={3} more />
      <FinalCta />
    </SitePageLight>
  );
}
