"use client";

import { cx } from "@crate/ui";
import { ArrowDownToLine } from "lucide-react";
import { creator } from "@/lib/creator";
import { PointerFx } from "../motion/pointer-fx";
import { SmoothScroll } from "../motion/smooth-scroll";
import Link from "next/link";
import { everydayTools, TOOLS } from "@/lib/seo";
import { useRouter } from "next/navigation";
import { isSignedInHere } from "@/lib/account/session-hint";
import { useEffect, useState, type ReactNode } from "react";
import { Wordmark } from "../wordmark";
import { CreatorCard, SocialIcons } from "../creator-card";
import { StarRepo } from "../account/star-repo";
import { OPEN_HREF } from "./site/ui";

const nav: { href: string; label: string; soon?: boolean }[] = [
  { href: "/features/", label: "Features" },
  { href: "/guide/", label: "How to use" },
  { href: "/why/", label: "Why Crate" },
  { href: "/pricing/", label: "Pricing" },
  { href: "/open-source/", label: "Open source" },
  { href: "/guide/#faq", label: "FAQ" },
];

/** In the phone menu only: the bar has its own Download button. */
const menu: typeof nav = [...nav, { href: "/download/", label: "Download for Mac" }];

/** Thin strip above the header: who made Crate, with every social link. */
function CreatorBar() {
  return (
    <div className="crate-enter relative z-[1] mx-auto flex max-w-[1180px] items-center justify-center gap-3 px-5 pt-2.5 text-[12px] text-[#525252] md:justify-between md:px-8">
      <a href={creator.github} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-2 rounded-full outline-none focus-visible:shadow-focus">
        <img src="/creator/ayush277.jpg" alt="" width={20} height={20} className="size-5 rounded-full object-cover ring-1 ring-black/10 transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-110" />
        <span>
          Built by <b className="font-semibold text-[#0A0A0A]">{creator.name}</b> <span className="font-mono text-[#6B6B6B] group-hover:text-[#0A0A0A]">@{creator.handle}</span>
        </span>
      </a>
      <SocialIcons tone="light" size="sm" className="max-md:hidden" />
    </div>
  );
}

function Soon({ dark = true }: { dark?: boolean }) {
  return <span className={cx("rounded-full px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider", dark ? "bg-white/10 text-white/70" : "bg-[#2747D9]/10 text-[#2747D9]")}>Soon</span>;
}

/** Floating dark bar; it narrows into a compact pill once the page scrolls. */
export function SiteHeader() {
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  // Every "Open Crate" link leads to sign-in; someone already signed in on this device skips it
  // and lands on Home straight away.
  useEffect(() => {
    if (!isSignedInHere()) return;
    router.prefetch("/app/");
    const onClick = (e: globalThis.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href="/login/"]');
      if (!a || !isSignedInHere()) return;
      e.preventDefault();
      router.push("/app/");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <>
    <PointerFx />
    <SmoothScroll />
    <CreatorBar />
    <header className="sticky top-3 z-[var(--z-sticky)] mt-2 px-3">
      <div
        className={cx(
          "mx-auto flex h-12 items-center gap-4 rounded-[14px] border border-white/10 bg-[#111113] pl-4 pr-1.5 text-white shadow-[0_8px_24px_rgb(0_0_0/0.18)] transition-[max-width] duration-300 ease-out motion-reduce:transition-none",
          compact ? "max-w-[940px]" : "max-w-[1180px]",
        )}
      >
        <Link href="/" aria-label="Crate home" className="rounded-xs outline-none focus-visible:shadow-focus">
          <Wordmark className="!text-white" animate />
        </Link>
        <nav aria-label="Site" className="mx-auto flex gap-0.5 max-md:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-[9px] px-2.5 py-1.5 text-[13px] text-white/70 outline-none transition-colors after:absolute after:inset-x-2.5 after:bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-white/60 after:transition-transform after:duration-300 hover:text-white hover:after:scale-x-100 focus-visible:shadow-focus">
              {n.label}
              {n.soon ? <Soon /> : null}
            </Link>
          ))}
        </nav>
        <StarRepo dark compact label="Star" className="ml-auto h-9 rounded-[10px] max-lg:hidden md:ml-0" />
        <span className="max-sm:hidden max-md:ml-auto">
          <Link href="/download/" className="crate-install crate-install-compact">
            <span className="crate-install-glow" aria-hidden />
            <ArrowDownToLine size={14} strokeWidth={2.4} className="crate-install-arrow" aria-hidden />
            Download
          </Link>
        </span>
        <Link href={OPEN_HREF} className="crate-shine inline-flex h-9 shrink-0 max-sm:ml-auto items-center whitespace-nowrap rounded-[10px] bg-[#2747D9] px-3.5 text-[13px] font-medium text-white outline-none hover:bg-[#3657F0] focus-visible:shadow-focus md:ml-0">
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
          {menu.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-[9px] px-3 py-2 text-sm text-white/80 hover:bg-white/10">
              {n.label}
              {n.soon ? <Soon /> : null}
            </Link>
          ))}
          <StarRepo dark compact label="Star Crate on GitHub" className="mx-1 my-1" />
          <SocialIcons tone="dark" size="sm" className="px-2 pb-1 pt-2" />
        </nav>
      ) : null}
    </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="px-2 pb-2 pt-8 md:px-3 md:pb-3">
      <div className="crate-panel relative overflow-hidden rounded-[28px] bg-[#0B0B0C] text-white/60 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] md:rounded-[44px]">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-start justify-between gap-10 px-5 pt-16 text-sm md:px-8">
        <div>
          <Wordmark className="!text-white" animate />
          <p className="mt-3 max-w-[36ch] text-[13px] text-white/55">A local-first workspace for your files. Free to use, and your files stay on your device.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-10 md:gap-14">
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/55">Product</li>
            <li><Link className="hover:text-white" href={OPEN_HREF}>Open Crate</Link></li>
            <li><Link className="hover:text-white" href="/download/">Download for Mac</Link></li>
            <li><Link className="hover:text-white" href="/features/">Features</Link></li>
            <li><Link className="hover:text-white" href="/formats/">Supported files</Link></li>
            <li><Link className="hover:text-white" href="/tools/">Free tools</Link></li>
            <li><Link className="hover:text-white" href="/pricing/">Pricing</Link></li>
          </ul>
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/55">Open online</li>
            {TOOLS.slice(0, 5).map((t) => (
              <li key={t.slug}><Link className="hover:text-white" href={`/tools/${t.slug}/`}>{t.name}</Link></li>
            ))}
          </ul>
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/55">Everyday tools</li>
            {everydayTools.slice(0, 6).map((t) => (
              <li key={t.slug}><Link className="hover:text-white" href={`/tools/${t.slug}/`}>{t.name}</Link></li>
            ))}
            <li><Link className="hover:text-white" href="/tools/">All tools</Link></li>
          </ul>
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/55">About</li>
            <li><Link className="hover:text-white" href="/welcome/">New here? Start here</Link></li>
            <li><Link className="hover:text-white" href="/guide/">How to use</Link></li>
            <li><Link className="hover:text-white" href="/why/">Why Crate</Link></li>
            <li><Link className="hover:text-white" href="/shortcuts/">Shortcuts</Link></li>
            <li><Link className="hover:text-white" href="/guide/#faq">FAQ</Link></li>
            <li><Link className="hover:text-white" href="/open-source/">Open source</Link></li>
            <li><Link className="hover:text-white" href="/privacy/">Privacy</Link></li>
          </ul>
        </nav>
      </div>
      <div className="mx-auto mt-12 max-w-[1180px] border-t border-white/[0.08] px-5 pt-8 md:px-8">
        <CreatorCard tone="dark" />
      </div>
      <p aria-hidden className="mx-auto max-w-[1180px] select-none px-3 pt-10 text-center text-[clamp(96px,24vw,340px)] font-semibold leading-[0.78] tracking-[-0.06em] text-white/[0.06] md:px-8">
        crate
      </p>
      </div>
    </footer>
  );
}

/** A plain website page; the header and footer come from the site layout around it. */
export function SitePage({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[1180px] px-5 py-14 md:px-8 md:py-20">
      <h1 className="crate-enter text-[clamp(32px,4.4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-ink">{title}</h1>
      <p className="crate-enter mt-3 max-w-[62ch] text-lg text-ink-2" style={{ animationDelay: "70ms" }}>
        {lead}
      </p>
      <div className="crate-enter mt-10" style={{ animationDelay: "140ms" }}>
        {children}
      </div>
    </main>
  );
}
