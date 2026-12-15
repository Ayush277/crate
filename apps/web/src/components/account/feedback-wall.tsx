"use client";

import Link from "next/link";
import { accountsEnabled } from "@/lib/account/config";
import { FEATURES } from "@/lib/account/feedback";
import { Avatar } from "./avatar";
import { Stars } from "./feedback-list";
import { useFeedback } from "./use-feedback";
import { useSiteMe } from "./site-account";

/**
 * The website's feedback section: real numbers and comments from signed-in people with a profile
 * picture. Nothing is shown until there is a service to read from, and nothing is made up.
 */
export function FeedbackWall() {
  if (!accountsEnabled) return null;
  return <Wall />;
}

function Wall() {
  const { rows, summary, error } = useFeedback({ limit: 30 });
  const me = useSiteMe();
  const ready = !!me?.avatar_url && !!me.display_name.trim();
  if (error || !rows || !summary) return null;
  const comments = rows.filter((r) => r.comment.trim()).slice(0, 9);
  const likes = FEATURES.map((f) => ({ ...f, n: summary.features[f.id] ?? 0 })).sort((a, b) => b.n - a.n);
  const top = Math.max(1, ...likes.map((l) => l.n));
  return (
    <section data-reveal id="feedback" aria-labelledby="feedback-title" className="border-b border-white/[0.07]">
      <div className="mx-auto max-w-[1240px] border-x border-white/[0.07] px-6 py-20 md:px-12 md:py-28">
        <div className="grid gap-10 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h2 id="feedback-title" className="text-[clamp(32px,4.2vw,52px)] font-medium leading-[1.04] tracking-[-0.035em] text-balance text-white">
              What people say <span className="text-white/40">about Crate.</span>
            </h2>
            {summary.count ? (
              <p className="mt-4 text-[16px] text-white/50">
                <span className="text-[40px] font-medium tracking-[-0.03em] text-white">{summary.average.toFixed(1)}</span>
                <Stars n={Math.round(summary.average)} size={18} className="ml-2 align-[2px] text-white" />
                <br />
                from {summary.count} {summary.count === 1 ? "person" : "people"} signed in with a profile
              </p>
            ) : (
              <p className="mt-4 max-w-[36ch] text-[16px] text-white/50">No feedback yet. Be the first: it takes about ten seconds.</p>
            )}
            <Link href={ready ? "/app/account/?feedback=1" : me ? "/app/account/" : "/login/"} className="mt-6 inline-flex h-11 items-center rounded-[8px] bg-white px-5 text-[14.5px] font-medium text-[#0B0C0E] hover:bg-[#E9ECF5]">
              {ready ? "Give feedback" : me ? "Add a picture to give feedback" : "Sign in to give feedback"}
            </Link>
            {summary.count ? (
              <ul aria-label="Features people like" className="mt-8 grid gap-2">
                {likes.map((l) => (
                  <li key={l.id} className="grid grid-cols-[130px_1fr_32px] items-center gap-3 text-[13px] text-white/60">
                    <span>{l.label}</span>
                    <span aria-hidden className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
                      <span className="block h-full rounded-full bg-[#2747D9]" style={{ width: `${(l.n / top) * 100}%` }} />
                    </span>
                    <span className="text-right tabular-nums text-white/40">
                      {l.n}
                      <span className="sr-only"> {l.n === 1 ? "person likes" : "people like"} this</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {comments.length ? (
            <ul className="grid content-start gap-3 sm:grid-cols-2">
              {comments.map((r) => (
                <li key={r.id} className="rounded-[12px] border border-white/[0.08] bg-white/[0.03] p-5">
                  <Stars n={r.stars} className="text-[#9DB0FF]" />
                  <p className="mt-2 whitespace-pre-line break-words text-[15px] leading-[1.5] text-white/80">{r.comment}</p>
                  <div className="mt-4 flex items-center gap-3">
                    <Avatar name={r.author?.display_name ?? "?"} url={r.author?.avatar_url} size={36} />
                    <span className="min-w-0 text-[13px]">
                      <span className="block truncate font-medium text-white">{r.author?.display_name}</span>
                      {r.author?.role || r.author?.organization ? <span className="block truncate text-white/45">{[r.author.role, r.author.organization].filter(Boolean).join(" at ")}</span> : null}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
