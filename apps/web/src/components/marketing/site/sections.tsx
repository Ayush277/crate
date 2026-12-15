import { Check, Clock3, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { accountsEnabled } from "@/lib/account/config";
import { REPO_URL } from "@/lib/creator";
import { defaultRelay } from "@/lib/live/default-relay";
import { faq } from "./faq";
import { Btn, Frame, Head, OPEN_HREF, Scenery } from "./ui";

/** Questions as an accordion that works without JavaScript. */
export function Faq({ limit, more = false }: { limit?: number; more?: boolean }) {
  const items = limit ? faq.slice(0, limit) : faq;
  return (
    <Frame id="faq" label="Questions">
      <div className="grid md:grid-cols-[1fr_1.4fr]">
        <Head tag="FAQ" title="Your questions," dim="answered plainly." side={null} className="md:pb-20" />
        <div className="border-white/[0.07] px-6 pb-16 md:border-l md:px-0 md:pb-0 md:pt-24">
          {items.map((f) => (
            <details key={f.q} className="cs-faq group border-b border-white/[0.07] md:px-10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[16px] text-white outline-none focus-visible:text-[#9DB0FF]">
                {f.q}
                <Plus size={16} aria-hidden className="cs-faq-plus shrink-0 text-white/50 transition-transform duration-300" />
              </summary>
              <p className="-mt-1 pb-6 pr-8 text-[15px] leading-relaxed text-white/55">{f.a}</p>
            </details>
          ))}
          {more ? (
            <p className="px-0 py-6 md:px-10">
              <Link href="/guide/#faq" className="text-[14px] text-[#9DB0FF] hover:text-white">
                Every question, in the guide →
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </Frame>
  );
}

const COMPARE: { topic: string; usual: string; crate: string }[] = [
  { topic: "Opening files", usual: "A different app for PDFs, Office files, data and media, each with its own window", crate: "One library opens 30+ formats, side by side in tabs" },
  { topic: "Office files", usual: "A paid suite or an upload to someone's cloud", crate: "Edit .xlsx, .docx and slide text in place, on your device" },
  { topic: "Linking ideas", usual: "Files sit in separate folders and apps that don't know about each other", crate: "A canvas and pins connect files, notes and plans" },
  { topic: "Planning", usual: "A calendar app, a to-do app and sticky notes", crate: "A planner you type into in plain words, with repeats and reminders" },
  { topic: "Meetings", usual: "A recorder, then notes typed up by hand", crate: "Speak, transcribe with consent, get a summary by the AI you choose" },
  { topic: "Privacy", usual: "Files stored on someone else's servers by default", crate: "Nothing uploaded. Works offline. You choose any AI, or none" },
  { topic: "Cost", usual: "A subscription per app", crate: "₹0 while in beta" },
];

/** The usual way against Crate, row by row. By category, not by product. */
export function Compare() {
  return (
    <Frame id="why" label="Why Crate">
      <Head tag="Problem vs solution" title="From seven apps" dim="to one calm place." side="See what changes when every file you own lives in one place that knows how to open it." />
      <div className="overflow-x-auto border-t border-white/[0.07]">
        <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">
          <thead>
            <tr className="text-[13px]">
              <th scope="col" className="w-[22%] px-6 py-4 font-normal text-white/40 md:px-12">
                <span className="sr-only">Topic</span>
              </th>
              <th scope="col" className="border-x border-white/[0.07] px-6 py-4 font-normal text-white/50">The usual way</th>
              <th scope="col" className="bg-[#2747D9]/[0.12] px-6 py-4 font-medium text-white">With Crate</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((r) => (
              <tr key={r.topic} data-reveal className="border-t border-white/[0.07]">
                <th scope="row" className="px-6 py-5 font-normal text-white/80 md:px-12">
                  {r.topic}
                </th>
                <td className="border-x border-white/[0.07] px-6 py-5 text-white/45">
                  <span className="flex gap-3">
                    <X size={15} aria-hidden className="mt-0.5 shrink-0 text-white/30" />
                    {r.usual}
                  </span>
                </td>
                <td className="bg-[#2747D9]/[0.12] px-6 py-5 text-white/90">
                  <span className="flex gap-3">
                    <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-[#9DB0FF]" />
                    {r.crate}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-white/[0.07] px-6 py-4 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/30 md:px-12">Compared by kind of tool, not by product. Details vary by product and plan.</p>
    </Frame>
  );
}

export const TODAY = [
  ...(accountsEnabled ? ["Try two files without an account; sign up free with Google for the rest"] : ["No account needed"]),
  "Open PDFs, Word, Excel, PowerPoint, data, images, audio and video",
  "Edit spreadsheets, documents, slide text and plain files",
  "Mark up and sign PDFs, then save the marks into the file",
  "Canvas, planner, templates, voice and meeting notes",
  "Convert between formats on your device, PDF to Word included",
  "Search inside files, scanned pages included",
  `Edit together live, encrypted${defaultRelay ? "" : ", through a relay you run"}`,
  "Share read-only links with nothing uploaded",
];

const PRO = ["Everything in Free", "Sync your library between devices", "Optional cloud backup of chosen files"];
const TEAM = ["Everything in Pro", "Team spaces with named members", ...(defaultRelay ? ["Hosted live editing"] : ["Live editing without running your own relay"])];

function Plan({ name, badge, price, note, items, cta, main = false }: { name: string; badge: ReactNode; price: ReactNode; note: string; items: string[]; cta: ReactNode; main?: boolean }) {
  return (
    <section data-reveal aria-label={name} className={`relative flex flex-col p-8 md:p-10 ${main ? "bg-[radial-gradient(120%_70%_at_50%_120%,rgb(39_71_217/0.45),transparent_70%)]" : ""}`}>
      <p className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em] text-white/50">
        {name}
        {badge}
      </p>
      <p className="mt-6 text-[44px] font-medium leading-none tracking-[-0.04em] text-white">{price}</p>
      <p className="mt-3 text-[14px] text-white/50">{note}</p>
      <div className="mt-7">{cta}</div>
      <ul className="mt-8 space-y-3 border-t border-dashed border-white/[0.1] pt-6 text-[14px] text-white/70">
        {items.map((t) => (
          <li key={t} className="flex gap-3">
            {main ? <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-[#9DB0FF]" /> : <Minus size={15} aria-hidden className="mt-0.5 shrink-0 text-white/30" />}
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

const soon = (
  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2 py-0.5 normal-case tracking-normal text-white/50">
    <Clock3 size={11} aria-hidden /> Coming soon
  </span>
);

/** Free today; paid plans planned, honestly marked with no price yet. */
export function Pricing({ head = true }: { head?: boolean }) {
  return (
    <Frame id="pricing" label="Pricing">
      {head ? <Head tag="Pricing" title="Free now." dim="Fair later." side="Everything is free while Crate is in beta. Paid plans will add sync and teams; their prices haven't been set." /> : null}
      <div className="grid border-t border-white/[0.07] md:grid-cols-3 md:divide-x md:divide-white/[0.07] max-md:divide-y max-md:divide-white/[0.07]">
        <Plan
          main
          name="Free beta"
          badge={<span className="rounded-full border border-[#4A66F0]/50 bg-[#2747D9]/20 px-2 py-0.5 normal-case tracking-normal text-[#C9D2FF]">Available</span>}
          price={
            <>
              ₹0 <span className="text-[15px] tracking-normal text-white/45">during the beta</span>
            </>
          }
          note="Every studio, every format, on your device."
          items={TODAY}
          cta={
            <Btn href={OPEN_HREF} className="w-full justify-center">
              Open Crate
            </Btn>
          }
        />
        <Plan name="Pro" badge={soon} price="Price TBA" note="For people who use more than one device." items={PRO} cta={<Btn href="/pricing/" tone="ghost" className="w-full justify-center">See what's planned</Btn>} />
        <Plan name="Team" badge={soon} price="Price TBA" note="Shared spaces for small teams." items={TEAM} cta={<Btn href="/pricing/" tone="ghost" className="w-full justify-center">See what's planned</Btn>} />
      </div>
    </Frame>
  );
}

/** The last word on every page: a scenic band with one button. */
export function FinalCta() {
  return (
    <Frame label="Start">
      <div className="relative overflow-hidden px-6 py-28 text-center md:py-36">
        <Scenery />
        <div className="relative">
          <Wordmark animate compact size={54} className="cs-logo-hero !text-white" />
          <h2 data-reveal className="mx-auto mt-8 max-w-[18ch] text-balance text-[clamp(36px,5vw,64px)] font-medium leading-[1.02] tracking-[-0.04em] text-white">
            Open your crate. <span className="text-white/45">It takes a second.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-[46ch] text-[17px] text-white/60">Free while in beta. Nothing uploaded. Works in your browser today.</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Btn href={OPEN_HREF}>Open Crate</Btn>
            <Btn href={REPO_URL} tone="ghost">
              Star on GitHub
            </Btn>
          </div>
        </div>
      </div>
    </Frame>
  );
}
