import { defaultRelay } from "@/lib/live/default-relay";
import { Check, Clock3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SitePage } from "@/components/marketing/site-chrome";
import { RevealOnScroll } from "@/components/marketing/reveal";
import { accountsEnabled } from "@/lib/account/config";

export const metadata: Metadata = { title: "Pricing" };

const today = [
  ...(accountsEnabled ? ["Try 2 files without an account; sign up free with Google for everything below", "A profile with your picture (GIFs too), and public feedback"] : []),
  "Open PDFs, Word, Excel, PowerPoint, data, images, audio and video",
  "Edit spreadsheets, documents, slide text and plain files",
  "Mark up PDFs, then save the marks into the file",
  "Convert between formats on your device, PDF to Word included",
  "Print or save documents, notes and sheets as PDF",
  "Search inside files, scanned pages included",
  "Edit together live on documents, Word, sheets, PDFs and code, encrypted, through a relay you run",
  "Share read-only links with nothing uploaded",
  ...(accountsEnabled ? ["Short share links of about 60 characters, encrypted before they're stored"] : []),
  "Menus in English, Hindi, Spanish and French",
  "Tabs, split view, pins, folders and colours",
  "ChatGPT, Gemini and others docked beside your files",
];

const planned = [...(accountsEnabled ? [] : ["Sign in to Crate"]), "Sync your library between devices", "Optional cloud backup of chosen files", "Team spaces with named members", ...(defaultRelay ? [] : ["Live editing without running your own relay"])];

export default function PricingPage() {
  return (
    <SitePage
      title="Pricing"
      lead="Crate is free while it's in beta, with no account needed and nothing to pay. Paid plans are coming soon, once Crate is fully deployed. Prices haven't been set yet."
    >
      <RevealOnScroll />
      <div className="grid max-w-[920px] gap-5 md:grid-cols-2">
        <section data-reveal data-spot data-tilt="4" aria-labelledby="free" className="relative overflow-hidden rounded-[18px] border border-black/[0.08] bg-white p-7 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
          <p className="text-[13px] font-medium text-[#2747D9]">Available today</p>
          <h2 id="free" className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">Free</h2>
          <p className="mt-2 text-[40px] font-semibold leading-none tracking-[-0.04em] text-[#0A0A0A]">
            ₹0 <span className="text-[15px] font-normal tracking-normal text-[#737373]">during the beta</span>
          </p>
          <ul className="mt-6 space-y-2.5 text-[14px] text-[#404040]">
            {today.map((t) => (
              <li key={t} className="flex gap-2.5">
                <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-[#2747D9]" />
                {t}
              </li>
            ))}
          </ul>
          <Link href="/app/" data-magnet="0.2" className="mt-7 inline-flex h-11 items-center rounded-[12px] bg-[#0A0A0A] px-5 text-[15px] font-medium text-white hover:bg-[#262626]">
            Open Crate
          </Link>
        </section>
        <section data-reveal data-reveal-delay={100} data-spot data-tilt="4" aria-labelledby="plans" className="relative overflow-hidden rounded-[18px] border border-dashed border-black/15 bg-[#F7F6F2] p-7">
          <p className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#737373]">
            <Clock3 size={14} aria-hidden /> Coming soon
          </p>
          <h2 id="plans" className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">Plans with an account</h2>
          <p className="mt-2 text-[15px] text-[#525252]">Price to be announced. These are planned and not available yet:</p>
          <ul className="mt-5 space-y-2.5 text-[14px] text-[#525252]">
            {planned.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-[#A3A3A3]" />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[13px] text-[#737373]">Accounts will be optional.</p>
          {accountsEnabled ? (
            <Link href="/app/account/" className="mt-7 inline-flex h-11 items-center rounded-[12px] border border-black/10 bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-[#FAFAFA]">
              Sign in free with Google
            </Link>
          ) : (
            <span aria-disabled="true" className="mt-7 inline-flex h-11 cursor-not-allowed items-center rounded-[12px] border border-black/10 px-5 text-[15px] font-medium text-[#A3A3A3]">
              Sign in · Coming soon
            </span>
          )}
        </section>
      </div>
    </SitePage>
  );
}
