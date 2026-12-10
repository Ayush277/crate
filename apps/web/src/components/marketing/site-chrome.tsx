import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "../wordmark";

const nav = [
  { href: "/formats/", label: "Formats" },
  { href: "/shortcuts/", label: "Shortcuts" },
  { href: "/open-source/", label: "Open source" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-line-subtle bg-app/85 backdrop-blur-[6px]">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-6 px-4 md:px-8">
        <Link href="/" aria-label="Crate home" className="rounded-xs outline-none focus-visible:shadow-focus">
          <Wordmark />
        </Link>
        <nav aria-label="Site" className="flex flex-1 gap-1 max-sm:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-sm px-2.5 py-1.5 text-sm text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus">
              {n.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/app/"
          className="ml-auto inline-flex h-8 items-center rounded-sm bg-accent px-3 text-sm font-medium text-accent-ink outline-none hover:bg-accent-hover focus-visible:shadow-focus"
        >
          Open Crate
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line-subtle">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-start justify-between gap-8 px-4 py-10 text-sm text-ink-2 md:px-8">
        <div>
          <Wordmark />
          <p className="mt-2 max-w-[36ch] text-xs">A local-first workspace for your files. In development; free to use.</p>
        </div>
        <nav aria-label="Footer" className="flex gap-10">
          <ul className="space-y-1.5">
            <li><Link className="hover:text-ink" href="/app/">Open Crate</Link></li>
            <li><Link className="hover:text-ink" href="/formats/">Format plan</Link></li>
          </ul>
          <ul className="space-y-1.5">
            <li><Link className="hover:text-ink" href="/shortcuts/">Shortcuts</Link></li>
            <li><Link className="hover:text-ink" href="/open-source/">Open-source licences</Link></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export function SitePage({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-app">
      <SiteHeader />
      <main className="mx-auto max-w-[1200px] px-4 py-12 md:px-8 md:py-16">
        <h1 className="text-[clamp(32px,4.4vw,44px)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink">{title}</h1>
        <p className="mt-3 max-w-[62ch] text-lg text-ink-2">{lead}</p>
        <div className="mt-10">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
