"use client";

import { cx } from "@crate/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { REPO_URL } from "@/lib/creator";
import { PointerFx } from "../motion/pointer-fx";
import { SmoothScroll } from "../motion/smooth-scroll";
import { Wordmark } from "../wordmark";
import { CreatorCard } from "../creator-card";
import { SiteAccount } from "../account/site-account";
import { OPEN_HREF } from "./site/ui";

const nav = [
  { href: "/features/", label: "Features" },
  { href: "/guide/", label: "How to use" },
  { href: "/why/", label: "Why Crate" },
  { href: "/pricing/", label: "Pricing" },
  { href: "/open-source/", label: "Open source" },
];

/** One line of news above the header. */
function NewsBar() {
  return (
    <div className="relative z-[1] border-b border-black/10 bg-[#F2F3F7] text-[12.5px] text-[#2A2D35]">
      <Link href="/features/#canvas" className="group mx-auto flex h-8 max-w-[1240px] items-center justify-center gap-2 px-4 outline-none focus-visible:underline">
        <span className="rounded-[4px] bg-[#2747D9] px-1.5 py-px font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-white">New</span>
        <span className="truncate">Canvas, voice input and meeting notes are in Crate</span>
        <span className="inline-flex items-center gap-1 font-medium text-[#2747D9]">
          See what&apos;s new <ArrowRight size={12} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>
    </div>
  );
}

/** The site header: logo, the menu in the middle, and Open Crate. It firms up once the page scrolls. */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setOpen(false), [path]); // eslint-disable-line react-hooks/set-state-in-effect
  return (
    <>
      <PointerFx />
      <SmoothScroll />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-black">
        Skip to content
      </a>
      <NewsBar />
      <header className={cx("sticky top-0 z-[var(--z-sticky)] border-b transition-colors duration-300", scrolled ? "border-white/[0.08] bg-[#0C0D10]/85 backdrop-blur-xl" : "border-transparent bg-[#0C0D10]/40 backdrop-blur-sm")}>
        <div className="mx-auto grid h-16 max-w-[1240px] grid-cols-[1fr_auto_1fr] items-center px-5 md:px-8">
          <Link href="/" aria-label="Crate home" className="justify-self-start rounded-xs outline-none focus-visible:shadow-focus">
            <Wordmark className="!text-white" animate />
          </Link>
          <nav aria-label="Site" className="flex gap-1 max-lg:hidden">
            {nav.map((n) => {
              const here = path?.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={here ? "page" : undefined}
                  className={cx("rounded-[8px] px-3.5 py-2 text-[14px] outline-none transition-colors hover:text-white focus-visible:shadow-focus", here ? "text-white" : "text-white/60")}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2 justify-self-end max-lg:col-start-3">
            <SiteAccount />
            <Link href={OPEN_HREF} data-magnet="0.2" className="crate-shine group inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[8px] border border-white/15 bg-white/[0.06] px-4 text-[14px] font-medium text-white outline-none transition-colors hover:bg-white hover:text-[#0B0C0E] focus-visible:shadow-focus">
              Open Crate <ArrowRight size={14} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
            </Link>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="site-menu"
              onClick={() => setOpen((o) => !o)}
              className="grid size-10 place-items-center rounded-[8px] text-white/80 outline-none hover:bg-white/10 focus-visible:shadow-focus lg:hidden"
            >
              <span className="sr-only">Menu</span>
              <span aria-hidden className="flex flex-col gap-1.5">
                <i className={cx("block h-px w-4 bg-current transition-transform", open && "translate-y-[3.5px] rotate-45")} />
                <i className={cx("block h-px w-4 bg-current transition-transform", open && "-translate-y-[3.5px] -rotate-45")} />
              </span>
            </button>
          </div>
        </div>
        {open ? (
          <nav id="site-menu" aria-label="Site" className="border-t border-white/[0.08] bg-[#0C0D10] px-5 pb-4 pt-2 lg:hidden">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="block border-b border-white/[0.06] py-3 text-[15px] text-white/80">
                {n.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </header>
    </>
  );
}

const FOOT: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Product",
    links: [
      { href: OPEN_HREF, label: "Open Crate" },
      { href: "/features/", label: "Features" },
      { href: "/formats/", label: "Formats" },
      { href: "/pricing/", label: "Pricing" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: "/guide/", label: "How to use" },
      { href: "/shortcuts/", label: "Shortcuts" },
      { href: "/guide/#faq", label: "FAQ" },
      { href: "/why/", label: "Why Crate" },
    ],
  },
  {
    title: "Open",
    links: [
      { href: REPO_URL, label: "Code on GitHub" },
      { href: `${REPO_URL}/issues`, label: "Report a problem" },
      { href: "/open-source/", label: "Open-source licences" },
      { href: "/privacy/", label: "Privacy" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="overflow-hidden">
      <div className="mx-auto max-w-[1240px] border-x border-white/[0.07]">
        <div className="grid gap-12 px-6 pb-12 pt-16 md:grid-cols-[1.3fr_2fr] md:px-12">
          <div>
            <Wordmark className="!text-white" animate />
            <p className="mt-4 max-w-[34ch] text-[14px] leading-relaxed text-white/50">Every file you own, in one calm workspace. Free while in beta, and your files stay on your device.</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#7FE3A6]">
              <i className="size-1.5 rounded-full bg-[#7FE3A6]" /> Beta · free
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-3 gap-8">
            {FOOT.map((col) => (
              <ul key={col.title} className="space-y-2.5 text-[14px]">
                <li className="pb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/30">{col.title}</li>
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith("http") ? (
                      <a href={l.href} target="_blank" rel="noopener noreferrer" className="text-white/60 hover:text-white">
                        {l.label}
                      </a>
                    ) : (
                      <Link href={l.href} className="text-white/60 hover:text-white">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            ))}
          </nav>
        </div>
        <div className="border-t border-white/[0.07] px-6 py-8 md:px-12">
          <CreatorCard tone="dark" />
        </div>
        <p aria-hidden className="select-none bg-gradient-to-b from-[#9DB0FF]/30 to-transparent bg-clip-text px-3 pt-6 text-center text-[clamp(96px,24vw,330px)] font-semibold leading-[0.76] tracking-[-0.07em] text-transparent">
          crate
        </p>
      </div>
    </footer>
  );
}

/** A plain website page; the header and footer come from the site layout around it. */
export function SitePage({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <main id="main" className="mx-auto max-w-[1240px] border-x border-white/[0.07] px-6 py-16 md:px-12 md:py-24">
      <h1 className="crate-enter text-[clamp(32px,4.4vw,52px)] font-medium leading-[1.04] tracking-[-0.035em] text-white">{title}</h1>
      <p className="crate-enter mt-4 max-w-[62ch] text-lg text-white/55" style={{ animationDelay: "70ms" }}>
        {lead}
      </p>
      <div className="crate-enter mt-12" style={{ animationDelay: "140ms" }}>
        {children}
      </div>
    </main>
  );
}
