import { cx } from "@crate/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Building blocks for Crate's website pages, in the site's look: white on near black, clear
 * glass, and Crate's blue behind it (app/site.css).
 */

/** Where "Open Crate" goes: straight in. Crate asks for a free account when someone wants more than reading three files, not at the door. */
export const OPEN_HREF = "/app/";

export const INK = "text-white";
export const INK2 = "text-white/70";

export function Tag({ children, dark = false, className }: { children: ReactNode; dark?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[12px] font-medium", dark ? "border-white/10 bg-white/[0.06] text-white/70" : "crate-pane text-white/70", className)}>
      <i aria-hidden className="size-1.5 rounded-full bg-[#7C9BFF] shadow-[0_0_8px_1px_#5B86FF]" />
      {children}
    </span>
  );
}

/** A rounded panel on the page: clear glass, or a quieter one for product shots. */
export function Frame({ id, children, className, label, dark = false }: { id?: string; children: ReactNode; className?: string; label?: string; dark?: boolean }) {
  return (
    <section id={id} aria-label={label} className="scroll-mt-24 px-2 pt-4 md:px-3 md:pt-5">
      <div
        className={cx(
          "relative mx-auto max-w-[1180px] overflow-hidden rounded-[24px] md:rounded-[32px]",
          dark ? "crate-night text-white" : "border crate-pane",
          className,
        )}
      >
        <div className="relative">{children}</div>
      </div>
    </section>
  );
}

/** Section heading: a tag, a question people really have, Crate's answer in blue (`dim`), and a short note on the right. */
export function Head({ tag, title, dim, side, as: H = "h2", dark = false, className }: { tag: string; title: ReactNode; dim?: ReactNode; side?: ReactNode; as?: "h1" | "h2"; dark?: boolean; className?: string }) {
  return (
    <div className={cx("grid gap-6 px-6 pb-10 pt-12 md:grid-cols-[1.25fr_1fr] md:items-end md:px-12 md:pb-12 md:pt-16", className)}>
      <div>
        <Tag dark={dark}>{tag}</Tag>
        <H className={cx("mt-5 text-balance text-[clamp(30px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em]", dark ? "text-white" : INK)}>
          {title}
          {dim ? <span className="site-ink"> {dim}</span> : null}
        </H>
      </div>
      {side ? <p className={cx("max-w-[42ch] text-[16px] leading-relaxed md:justify-self-end", dark ? "text-white/55" : INK2)}>{side}</p> : null}
    </div>
  );
}

export function Btn({ href, children, tone = "dark", className, arrow = true }: { href: string; children: ReactNode; tone?: "dark" | "ghost" | "light"; className?: string; arrow?: boolean }) {
  const tones = {
    dark: "bg-white text-[#0A0A0A] hover:bg-white/85",
    ghost: "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]",
    light: "bg-white text-[#0A0A0A] hover:bg-white/90",
  };
  const external = href.startsWith("http");
  const cls = cx("group/btn inline-flex h-11 items-center gap-2 rounded-[12px] px-5 text-[15px] font-medium outline-none transition-colors focus-visible:shadow-focus", tones[tone], className);
  const body = (
    <>
      {children}
      {arrow ? <ArrowRight size={15} aria-hidden className="transition-transform duration-300" /> : null}
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {body}
    </Link>
  );
}

/** A website page: a heading in the site's style, then panels. */
export function SitePageLight({ tag, title, dim, lead, action, picture, children }: { tag: string; title: ReactNode; dim?: ReactNode; lead?: ReactNode; /** Under the lead: what to do on this page. */ action?: ReactNode; /** Beside the heading on wide screens, under it on phones. */ picture?: ReactNode; children: ReactNode }) {
  return (
    <main id="main" className="relative pb-4">
      <div className="site-head pointer-events-none absolute inset-x-0 -top-[110px] h-[620px]" aria-hidden />
      <div className={cx("relative mx-auto max-w-[1180px] px-5 pb-10 pt-16 md:px-8 md:pt-24", picture ? "grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:items-center" : null)}>
        <div className="min-w-0">
        <span className="inline-block">
          <Tag>{tag}</Tag>
        </span>
        <h1 className={`mt-5 max-w-[20ch] text-balance font-medium leading-[1.04] tracking-[-0.042em] ${picture ? "text-[clamp(36px,4.4vw,54px)]" : "text-[clamp(38px,5.4vw,64px)]"} ${INK}`}>
          {title}
          {dim ? <span className="site-ink"> {dim}</span> : null}
        </h1>
        {lead ? (
          <p className={`mt-5 max-w-[58ch] text-[clamp(17px,1.5vw,19px)] leading-[1.5] ${INK2}`}>
            {lead}
          </p>
        ) : null}
        {action ? <div className="mt-8">{action}</div> : null}
        </div>
        {picture}
      </div>
      <div className="site-rise relative">{children}</div>
    </main>
  );
}
