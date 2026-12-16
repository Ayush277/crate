import type { Metadata } from "next";
import { Feather, GraduationCap, Briefcase, Users, ShieldCheck, Layers } from "lucide-react";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { BeforeAfter } from "@/components/marketing/site/before-after";
import { Compare, FinalCta } from "@/components/marketing/site/sections";
import { Frame, Head, SitePageLight } from "@/components/marketing/site/ui";

export const metadata: Metadata = { title: "Why Crate", description: "Why Crate is better than juggling an app per file: one place, nothing uploaded, light on memory, free in beta.", alternates: { canonical: "/why/" } };

const REASONS = [
  { icon: Layers, title: "One place, every file", body: "A PDF reader, an office suite, a notes app, a whiteboard, a planner, a recorder and an AI chat, replaced by one workspace that knows how to open each file." },
  { icon: ShieldCheck, title: "Private by design", body: "Your files never leave your device. There's no Crate server that could see them, and AI stays off until you pick one, or forever." },
  { icon: Feather, title: "Light on your computer", body: "Crate runs in a browser tab you already have. The Mac app, coming soon, is 9 MB, and in testing it used about 0.2 GB of memory right after launch on a MacBook Air. Microsoft 365 lists 4 GB as its minimum." },
];

const WHO = [
  { icon: GraduationCap, title: "Students", body: "Notes, readings, PDFs to mark up and a planner for deadlines, in one place." },
  { icon: Briefcase, title: "Freelancers", body: "Contracts to sign, budgets to keep and client files that stay private." },
  { icon: Users, title: "Small teams", body: "Edit live together and share read-only links, without moving files to a cloud drive." },
];

export default function WhyPage() {
  return (
    <SitePageLight tag="Why Crate" title="Fewer apps." dim="More finished work." lead="Most tools handle one kind of file and keep it on their servers. Crate handles all of them, and keeps them on your device.">
      <RevealOnScroll />
      <Frame label="Reasons">
        <div className="grid border-t border-black/[0.06] md:grid-cols-3 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {REASONS.map(({ icon: Icon, title, body }, i) => (
            <div key={title} data-reveal data-reveal-delay={i * 80} className="p-8 md:p-12">
              <Icon size={22} aria-hidden className="text-[#2747D9]" />
              <h2 className="mt-6 text-[21px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">{title}</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[#525252]">{body}</p>
            </div>
          ))}
        </div>
      </Frame>
      <Frame dark id="before-after" label="Before and after">
        <Head dark tag="Before vs after" title="Same files," dim="a very different afternoon." side="Drag the handle to compare." />
        <div className="border-t border-white/[0.07]">
          <BeforeAfter />
        </div>
      </Frame>
      <Compare />
      <Frame id="who" label="Who it's for">
        <Head tag="Who it's for" title="Made for people" dim="with a lot of files." />
        <div className="grid border-t border-black/[0.06] md:grid-cols-3 md:divide-x md:divide-black/[0.06] max-md:divide-y max-md:divide-black/[0.06]">
          {WHO.map(({ icon: Icon, title, body }, i) => (
            <div key={title} data-reveal data-reveal-delay={i * 80} className="p-8 md:p-12">
              <Icon size={22} aria-hidden className="text-[#2747D9]" />
              <h3 className="mt-6 text-[19px] font-semibold text-[#0A0A0A]">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#525252]">{body}</p>
            </div>
          ))}
        </div>
      </Frame>
      <FinalCta />
    </SitePageLight>
  );
}
