"use client";

import { COPYRIGHT, creator, REPO_URL } from "@/lib/creator";
import { SmoothScroll } from "../motion/smooth-scroll";
import Link from "next/link";
import { everydayTools, TOOLS } from "@/lib/seo";
import { usePathname, useRouter } from "next/navigation";
import { accountsEnabled } from "@/lib/account/config";
import { isSignedInHere } from "@/lib/account/session-hint";
import { useEffect, useState, type ReactNode } from "react";
import { Wordmark } from "../wordmark";
import { CreatorCard, SocialIcons } from "../creator-card";
import { StarRepo } from "../account/star-repo";
import { DownloadButton } from "./download-button";
import { StarNote } from "./star-note";
import { OPEN_HREF } from "./site/ui";

const nav: { href: string; label: string }[] = [
  { href: "/features/", label: "Features" },
  { href: "/tools/", label: "Free tools" },
  { href: "/guide/", label: "How to use" },
  { href: "/pricing/", label: "Pricing" },
  { href: "/why/", label: "Why Crate" },
];

/** In the phone menu only: the bar keeps to the five people look for, and has its own Download button. */
const menu: typeof nav = [...nav, { href: "/guide/#faq", label: "FAQ" }, { href: "/open-source/", label: "Code and licences" }, { href: "/download/", label: "Get the app" }, { href: "/extension/", label: "Browser extension" }];

/** Thin strip above the header: who made Crate, with every social link. */
function CreatorBar() {
  return (
    <div className="relative z-[1] mx-auto flex max-w-[1180px] items-center justify-center gap-3 px-5 pt-2.5 text-[12px] text-white/65 md:justify-between md:px-8">
      <a href={creator.github} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-2 rounded-full outline-none focus-visible:shadow-focus">
        <img src="/creator/ayush277.jpg" alt="" width={20} height={20} className="size-5 rounded-full object-cover ring-1 ring-white/20 transition-transform duration-300" />
        <span>
          Built by <b className="font-semibold text-white">{creator.name}</b> <span className="font-mono text-white/60 group-hover:text-white">@{creator.handle}</span>
        </span>
      </a>
      <SocialIcons tone="dark" size="sm" className="max-md:hidden" />
    </div>
  );
}

/** Glass bar that stays at the top: wide at first, and a small pill once the page scrolls. */
export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [small, setSmall] = useState(false);
  useEffect(() => {
    // Two marks, so it never flickers between sizes at the edge.
    const onScroll = () => setSmall((was) => window.scrollY > (was ? 24 : 72));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const router = useRouter();
  const home = usePathname() === "/";
  // Someone already signed in on this device skips the sign-in page and lands on Home straight away.
  useEffect(() => {
    if (!isSignedInHere()) return;
    router.prefetch("/app/");
    const onClick = (e: globalThis.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href="/login/"], a[href="/signup/"]');
      if (!a || !isSignedInHere()) return;
      e.preventDefault();
      router.push("/app/");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);
  return (
    <>
    <SmoothScroll />
    <CreatorBar />
    <header className="sticky top-3 z-[var(--z-sticky)] mt-2 h-[60px] px-3">
      <div data-small={small || undefined} className="site-nav site-bar mx-auto flex items-center gap-4 border text-white">
        <Link href="/" aria-label="Crate home" className="flex rounded-xs outline-none focus-visible:shadow-focus">
          <Wordmark />
        </Link>
        <nav aria-label="Site" className="mx-auto flex gap-0.5 max-md:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium text-white/80 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:shadow-focus max-lg:px-2">
              {n.label}
            </Link>
          ))}
        </nav>
        <span className="site-nav-star max-xl:hidden">
          {home ? (
            <StarNote words="Like Crate? Star it!" wait={1400}>
              <StarRepo dark compact label="Star" className="h-9 rounded-[10px]" />
            </StarNote>
          ) : (
            <StarRepo dark compact label="Star" className="h-9 rounded-[10px]" />
          )}
        </span>
        {accountsEnabled ? (
          <Link href="/login/" className="-mx-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-medium text-white/80 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:shadow-focus max-lg:hidden">
            Sign in
          </Link>
        ) : null}
        <span className="max-sm:hidden max-md:ml-auto">
          <DownloadButton size="sm" className={small ? "[--r:18px]" : undefined}>
            Download
          </DownloadButton>
        </span>
        <Link href={OPEN_HREF} className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap bg-white px-3.5 text-[13px] font-semibold text-[#0A0A0A] outline-none transition-[background-color,border-radius] duration-300 hover:bg-white/85 focus-visible:shadow-focus max-sm:ml-auto ${small ? "rounded-[18px]" : "rounded-[10px]"}`}>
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
        <nav id="site-menu" aria-label="Site" className="mx-auto mt-2 max-w-[1180px] site-bar rounded-[16px] border p-2 md:hidden">
          {menu.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-[9px] px-3 py-2 text-sm text-white/80 hover:bg-white/10">
              {n.label}
            </Link>
          ))}
          {accountsEnabled ? (
            <Link href="/login/" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-[9px] px-3 py-2 text-sm text-white/80 hover:bg-white/10">
              Sign in
            </Link>
          ) : null}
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
      <div className="relative overflow-hidden rounded-[28px] crate-night text-white/65 md:rounded-[44px]">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-start justify-between gap-10 px-5 pt-16 text-sm md:px-8">
        <div>
          <Wordmark className="!text-white" />
          <p className="mt-3 max-w-[36ch] text-[13px] text-white/55">Can&apos;t open the file they sent you? Crate opens it, and all your others, each in its own tab. Free to use, and your files stay on your device.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-10 md:gap-14">
          <ul className="space-y-2">
            <li className="pb-1 text-[12px] font-medium uppercase tracking-wider text-white/55">Product</li>
            <li><Link className="hover:text-white" href={OPEN_HREF}>Open Crate</Link></li>
            <li><Link className="hover:text-white" href="/download/">Get the app</Link></li>
            <li><Link className="hover:text-white" href="/extension/">Browser extension</Link></li>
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
            <li><Link className="hover:text-white" href="/open-source/">Code and licences</Link></li>
            <li><Link className="hover:text-white" href="/privacy/">Privacy</Link></li>
          </ul>
        </nav>
      </div>
      <div className="mx-auto mt-12 max-w-[1180px] border-t border-white/[0.08] px-5 pt-8 md:px-8">
        <CreatorCard tone="dark" />
        <p className="mt-6 text-[13px] text-white/55">
          {COPYRIGHT} The code is public to read, not to copy.{" "}
          <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
            Licence
          </a>
        </p>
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
    <main className="relative">
      <div className="site-head pointer-events-none absolute inset-x-0 -top-[110px] h-[620px]" aria-hidden />
      <div className="relative mx-auto max-w-[1180px] px-5 py-14 md:px-8 md:py-20">
        <h1 className="text-[clamp(32px,4.4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-ink">{title}</h1>
        <p className="mt-3 max-w-[62ch] text-lg text-ink-2" style={{ animationDelay: "70ms" }}>
          {lead}
        </p>
        <div className="mt-10" style={{ animationDelay: "140ms" }}>
          {children}
        </div>
      </div>
    </main>
  );
}
