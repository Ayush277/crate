import { ArrowDownToLine, ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { CrateScene } from "@/components/crate-scene";
import { REPO_URL } from "@/lib/creator";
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
  { topic: "Built around", usual: "Writing documents, spreadsheets and slides", crate: "Every file you own: PDFs, data, code, images, audio and video too" },
  { topic: "Where you work", usual: "One window per kind of document", crate: "One library, every file in tabs or side by side" },
  { topic: "Beyond documents", usual: "Other apps for whiteboards, plans and meeting notes", crate: "A canvas that links files, a planner and meeting notes built in" },
  { topic: "Size", usual: "Microsoft 365 lists 4 GB of memory as its minimum, WPS Office 2 GB", crate: "A browser tab, or a 15 MB Mac app that used about 0.2 GB after launch" },
  { topic: "Your files", usual: "Usually paired with the maker's own cloud storage", crate: "Kept on your device. Nothing is uploaded" },
  { topic: "AI", usual: "The maker's own assistant", crate: "The AI you choose, or none. Answers cite the page they came from" },
  { topic: "Open code", usual: "Closed source", crate: "Code public on GitHub, so anyone can check it" },
];

/** The usual way against Crate, row by row. By kind of tool, not by product. */
export function Compare() {
  return (
    <Frame id="why" label="How Crate is different">
      <Head tag="Not another office suite" title="Microsoft Office and WPS edit documents." dim="Crate holds everything you work with." side="Office suites are built to write documents, sheets and slides. Crate is built around all of your files, and keeps them on your device." />
      <div className="overflow-x-auto border-t border-black/[0.06]">
        <table className="w-full min-w-[720px] border-collapse text-left text-[14.5px]">
          <thead>
            <tr className="text-[13px]">
              <th scope="col" className="w-[20%] px-6 py-4 font-medium text-[#737373] md:px-12">
                <span className="sr-only">Topic</span>
              </th>
              <th scope="col" className="px-6 py-4 font-medium text-[#737373]">A typical office suite</th>
              <th scope="col" className="bg-[#2747D9]/[0.06] px-6 py-4 font-semibold text-[#2747D9]">Crate</th>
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
      <p className="border-t border-black/[0.06] px-6 py-4 text-[12px] text-[#A3A3A3] md:px-12">
        Compared with office suites in general; features vary by product, edition and plan. Memory figures are the makers&apos; published minimums. Microsoft 365 and WPS Office are trademarks of their owners.
      </p>
    </Frame>
  );
}

/** The last word on every page: the site's dark panel with one button. */
export function FinalCta() {
  return (
    <section className="px-2 pt-8 md:px-3">
      <div className="crate-panel relative overflow-hidden rounded-[28px] bg-[#0B0B0C] text-center text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] md:rounded-[44px]">
        <div aria-hidden className="absolute left-1/2 top-[-120px] h-[300px] w-[900px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#2747D966,transparent)]" />
        <div className="relative mx-auto max-w-[1180px] px-5 py-24 md:px-8">
          <CrateScene size={112} onBlue />
          <h2 className="mx-auto mt-5 max-w-[16ch] text-[clamp(34px,4.6vw,56px)] font-semibold leading-[1] tracking-[-0.04em]">Open your first file in seconds</h2>
          <p className="mx-auto mt-4 max-w-[44ch] text-[17px] text-white/55">Continue with Google in your browser, or get the app for your Mac.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Btn href={OPEN_HREF} tone="light">
              Open Crate
            </Btn>
            <Link href="/download/" className="inline-flex h-11 items-center gap-2 rounded-[12px] border border-white/15 px-5 text-[15px] font-medium text-white outline-none hover:bg-white/10 focus-visible:shadow-focus">
              <ArrowDownToLine size={15} aria-hidden /> Download for Mac
            </Link>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-[12px] border border-white/15 px-5 text-[15px] font-medium text-white hover:bg-white/10">
              Star on GitHub
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
