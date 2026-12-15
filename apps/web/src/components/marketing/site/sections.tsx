import { ArrowRight, Check, Clock3, Minus, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { accountsEnabled } from "@/lib/account/config";
import { REPO_URL } from "@/lib/creator";
import { defaultRelay } from "@/lib/live/default-relay";
import { faq } from "./faq";
import { Btn, Frame, Head, INK, INK2, OPEN_HREF } from "./ui";

/** Questions as an accordion that works without JavaScript. */
export function Faq({ limit, more = false }: { limit?: number; more?: boolean }) {
  const items = limit ? faq.slice(0, limit) : faq;
  return (
    <section data-reveal id="faq" className="scroll-mt-24">
      <div className="mx-auto grid max-w-[1180px] gap-10 px-5 py-20 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:px-8">
        <div>
          <h2 className={`text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance ${INK}`}>Questions</h2>
          <p className={`mt-4 max-w-[36ch] text-[16px] ${INK2}`}>Straight answers, including the limits.</p>
          {more ? (
            <Link href="/guide/#faq" className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-medium text-[#2747D9] hover:underline">
              Every question, in the guide <ArrowRight size={14} aria-hidden />
            </Link>
          ) : null}
        </div>
        <div className="space-y-2">
          {items.map((f) => (
            <details key={f.q} className="group rounded-[14px] border border-black/[0.07] bg-white px-5 py-4 open:shadow-[0_2px_8px_rgb(0_0_0/0.04)]">
              <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-xs text-[16px] font-medium outline-none focus-visible:shadow-focus [&::-webkit-details-marker]:hidden ${INK}`}>
                {f.q}
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-[#F1F0EC] text-[#525252] transition-transform duration-200 group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className={`mt-2 max-w-[62ch] text-[15px] leading-[1.55] ${INK2}`}>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const COMPARE: { topic: string; usual: string; crate: string }[] = [
  { topic: "Opening files", usual: "A different app for PDFs, Office files, data and media, each in its own window", crate: "One library opens 30+ formats, side by side in tabs" },
  { topic: "Office files", usual: "A paid suite, or an upload to someone's cloud", crate: "Edit .xlsx, .docx and slide text in place, on your device" },
  { topic: "Linking ideas", usual: "Files sit in separate folders and apps that don't know about each other", crate: "A canvas and pins connect files, notes and plans" },
  { topic: "Planning", usual: "A calendar app, a to-do app and sticky notes", crate: "A planner you type into in plain words, with repeats and reminders" },
  { topic: "Meetings", usual: "A recorder, then notes typed up by hand", crate: "Transcribe with everyone's consent; a summary from the AI you choose" },
  { topic: "Privacy", usual: "Files stored on someone else's servers by default", crate: "Nothing uploaded. You choose any AI, or none" },
  { topic: "Cost", usual: "A subscription per app", crate: "₹0 while in beta" },
];

/** The usual way against Crate, row by row. By kind of tool, not by product. */
export function Compare() {
  return (
    <Frame id="why" label="Why Crate">
      <Head tag="Why Crate" title="From seven apps" dim="to one calm place." side="What changes when every file you own lives in one place that knows how to open it." />
      <div className="overflow-x-auto border-t border-black/[0.06]">
        <table className="w-full min-w-[720px] border-collapse text-left text-[14.5px]">
          <thead>
            <tr className="text-[13px]">
              <th scope="col" className="w-[22%] px-6 py-4 font-medium text-[#737373] md:px-12">
                <span className="sr-only">Topic</span>
              </th>
              <th scope="col" className="px-6 py-4 font-medium text-[#737373]">The usual way</th>
              <th scope="col" className="bg-[#2747D9]/[0.06] px-6 py-4 font-semibold text-[#2747D9]">With Crate</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((r) => (
              <tr key={r.topic} className="border-t border-black/[0.06]">
                <th scope="row" className={`px-6 py-4 font-medium md:px-12 ${INK}`}>
                  {r.topic}
                </th>
                <td className="px-6 py-4 text-[#737373]">
                  <span className="flex gap-3">
                    <X size={15} aria-hidden className="mt-0.5 shrink-0 text-[#B0B0B0]" />
                    {r.usual}
                  </span>
                </td>
                <td className="bg-[#2747D9]/[0.06] px-6 py-4 text-[#262626]">
                  <span className="flex gap-3">
                    <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-[#2747D9]" />
                    {r.crate}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-black/[0.06] px-6 py-4 text-[12px] text-[#A3A3A3] md:px-12">Compared by kind of tool, not by product. Details vary by product and plan.</p>
    </Frame>
  );
}

export const TODAY = [
  ...(accountsEnabled ? ["Try two files without an account; sign up free with Google for the rest"] : ["No account needed"]),
  "Open PDFs, Word, Excel, PowerPoint, data, images, audio and video",
  "Edit spreadsheets, documents, slide text and plain files",
  "Mark up and sign PDFs, then save the marks into the file",
  "Canvas, planner, templates, voice input and meeting notes",
  "Convert between formats on your device, PDF to Word included",
  "Search inside files, scanned pages included",
  `Edit together live, encrypted${defaultRelay ? "" : ", through a relay you run"}`,
  "Share read-only links with nothing uploaded",
];

const PRO = ["Everything in Free", "Sync your library between devices", "Optional cloud backup of chosen files"];
const TEAM = ["Everything in Pro", "Team spaces with named members", ...(defaultRelay ? ["Hosted live editing"] : ["Live editing without running your own relay"])];

function Plan({ name, badge, price, note, items, cta, main = false }: { name: string; badge: ReactNode; price: ReactNode; note: string; items: string[]; cta: ReactNode; main?: boolean }) {
  return (
    <section data-reveal data-spot aria-label={name} className={`relative flex flex-col overflow-hidden rounded-[18px] p-7 ${main ? "border border-black/[0.08] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04)]" : "border border-dashed border-black/15 bg-[#F7F6F2]"}`}>
      <p className="flex items-center justify-between text-[13px] font-medium text-[#525252]">
        {name}
        {badge}
      </p>
      <p className={`mt-4 text-[40px] font-semibold leading-none tracking-[-0.04em] ${INK}`}>{price}</p>
      <p className={`mt-3 text-[14px] ${INK2}`}>{note}</p>
      <div className="mt-6">{cta}</div>
      <ul className="mt-7 space-y-2.5 border-t border-black/[0.07] pt-6 text-[14px] text-[#404040]">
        {items.map((t) => (
          <li key={t} className="flex gap-2.5">
            {main ? <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-[#2747D9]" /> : <Minus size={16} aria-hidden className="mt-0.5 shrink-0 text-[#A3A3A3]" />}
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

const soon = (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] px-2 py-0.5 text-[12px] text-[#737373]">
    <Clock3 size={11} aria-hidden /> Coming soon
  </span>
);

/** Free today; paid plans planned, honestly marked with no price yet. */
export function Pricing({ head = true }: { head?: boolean }) {
  return (
    <section id="pricing" aria-label="Pricing" className="scroll-mt-24">
      <div className="mx-auto max-w-[1180px] px-5 py-16 md:px-8">
        {head ? (
          <div data-reveal className="mb-10 max-w-[640px]">
            <h2 className={`text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance ${INK}`}>
              Free now. <span className="text-[#A3A3A3]">Fair later.</span>
            </h2>
            <p className={`mt-4 text-[17px] leading-[1.5] ${INK2}`}>Everything is free while Crate is in beta. Paid plans will add sync and teams; their prices haven&apos;t been set.</p>
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          <Plan
            main
            name="Free beta"
            badge={<span className="rounded-full bg-[#2747D9]/10 px-2 py-0.5 text-[12px] font-medium text-[#2747D9]">Available today</span>}
            price={
              <>
                ₹0 <span className="text-[15px] font-normal tracking-normal text-[#737373]">during the beta</span>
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
          <Plan name="Pro" badge={soon} price="Price TBA" note="For people who use more than one device." items={PRO} cta={<Btn href="/pricing/" tone="ghost" arrow={false} className="w-full justify-center">See what&apos;s planned</Btn>} />
          <Plan name="Team" badge={soon} price="Price TBA" note="Shared spaces for small teams." items={TEAM} cta={<Btn href="/pricing/" tone="ghost" arrow={false} className="w-full justify-center">See what&apos;s planned</Btn>} />
        </div>
      </div>
    </section>
  );
}

/** The last word on every page: the site's dark panel with one button. */
export function FinalCta() {
  return (
    <section className="px-2 pt-8 md:px-3">
      <div className="crate-panel relative overflow-hidden rounded-[28px] bg-[#0B0B0C] text-center text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] md:rounded-[44px]">
        <div aria-hidden className="absolute left-1/2 top-[-120px] h-[300px] w-[900px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D966,transparent)]" />
        <div className="relative mx-auto max-w-[1180px] px-5 py-24 md:px-8">
          <span className="mx-auto grid size-14 place-items-center rounded-[18px] border border-white/10 bg-white/[0.04] text-white">
            <Wordmark compact animate size={30} className="!text-white" />
          </span>
          <h2 className="mx-auto mt-5 max-w-[16ch] text-[clamp(34px,4.6vw,56px)] font-semibold leading-[1] tracking-[-0.04em]">Open your first file in seconds</h2>
          <p className="mx-auto mt-4 max-w-[44ch] text-[17px] text-white/55">{accountsEnabled ? "No install. Sign in with Google, or try two files right away." : "No sign-up, no install. Drop a file on the window and start."}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Btn href={OPEN_HREF} tone="light">
              Open Crate
            </Btn>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-[12px] border border-white/15 px-5 text-[15px] font-medium text-white hover:bg-white/10">
              Star on GitHub
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
