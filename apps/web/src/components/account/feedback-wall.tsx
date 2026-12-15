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
    <section data-reveal id="feedback" aria-labelledby="feedback-title" className="px-2 md:px-3">
      <div className="mx-auto max-w-[1180px] px-5 py-20 md:px-8">
        <div className="grid gap-10 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h2 id="feedback-title" className="text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance text-[#0A0A0A]">
              What people say
            </h2>
            {summary.count ? (
              <p className="mt-4 text-[16px] text-[#525252]">
                <span className="text-[40px] font-semibold tracking-[-0.03em] text-[#0A0A0A]">{summary.average.toFixed(1)}</span>
                <Stars n={Math.round(summary.average)} size={18} className="ml-2 align-[2px] text-[#0A0A0A]" />
                <br />
                from {summary.count} {summary.count === 1 ? "person" : "people"} signed in with a profile
              </p>
            ) : (
              <p className="mt-4 max-w-[36ch] text-[16px] text-[#525252]">No feedback yet. Be the first: it takes about ten seconds.</p>
            )}
            <Link href={ready ? "/app/account/?feedback=1" : me ? "/app/account/" : "/login/"} className="mt-6 inline-flex h-11 items-center rounded-[12px] bg-[#0A0A0A] px-5 text-[15px] font-medium text-white hover:bg-[#262626]">
              {ready ? "Give feedback" : me ? "Add a picture to give feedback" : "Sign in to give feedback"}
            </Link>
            {summary.count ? (
              <ul aria-label="Features people like" className="mt-8 grid gap-2">
                {likes.map((l) => (
                  <li key={l.id} className="grid grid-cols-[130px_1fr_32px] items-center gap-3 text-[13px] text-[#404040]">
                    <span>{l.label}</span>
                    <span aria-hidden className="h-2 overflow-hidden rounded-full bg-black/[0.06]">
                      <span className="block h-full rounded-full bg-[#2747D9]" style={{ width: `${(l.n / top) * 100}%` }} />
                    </span>
                    <span className="text-right tabular-nums text-[#737373]">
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
                <li key={r.id} className="rounded-[16px] border border-black/[0.07] bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
                  <Stars n={r.stars} className="text-[#0A0A0A]" />
                  <p className="mt-2 whitespace-pre-line break-words text-[15px] leading-[1.5] text-[#262626]">{r.comment}</p>
                  <div className="mt-4 flex items-center gap-3">
                    <Avatar name={r.author?.display_name ?? "?"} url={r.author?.avatar_url} size={36} />
                    <span className="min-w-0 text-[13px]">
                      <span className="block truncate font-medium text-[#0A0A0A]">{r.author?.display_name}</span>
                      {r.author?.role || r.author?.organization ? <span className="block truncate text-[#737373]">{[r.author.role, r.author.organization].filter(Boolean).join(" at ")}</span> : null}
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
