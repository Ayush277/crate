"use client";

import { cx } from "@crate/ui";
import { Star } from "lucide-react";
import { useEffect, useState } from "react";
import { GitHubMark } from "@/components/creator-card";

export const REPO = "Ayush277/crate";
export const REPO_URL = `https://github.com/${REPO}`;

let cached: number | null = null;

/** A small number says less than none, so the count waits until there are this many. */
const SHOW_FROM = 25;

/** The repository's star count from GitHub's public API, or null while unknown (it's never made up). */
export function useStars(): number | null {
  const [stars, setStars] = useState<number | null>(cached);
  useEffect(() => {
    if (cached !== null) return;
    let live = true;
    fetch(`https://api.github.com/repos/${REPO}`, { headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? (r.json() as Promise<{ stargazers_count?: unknown }>) : null))
      .then((j) => {
        if (live && j && typeof j.stargazers_count === "number") setStars((cached = j.stargazers_count));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return stars;
}

/**
 * "Star Crate on GitHub". Starring happens on GitHub, signed in to GitHub, so this opens the
 * repository; Crate can't star it for anyone and doesn't pretend to know whether they did.
 */
export function StarRepo({ className, compact = false, dark = false, label = "Star Crate on GitHub" }: { className?: string; compact?: boolean; dark?: boolean; label?: string }) {
  const stars = useStars();
  const [clicked, setClicked] = useState(false);
  return (
    <a
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => setClicked(true)}
      className={cx(
        "group/star inline-flex items-center gap-2 rounded-md border text-sm font-medium outline-none transition-colors focus-visible:shadow-focus",
        compact ? "h-8 px-2.5" : "h-10 px-3.5",
        dark ? "border-white/15 bg-white/5 text-white hover:bg-white/10" : "border-line bg-raised text-ink hover:bg-hover",
        className,
      )}
    >
      <GitHubMark className="size-4" />
      <span>{clicked ? "Thanks!" : label}</span>
      <span className={cx("inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-mono text-xs", dark ? "bg-white/10" : "bg-sunken text-ink-2")}>
        <Star size={12} aria-hidden className={cx("transition-transform duration-300", clicked ? "fill-[#F5A524] text-[#F5A524]" : "")} />
        {stars !== null && stars >= SHOW_FROM ? stars.toLocaleString() : null}
      </span>
    </a>
  );
}
