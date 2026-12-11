import { CodeXml, CupSoda, Globe, Mail } from "lucide-react";
import type { ReactNode, SVGProps } from "react";
import { creator, socials, type SocialId } from "@/lib/creator";

/** Small brand marks drawn here (Lucide has none), each a plain link to the creator's profile. */
function GitHubMark(p: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden {...p}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}
function LinkedInMark(p: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden {...p}>
      <path d="M13.6 0H2.4A2.4 2.4 0 0 0 0 2.4v11.2A2.4 2.4 0 0 0 2.4 16h11.2a2.4 2.4 0 0 0 2.4-2.4V2.4A2.4 2.4 0 0 0 13.6 0ZM4.9 13.3H2.6V6.1h2.3v7.2ZM3.7 5.1a1.3 1.3 0 1 1 0-2.7 1.3 1.3 0 0 1 0 2.7Zm9.6 8.2H11V9.8c0-.8 0-1.9-1.2-1.9s-1.3.9-1.3 1.8v3.6H6.2V6.1h2.2v1h.1c.3-.6 1.1-1.2 2.2-1.2 2.4 0 2.8 1.6 2.8 3.6v3.8Z" />
    </svg>
  );
}
function InstagramMark(p: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden {...p}>
      <rect x="1.5" y="1.5" width="13" height="13" rx="3.75" />
      <circle cx="8" cy="8" r="3" />
      <circle cx="11.9" cy="4.1" r=".6" fill="currentColor" stroke="none" />
    </svg>
  );
}

const ICONS: Record<SocialId, (cls: string) => ReactNode> = {
  github: (c) => <GitHubMark className={c} />,
  portfolio: (c) => <Globe className={c} aria-hidden />,
  linkedin: (c) => <LinkedInMark className={c} />,
  instagram: (c) => <InstagramMark className={c} />,
  leetcode: (c) => <CodeXml className={c} aria-hidden />,
  email: (c) => <Mail className={c} aria-hidden />,
};

/** The creator's social links as a row of small round icons. */
export function SocialIcons({ tone = "app", size = "md", className }: { tone?: "app" | "dark" | "light"; size?: "sm" | "md"; className?: string }) {
  const box = size === "sm" ? "size-6" : "size-8";
  const icon = size === "sm" ? "size-3.5" : "size-4";
  return (
    <ul className={`flex flex-wrap gap-1 ${className ?? ""}`} aria-label={`${creator.name}'s links`}>
      {socials.map((s) => (
        <li key={s.id}>
          <a
            href={s.href}
            {...(s.id === "email" ? {} : { target: "_blank", rel: "noopener noreferrer me" })}
            aria-label={s.label}
            title={s.label}
            data-magnet="0.35"
            className={`grid ${box} place-items-center rounded-full outline-none transition-colors focus-visible:shadow-focus ${
              tone === "dark"
                ? "border border-white/10 text-white/70 hover:border-white/30 hover:bg-white/10 hover:text-white"
                : tone === "light"
                  ? "border border-black/10 bg-white/60 text-[#404040] hover:border-black/25 hover:bg-white hover:text-black"
                  : "border border-line text-ink-2 hover:border-line-strong hover:bg-hover hover:text-ink"
            }`}
          >
            {ICONS[s.id](icon)}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Made by" card with the creator's GitHub avatar and id, every social link and, once there's a
 * tip page, a "Buy me a tea" button. The avatar is a copy saved in the site, so showing it makes no
 * request to GitHub.
 */
export function CreatorCard({ tone = "app" }: { tone?: "app" | "dark" }) {
  const dark = tone === "dark";
  return (
    <div className={dark ? "flex flex-wrap items-center gap-4" : "flex flex-wrap items-center gap-4 rounded-lg border border-line-subtle bg-app p-4"}>
      <a href={creator.github} target="_blank" rel="noopener noreferrer" className="group relative shrink-0 rounded-full outline-none focus-visible:shadow-focus" aria-label={`${creator.name} on GitHub (@${creator.handle})`}>
        <img src="/creator/ayush277.jpg" alt="" width={48} height={48} className={`size-12 rounded-full object-cover ring-2 transition-transform duration-300 group-hover:scale-105 group-hover:rotate-[-4deg] ${dark ? "ring-white/15" : "ring-line"}`} />
        <span className={`absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full ${dark ? "bg-white text-black" : "bg-ink text-surface"}`}>
          <GitHubMark className="size-3" />
        </span>
      </a>
      <div className="min-w-0">
        <p className={dark ? "text-[13px] text-white/50" : "text-xs text-ink-3"}>Made by</p>
        <p className={dark ? "text-[15px] font-semibold text-white" : "text-sm font-semibold text-ink"}>
          {creator.name}{" "}
          <a href={creator.github} target="_blank" rel="noopener noreferrer" className={dark ? "font-mono text-[12px] font-normal text-white/55 hover:text-white" : "font-mono text-xs font-normal text-ink-3 hover:text-ink"}>
            @{creator.handle}
          </a>
        </p>
        <SocialIcons tone={tone} className="mt-1.5" />
      </div>
      {creator.tea ? (
        <a
          href={creator.tea}
          target="_blank"
          rel="noopener noreferrer"
          className={`group ml-auto inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium outline-none transition-all hover:-translate-y-0.5 focus-visible:shadow-focus ${dark ? "bg-[#F5C451] text-black hover:bg-[#FFD36B]" : "bg-[#F5C451] text-black hover:bg-[#FFD36B]"}`}
        >
          <CupSoda size={16} aria-hidden className="transition-transform group-hover:rotate-[-12deg]" />
          Buy me a tea
        </a>
      ) : null}
    </div>
  );
}
