"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OPEN_HREF } from "@/components/marketing/site/ui";

type Period = "month" | "year";

const PLANS = [
  {
    name: "Free",
    price: { month: "₹0", year: "₹0" },
    note: { month: "forever", year: "forever" },
    lead: "Everything in Crate, with sync through your own Google Drive.",
    points: ["Excel, Word, PDF, PowerPoint and 40+ more file types", "Every editor, the Organizer and live editing", "Google Drive sync, using your free 15 GB", "Install as an app and open files with a double-click"],
    cta: { label: "Open Crate", href: OPEN_HREF },
    soon: false,
    featured: false,
  },
  {
    name: "Crate Sync 10 GB",
    price: { month: "₹79", year: "₹790" },
    note: { month: "a month", year: "a year · 2 months free" },
    lead: "Your library on Crate's encrypted storage, on every computer.",
    points: ["10 GB on Crate Server", "Encrypted on your computer: only you can read it", "30 days of version history", "No Google account needed", "Everything in Free"],
    cta: null,
    soon: true,
    featured: true,
  },
  {
    name: "Crate Sync 100 GB",
    price: { month: "₹349", year: "₹3,490" },
    note: { month: "a month", year: "a year · 2 months free" },
    lead: "Room for big libraries: video, scans and years of work.",
    points: ["100 GB on Crate Server", "Encrypted on your computer: only you can read it", "30 days of version history", "No Google account needed", "Everything in Free"],
    cta: null,
    soon: true,
    featured: false,
  },
] as const;

/** The plans, with a monthly / yearly switch. Paid plans aren't on sale yet and say so. */
export function PricingPlans() {
  const [period, setPeriod] = useState<Period>("month");
  return (
    <section aria-label="Plans" className="mx-auto max-w-[1180px] px-5 md:px-8">
      <div className="mb-8 inline-flex rounded-[12px] border border-black/[0.06] bg-white p-1 shadow-[0_1px_0_rgb(0_0_0/0.03)]" role="tablist" aria-label="Billing period">
        {(["month", "year"] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={period === p}
            onClick={() => setPeriod(p)}
            className={`rounded-[9px] px-4 py-1.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:shadow-focus ${period === p ? "bg-[#0A0A0A] text-white" : "text-[#525252] hover:text-[#0A0A0A]"}`}
          >
            {p === "month" ? "Monthly" : "Yearly · 2 months free"}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((plan, i) => (
          <article
            key={plan.name}
            data-reveal
            data-reveal-delay={i * 80}
            className={`relative flex flex-col rounded-[24px] border p-7 ${plan.featured ? "border-[#2747D9]/40 bg-white shadow-[0_24px_60px_rgb(39_71_217/0.12)]" : "border-black/[0.06] bg-white shadow-[0_1px_0_rgb(0_0_0/0.03)]"}`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">{plan.name}</h2>
              {plan.soon ? <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[12px] font-medium text-[#92400E]">Coming soon</span> : <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[12px] font-medium text-[#166534]">Available now</span>}
            </div>
            <p className="mt-5 flex items-baseline gap-2">
              <span className="text-[44px] font-semibold leading-none tracking-[-0.04em] text-[#0A0A0A]">{plan.price[period]}</span>
              <span className="text-[14px] text-[#6B6B6B]">{plan.note[period]}</span>
            </p>
            <p className="mt-4 text-[14.5px] leading-[1.5] text-[#525252]">{plan.lead}</p>
            <ul className="mt-6 grid gap-2.5 text-[14px] text-[#404040]">
              {plan.points.map((pt) => (
                <li key={pt} className="flex gap-2.5">
                  <Check size={16} className="mt-0.5 shrink-0 text-[#2747D9]" aria-hidden />
                  {pt}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-8">
              {plan.cta ? (
                <Link href={plan.cta.href} className="inline-flex h-11 w-full items-center justify-center rounded-[12px] bg-[#0A0A0A] text-[15px] font-medium text-white outline-none hover:bg-[#262626] focus-visible:shadow-focus">
                  {plan.cta.label}
                </Link>
              ) : (
                <>
                  <a
                    href="https://github.com/Ayush277/crate/releases"
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex h-11 w-full items-center justify-center rounded-[12px] text-[15px] font-medium outline-none focus-visible:shadow-focus ${plan.featured ? "bg-[#2747D9] text-white hover:bg-[#3657F0]" : "border border-black/10 text-[#0A0A0A] hover:bg-[#FAFAFA]"}`}
                  >
                    Get notified on GitHub
                  </a>
                  <p className="mt-2 text-center text-[12px] text-[#6B6B6B]">Not on sale yet. Nothing is charged.</p>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      <p className="mt-5 text-[13px] text-[#6B6B6B]">Prices in Indian rupees, before GST.</p>
    </section>
  );
}
