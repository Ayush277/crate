import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { CrateAlive } from "@/components/crate-alive";
import { REPO_URL } from "@/lib/creator";
import { DownloadButton } from "../download-button";
import { Floats } from "../floats";
import { faq } from "./faq";
import { Btn, Frame, Head, INK, INK2, OPEN_HREF } from "./ui";

/** Questions as an accordion that works without JavaScript. */
export function Faq({ limit, more = false }: { limit?: number; more?: boolean }) {
  const items = limit ? faq.slice(0, limit) : faq;
  return (
    <section id="faq" className="scroll-mt-24">
      <div className="mx-auto grid max-w-[1180px] gap-10 px-5 py-20 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:px-8">
        <div>
          <h2 className={`text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance ${INK}`}>Still not sure?</h2>
          <p className={`mt-4 max-w-[36ch] text-[16px] ${INK2}`}>Straight answers, including the limits.</p>
          {more ? (
            <Link href="/guide/#faq" className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-medium text-white hover:underline">
              Every question, in the guide <ArrowRight size={14} aria-hidden />
            </Link>
          ) : null}
        </div>
        <div className="space-y-2">
          {items.map((f) => (
            <details key={f.q} className="group rounded-[14px] border crate-pane px-5 py-4">
              <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-xs text-[16px] font-medium outline-none focus-visible:shadow-focus [&::-webkit-details-marker]:hidden ${INK}`}>
                {f.q}
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.07] text-white/70 transition-transform duration-200 group-open:rotate-45">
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
  { topic: "Where you work", usual: "One window per kind of document", crate: "One app, every file in tabs or side by side" },
  { topic: "Beyond documents", usual: "Other apps for whiteboards, plans and meeting notes", crate: "Boards made from your files, a plan for the week, money and a team space" },
  { topic: "Size", usual: "Microsoft 365 lists 4 GB of memory as its minimum, WPS Office 2 GB", crate: "A browser tab, or a 19 MB Mac app that used about 0.2 GB after launch" },
  { topic: "Your files", usual: "Usually paired with the maker's own cloud storage", crate: "Kept on your device. Nothing is uploaded" },
  { topic: "AI", usual: "The maker's own assistant", crate: "The AI you choose, or none. Every answer opens the line it came from" },
  { topic: "Open code", usual: "Closed source", crate: "Code public on GitHub, so anyone can check it" },
];

/** The usual way against Crate, row by row. By kind of tool, not by product. */
export function Compare() {
  return (
    <Frame id="why" label="How Crate is different">
      <Head tag="Not another office suite" title="Paying for Office just to open a file?" dim="Crate is free." side="Office suites are built to write documents, sheets and slides. Crate is built around all of your files, and keeps them on your device." />
      <div className="overflow-x-auto border-t border-white/10">
        <table className="w-full min-w-[720px] border-collapse text-left text-[14.5px]">
          <thead>
            <tr className="text-[13px]">
              <th scope="col" className="w-[20%] px-6 py-4 font-medium text-white/60 md:px-12">
                <span className="sr-only">Topic</span>
              </th>
              <th scope="col" className="px-6 py-4 font-medium text-white/60">A typical office suite</th>
              <th scope="col" className="bg-white/[0.05] px-6 py-4 font-semibold text-white">Crate</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((r) => (
              <tr key={r.topic} className="border-t border-white/10">
                <th scope="row" className={`px-6 py-4 font-medium md:px-12 ${INK}`}>
                  {r.topic}
                </th>
                <td className="px-6 py-4 text-white/60">
                  <span className="flex gap-3">
                    <X size={15} aria-hidden className="mt-0.5 shrink-0 text-white/45" />
                    {r.usual}
                  </span>
                </td>
                <td className="bg-white/[0.05] px-6 py-4 text-white/85">
                  <span className="flex gap-3">
                    <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-white" />
                    {r.crate}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-white/10 px-6 py-4 text-[12px] text-white/55 md:px-12">
        Compared with office suites in general; features vary by product, edition and plan. Memory figures are the makers&apos; published minimums. Microsoft 365 and WPS Office are trademarks of their owners.
      </p>
    </Frame>
  );
}

/** The last word on every page: a dark bowl with light round its rim, and one button. */
export function FinalCta() {
  return (
    <section className="px-2 pt-8 md:px-3">
      <div className="site-bowl rounded-[28px] text-center text-white md:rounded-[44px]">
        <Floats
          className="max-md:hidden"
          items={[
            { ext: "xlsx", family: "sheet", size: 92, at: "left-[7%] top-[18%]", turn: -14 },
            { ext: "pdf", family: "pdf", size: 72, at: "left-[16%] bottom-[14%]", turn: 10 },
            { ext: "docx", family: "doc", size: 84, at: "right-[8%] top-[22%]", turn: 12 },
            { ext: "pptx", family: "slide", size: 70, at: "right-[17%] bottom-[12%]", turn: -9 },
          ]}
        />
        <div className="relative mx-auto max-w-[1180px] px-5 pb-40 pt-24 md:px-8 md:pb-56">
          <CrateAlive size={112} />
          <h2 className="mx-auto mt-5 max-w-[16ch] text-[clamp(34px,4.6vw,56px)] font-medium leading-[1.04] tracking-[-0.045em]">What haven&apos;t you read yet? <span className="site-ink">Drop it in.</span></h2>
          <p className="mx-auto mt-4 max-w-[44ch] text-balance text-[17px] text-white/75">In your browser, and reading your first three files needs no account. Or get the app for your Mac.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Btn href={OPEN_HREF} tone="light">
              Open Crate
            </Btn>
            <span className="mouse-only">
              <DownloadButton />
            </span>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center rounded-[14px] border border-white/15 px-5 text-[15px] font-medium text-white hover:bg-white/10">
              Star on GitHub
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
