import type { Metadata } from "next";
import { Feather, ShieldCheck, Layers } from "lucide-react";
import { People } from "@/components/marketing/people";
import { BeforeAfter } from "@/components/marketing/site/before-after";
import { Compare, FinalCta } from "@/components/marketing/site/sections";
import { Frame, Head, SitePageLight } from "@/components/marketing/site/ui";

export const metadata: Metadata = { title: "Why Crate", description: "Why Crate is better than juggling an app per file: one place, nothing uploaded, light on memory, free in beta.", alternates: { canonical: "/why/" } };

const REASONS = [
  { icon: Layers, title: "One place, every file", body: "A PDF reader, an office suite, a notes app, a whiteboard, a planner, a recorder and an AI chat, replaced by one workspace that knows how to open each file." },
  { icon: ShieldCheck, title: "Private by design", body: "Your files never leave your device. There's no Crate server that could see them, and AI stays off until you pick one, or forever." },
  { icon: Feather, title: "Light on your computer", body: "Crate runs in a browser tab you already have. The Mac app is a 19 MB download, and in testing it used about 0.2 GB of memory right after launch on a MacBook Air. Microsoft 365 lists 4 GB as its minimum." },
];

export default function WhyPage() {
  return (
    <SitePageLight tag="Why Crate" title="How many apps does one job need?" dim="With Crate, one." lead="Most tools handle one kind of file and keep it on their servers. Crate handles all of them, and keeps them on your device.">
      <Frame label="Reasons">
        <div className="grid border-t border-white/10 md:grid-cols-3 md:divide-x md:divide-white/10 max-md:divide-y max-md:divide-white/10">
          {REASONS.map(({ icon: Icon, title, body }) => (
            <div key={title} className="p-8 md:p-12">
              <Icon size={22} aria-hidden className="text-white" />
              <h2 className="mt-6 text-[21px] font-semibold tracking-[-0.02em] text-white">{title}</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-white/70">{body}</p>
            </div>
          ))}
        </div>
      </Frame>
      <Frame dark id="before-after" label="Before and after">
        <Head dark tag="Before vs after" title="Does your afternoon look like this?" dim="Same files, one window." side="Drag the handle to compare." />
        <div className="border-t border-white/[0.07]">
          <BeforeAfter />
        </div>
      </Frame>
      <Compare />
      <Frame id="who" label="Who it's for">
        <Head tag="Who it's for" title="Which one is you?" dim="See what Crate does for you." />
        <div className="border-t border-white/10 p-4 md:p-8">
          <People />
        </div>
      </Frame>
      <FinalCta />
    </SitePageLight>
  );
}
