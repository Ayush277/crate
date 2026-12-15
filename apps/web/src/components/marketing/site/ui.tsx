import { cx } from "@crate/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { accountsEnabled } from "@/lib/account/config";

/**
 * Building blocks of Crate's website: a dark page drawn inside thin frame lines, small mono tags,
 * two-column section heads whose second half fades, and plain buttons.
 */

/** Where "Open Crate" goes: the sign-in page (which sends signed-in people to their profile), or straight into the app on copies without accounts. */
export const OPEN_HREF = accountsEnabled ? "/login/" : "/app/";

export const BLUE = "#2747D9";

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 rounded-[6px] border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/70", className)}>
      <i aria-hidden className="size-1.5 rounded-[1px] bg-[#4A66F0] shadow-[0_0_8px_#4A66F0]" />
      {children}
    </span>
  );
}

/** A full-width band; its content sits in the centred column whose side lines run down the page. */
export function Frame({ id, children, className, label }: { id?: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <section id={id} aria-label={label} className="scroll-mt-24 border-b border-white/[0.07]">
      <div className={cx("relative mx-auto max-w-[1240px] border-x border-white/[0.07]", className)}>{children}</div>
    </section>
  );
}

/** Section heading: a tag, a title whose last words are dimmed, and a short note on the right. */
export function Head({ tag, title, dim, side, as: H = "h2", className }: { tag: string; title: ReactNode; dim?: ReactNode; side?: ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <div data-reveal className={cx("grid gap-6 px-6 pb-14 pt-20 md:grid-cols-[1.25fr_1fr] md:items-end md:px-12 md:pt-28", className)}>
      <div>
        <Tag>{tag}</Tag>
        <H className="mt-6 text-balance text-[clamp(32px,4.2vw,52px)] font-medium leading-[1.04] tracking-[-0.035em] text-white">
          {title}
          {dim ? <span className="text-white/40"> {dim}</span> : null}
        </H>
      </div>
      {side ? <p className="max-w-[40ch] text-[17px] leading-relaxed text-white/55 md:justify-self-end">{side}</p> : null}
    </div>
  );
}

export function Btn({ href, children, tone = "light", className, arrow = true }: { href: string; children: ReactNode; tone?: "light" | "ghost" | "blue"; className?: string; arrow?: boolean }) {
  const tones = {
    light: "bg-white text-[#0B0C0E] hover:bg-[#E9ECF5]",
    ghost: "border border-white/12 bg-white/[0.05] text-white hover:bg-white/[0.1]",
    blue: "bg-[#2747D9] text-white shadow-[0_8px_30px_-8px_rgb(39_71_217/0.9)] hover:bg-[#3657F0]",
  };
  const external = href.startsWith("http");
  const cls = cx("group/btn inline-flex h-11 items-center gap-2 rounded-[8px] px-5 text-[14.5px] font-medium outline-none transition-colors focus-visible:shadow-focus", tones[tone], className);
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

/** A plain website page in the framed style: a heading band, then the content. */
export function SitePageDark({ tag, title, dim, lead, children }: { tag: string; title: ReactNode; dim?: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <main id="main">
      <Frame>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(60%_80%_at_50%_0%,rgb(39_71_217/0.28),transparent_70%)]" />
        <Head as="h1" tag={tag} title={title} dim={dim} side={lead} className="relative" />
      </Frame>
      {children}
    </main>
  );
}

/** A misty range of hills in Crate blue, drawn in SVG, slowly drifting. Sits behind the hero. */
export function Scenery({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cx("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#0B0D14_0%,#121A33_38%,#1B2550_58%,#0C0D10_100%)]" />
      <div className="absolute left-1/2 top-[-18%] h-[70%] w-[90%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(120_140_255/0.35),transparent)] blur-2xl" />
      <svg className="absolute inset-x-0 bottom-0 h-[78%] w-full" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="cs-h1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3B4F9C" stopOpacity="0.55" />
            <stop offset="1" stopColor="#0C0D10" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="cs-h2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#24305E" />
            <stop offset="1" stopColor="#0C0D10" />
          </linearGradient>
          <linearGradient id="cs-h3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#151A2E" />
            <stop offset="0.7" stopColor="#0C0D10" />
          </linearGradient>
        </defs>
        <path className="cs-mist-2" fill="url(#cs-h1)" d="M-80 300 C 120 210, 220 250, 360 190 S 620 120, 760 200 S 1000 260, 1150 170 S 1400 150, 1540 230 V600 H-80Z" />
        <ellipse className="cs-mist" cx="520" cy="330" rx="520" ry="46" fill="#AFC0FF" opacity="0.12" filter="blur(18px)" />
        <path fill="url(#cs-h2)" d="M-80 390 C 140 300, 260 360, 420 300 S 700 250, 860 330 S 1120 380, 1260 300 S 1460 290, 1540 340 V600 H-80Z" />
        <ellipse className="cs-mist-2" cx="1000" cy="420" rx="620" ry="50" fill="#AFC0FF" opacity="0.1" filter="blur(22px)" />
        <path fill="url(#cs-h3)" d="M-80 470 C 160 410, 320 450, 520 420 S 860 400, 1040 450 S 1320 470, 1540 430 V600 H-80Z" />
      </svg>
      <div className="cs-grain absolute inset-0 opacity-[0.08] mix-blend-overlay" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-[#0C0D10]" />
    </div>
  );
}
