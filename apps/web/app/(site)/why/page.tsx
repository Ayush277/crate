import type { Metadata } from "next";
import { Feather, GraduationCap, Briefcase, Users, ShieldCheck, Layers } from "lucide-react";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { BeforeAfter } from "@/components/marketing/site/before-after";
import { Compare, FinalCta } from "@/components/marketing/site/sections";
import { Frame, Head, SitePageDark } from "@/components/marketing/site/ui";

export const metadata: Metadata = { title: "Why Crate", description: "Why Crate is better than juggling an app per file: one place, nothing uploaded, light on memory, free in beta." };

const REASONS = [
  { icon: Layers, title: "One place, every file", body: "A PDF reader, an office suite, a notes app, a whiteboard, a planner, a recorder and an AI chat, replaced by one workspace that knows how to open each file." },
  { icon: ShieldCheck, title: "Private by design", body: "Your files never leave your device. There's no Crate server that could see them, and AI stays off until you pick one, or forever." },
  { icon: Feather, title: "Light on your computer", body: "Crate runs in a browser tab or as a 9 MB Mac app. Right after launch the Mac app used about 0.2 GB of memory on a MacBook Air. Microsoft 365 lists 4 GB as its minimum." },
];

const WHO = [
  { icon: GraduationCap, title: "Students", body: "Notes, readings, PDFs to mark up and a planner for deadlines, in one place." },
  { icon: Briefcase, title: "Freelancers", body: "Contracts to sign, budgets to keep and client files that stay private." },
  { icon: Users, title: "Small teams", body: "Edit live together and share read-only links, without moving files to a cloud drive." },
];

export default function WhyPage() {
  return (
    <SitePageDark tag="Why Crate" title="Fewer apps." dim="More finished work." lead="Most tools handle one kind of file and keep it on their servers. Crate handles all of them, and keeps them on your device.">
      <RevealOnScroll />
      <Frame label="Reasons">
        <div className="grid border-t border-white/[0.07] md:grid-cols-3 md:divide-x md:divide-white/[0.07] max-md:divide-y max-md:divide-white/[0.07]">
          {REASONS.map(({ icon: Icon, title, body }, i) => (
            <div key={title} data-reveal data-reveal-delay={i * 80} className="p-8 md:p-12">
              <Icon size={22} aria-hidden className="text-[#9DB0FF]" />
              <h2 className="mt-6 text-[21px] font-medium tracking-[-0.02em] text-white">{title}</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-white/55">{body}</p>
            </div>
          ))}
        </div>
      </Frame>
      <Frame id="before-after" label="Before and after">
        <Head tag="Before vs after" title="Same files," dim="a very different afternoon." side="Drag the handle to compare." />
        <div className="border-t border-white/[0.07]">
          <BeforeAfter />
        </div>
      </Frame>
      <Compare />
      <Frame id="who" label="Who it's for">
        <Head tag="Who it's for" title="Made for people" dim="with a lot of files." />
        <div className="grid border-t border-white/[0.07] md:grid-cols-3 md:divide-x md:divide-white/[0.07] max-md:divide-y max-md:divide-white/[0.07]">
          {WHO.map(({ icon: Icon, title, body }, i) => (
            <div key={title} data-reveal data-reveal-delay={i * 80} className="p-8 md:p-12">
              <Icon size={22} aria-hidden className="text-[#9DB0FF]" />
              <h3 className="mt-6 text-[19px] font-medium text-white">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-white/55">{body}</p>
            </div>
          ))}
        </div>
      </Frame>
      <FinalCta />
    </SitePageDark>
  );
}
