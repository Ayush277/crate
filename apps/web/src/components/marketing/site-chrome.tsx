"use client";

import { cx } from "@crate/ui";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Wordmark } from "../wordmark";
import { CreatorCard } from "../creator-card";

const nav = [
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { href: "/formats/", label: "Formats" },
  { href: "/#faq", label: "FAQ" },
  { href: "/open-source/", label: "Open source" },
];

/** Floating dark bar; it narrows into a compact pill once the page scrolls. */
export function SiteHeader() {
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className="sticky top-3 z-[var(--z-sticky)] px-3">
      <div
        className={cx(
          "mx-auto flex h-12 items-center gap-4 rounded-[14px] border border-white/10 bg-[#111113]/95 pl-4 pr-1.5 text-white shadow-[0_8px_24px_rgb(0_0_0/0.18)] backdrop-blur-md transition-[max-width] duration-300 ease-out",
          compact ? "max-w-[760px]" : "max-w-[1180px]",
        )}
      >
        <Link href="/" aria-label="Crate home" className="rounded-xs outline-none focus-visible:shadow-focus">
          <Wordmark className="!text-white" animate />
        </Link>
        <nav aria-label="Site" className="mx-auto flex gap-0.5 max-md:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-[9px] px-2.5 py-1.5 text-[13px] text-white/70 outline-none transition-colors hover:text-white focus-visible:shadow-focus">
              {n.label}
            </Link>
          ))}
        </nav>
        <Link href="/app/" className="ml-auto inline-flex h-9 items-center rounded-[10px] bg-[#2747D9] px-3.5 text-[13px] font-medium text-white outline-none hover:bg-[#3657F0] focus-visible:shadow-focus md:ml-0">
          Open Crate
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen((o) => !o)}
          className="grid size-9 place-items-center rounded-[10px] text-white/80 outline-none hover:bg-white/10 focus-visible:shadow-focus md:hidden"
        >
          <span className="sr-only">Menu</span>
          <span aria-hidden className="flex flex-col gap-1">
            <i className="block h-px w-4 bg-current" />
            <i className="block h-px w-4 bg-current" />
          </span>
        </button>
      </div>
      {open ? (
        <nav id="site-menu" aria-label="Site" className="mx-auto mt-2 max-w-[1180px] rounded-[14px] border border-white/10 bg-[#111113] p-2 md:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block rounded-[9px] px-3 py-2 text-sm text-white/80 hover:bg-white/10">
              {n.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="overflow-hidden bg-[#0B0B0C] text-white/60">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-start justify-between gap-10 px-5 pt-16 text-sm md:px-8">
        <div>
          <Wordmark className="!text-white" />
          <p className="mt-3 max-w-[36ch] text-[13px] text-white/55">A local-first workspace for your files. Free to use, no account.</p>
        </div>
        <nav aria-label="Footer" className="flex gap-14">
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/35">Product</li>
            <li><Link className="hover:text-white" href="/app/">Open Crate</Link></li>
            <li><Link className="hover:text-white" href="/formats/">Format plan</Link></li>
            <li><Link className="hover:text-white" href="/shortcuts/">Shortcuts</Link></li>
          </ul>
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/35">About</li>
            <li><Link className="hover:text-white" href="/#faq">FAQ</Link></li>
            <li><Link className="hover:text-white" href="/open-source/">Open-source licences</Link></li>
          </ul>
        </nav>
      </div>
      <div className="mx-auto mt-12 max-w-[1180px] border-t border-white/[0.08] px-5 pt-8 md:px-8">
        <CreatorCard tone="dark" />
      </div>
      <p aria-hidden className="mx-auto max-w-[1180px] select-none px-3 pt-10 text-center text-[clamp(96px,24vw,340px)] font-semibold leading-[0.78] tracking-[-0.06em] text-white/[0.06] md:px-8">
        crate
      </p>
    </footer>
  );
}

export function SitePage({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-app">
      <SiteHeader />
      <main className="mx-auto max-w-[1180px] px-5 py-14 md:px-8 md:py-20">
        <h1 className="text-[clamp(32px,4.4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-ink">{title}</h1>
        <p className="mt-3 max-w-[62ch] text-lg text-ink-2">{lead}</p>
        <div className="mt-10">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
