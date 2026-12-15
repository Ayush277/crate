import { cx } from "@crate/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { accountsEnabled } from "@/lib/account/config";

/**
 * Building blocks for Crate's website pages, in the site's light look: warm paper background,
 * white rounded panels, black buttons, Crate blue for accents, and dark panels for product shots.
 */

/** Where "Open Crate" goes: the sign-in page (which sends signed-in people to their profile), or straight into the app on copies without accounts. */
export const OPEN_HREF = accountsEnabled ? "/login/" : "/app/";

export const INK = "text-[#0A0A0A]";
export const INK2 = "text-[#525252]";

export function Tag({ children, dark = false, className }: { children: ReactNode; dark?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[12px] font-medium", dark ? "border-white/10 bg-white/[0.06] text-white/70" : "border-black/[0.08] bg-white text-[#525252]", className)}>
      <i aria-hidden className="size-1.5 rounded-full bg-[#2747D9]" />
      {children}
    </span>
  );
}

/** A rounded panel on the page: white by default, or the site's dark panel for product shots. */
export function Frame({ id, children, className, label, dark = false }: { id?: string; children: ReactNode; className?: string; label?: string; dark?: boolean }) {
  return (
    <section id={id} aria-label={label} className="scroll-mt-24 px-2 pt-4 md:px-3 md:pt-5">
      <div
        className={cx(
          "relative mx-auto max-w-[1180px] overflow-hidden rounded-[24px] md:rounded-[32px]",
          dark ? "crate-panel bg-[#0B0B0C] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]" : "border border-black/[0.06] bg-white shadow-[0_1px_0_rgb(0_0_0/0.03),0_20px_60px_rgb(0_0_0/0.04)]",
          className,
        )}
      >
        {dark ? <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[min(1000px,120%)] -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-[radial-gradient(closest-side,#3B5BFF4D,transparent)]" /> : null}
        <div className="relative">{children}</div>
      </div>
    </section>
  );
}

/** Section heading: a tag, a title whose last words are quieter, and a short note on the right. */
export function Head({ tag, title, dim, side, as: H = "h2", dark = false, className }: { tag: string; title: ReactNode; dim?: ReactNode; side?: ReactNode; as?: "h1" | "h2"; dark?: boolean; className?: string }) {
  return (
    <div data-reveal className={cx("grid gap-6 px-6 pb-10 pt-12 md:grid-cols-[1.25fr_1fr] md:items-end md:px-12 md:pb-12 md:pt-16", className)}>
      <div>
        <Tag dark={dark}>{tag}</Tag>
        <H className={cx("mt-5 text-balance text-[clamp(30px,4vw,48px)] font-semibold leading-[1.04] tracking-[-0.035em]", dark ? "text-white" : INK)}>
          {title}
          {dim ? <span className={dark ? "text-white/40" : "text-[#A3A3A3]"}> {dim}</span> : null}
        </H>
      </div>
      {side ? <p className={cx("max-w-[42ch] text-[16px] leading-relaxed md:justify-self-end", dark ? "text-white/55" : INK2)}>{side}</p> : null}
    </div>
  );
}

export function Btn({ href, children, tone = "dark", className, arrow = true }: { href: string; children: ReactNode; tone?: "dark" | "ghost" | "light"; className?: string; arrow?: boolean }) {
  const tones = {
    dark: "bg-[#0A0A0A] text-white shadow-[0_6px_16px_rgb(0_0_0/0.18)] hover:bg-[#262626]",
    ghost: "border border-black/10 bg-white text-[#0A0A0A] hover:bg-[#FAFAFA]",
    light: "bg-white text-[#0A0A0A] hover:bg-white/90",
  };
  const external = href.startsWith("http");
  const cls = cx("group/btn inline-flex h-11 items-center gap-2 rounded-[12px] px-5 text-[15px] font-medium outline-none transition-colors focus-visible:shadow-focus", tones[tone], className);
  const body = (
    <>
      {children}
      {arrow ? <ArrowRight size={15} aria-hidden className="transition-transform duration-300 group-hover/btn:translate-x-0.5" /> : null}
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
export function SitePageLight({ tag, title, dim, lead, children }: { tag: string; title: ReactNode; dim?: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <main id="main" className="relative pb-4">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px] overflow-hidden" aria-hidden>
        <div className="absolute inset-0 [background-image:linear-gradient(#0000000d_1px,transparent_1px),linear-gradient(90deg,#0000000d_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,#000_20%,transparent_75%)]" />
      </div>
      <div className="relative mx-auto max-w-[1180px] px-5 pb-10 pt-16 md:px-8 md:pt-24">
        <span className="crate-enter inline-block">
          <Tag>{tag}</Tag>
        </span>
        <h1 className={`crate-enter mt-5 max-w-[20ch] text-balance text-[clamp(38px,5.4vw,64px)] font-semibold leading-[1.02] tracking-[-0.045em] ${INK}`} style={{ animationDelay: "70ms" }}>
          {title}
          {dim ? <span className="text-[#A3A3A3]"> {dim}</span> : null}
        </h1>
        {lead ? (
          <p className={`crate-enter mt-5 max-w-[58ch] text-[clamp(17px,1.5vw,19px)] leading-[1.5] ${INK2}`} style={{ animationDelay: "140ms" }}>
            {lead}
          </p>
        ) : null}
      </div>
      <div className="relative">{children}</div>
    </main>
  );
}
