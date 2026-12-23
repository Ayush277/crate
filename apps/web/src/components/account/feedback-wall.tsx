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
 * picture. Nothing is made up: until a few people have written, it only invites them to.
 */
const SHOW_FROM = 3;

export function FeedbackWall() {
  if (!accountsEnabled) return null;
  return <Wall />;
}

function Wall() {
  const { rows, summary, error } = useFeedback({ limit: 30 });
  const me = useSiteMe();
  const ready = !!me?.avatar_url && !!me.display_name.trim();
  if (error || !rows || !summary) return null;
  const link = (
    <Link href={ready ? "/app/account/?feedback=1" : me ? "/app/account/" : "/login/"} className="inline-flex h-11 items-center rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-white/85">
      {ready ? "Give feedback" : me ? "Add a picture to give feedback" : "Sign in to give feedback"}
    </Link>
  );
  if (summary.count < SHOW_FROM)
    return (
      <section id="feedback" aria-labelledby="feedback-title" className="px-5 py-10 md:px-8">
        <div className="crate-pane mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-6 rounded-[24px] border p-7 md:p-9">
          <div className="min-w-0">
            <h2 id="feedback-title" className="text-[clamp(24px,2.6vw,32px)] font-semibold leading-[1.1] tracking-[-0.03em] text-white">
              Using Crate? Tell us how it goes.
            </h2>
            <p className="mt-2 max-w-[52ch] text-[16px] text-white/70">Stars and a line or two is plenty. Reviews appear here with the name and picture of the person who wrote them.</p>
          </div>
          {link}
        </div>
      </section>
    );
  const comments = rows.filter((r) => r.comment.trim()).slice(0, 9);
  const likes = FEATURES.map((f) => ({ ...f, n: summary.features[f.id] ?? 0 })).sort((a, b) => b.n - a.n);
  const top = Math.max(1, ...likes.map((l) => l.n));
  return (
    <section id="feedback" aria-labelledby="feedback-title" className="px-2 md:px-3">
      <div className="mx-auto max-w-[1180px] px-5 py-20 md:px-8">
        <div className="grid gap-10 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h2 id="feedback-title" className="text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance text-white">
              What people say
            </h2>
            {summary.count ? (
              <p className="mt-4 text-[16px] text-white/70">
                <span className="text-[40px] font-semibold tracking-[-0.03em] text-white">{summary.average.toFixed(1)}</span>
                <Stars n={Math.round(summary.average)} size={18} className="ml-2 align-[2px] text-white" />
                <br />
                from {summary.count} {summary.count === 1 ? "person" : "people"} signed in with a profile
              </p>
            ) : (
              <p className="mt-4 max-w-[36ch] text-[16px] text-white/70">No feedback yet. Be the first: it takes about ten seconds.</p>
            )}
            <div className="mt-6">{link}</div>
            {summary.count ? (
              <ul aria-label="Features people like" className="mt-8 grid gap-2">
                {likes.map((l) => (
                  <li key={l.id} className="grid grid-cols-[130px_1fr_32px] items-center gap-3 text-[13px] text-white/75">
                    <span>{l.label}</span>
                    <span aria-hidden className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                      <span className="block h-full rounded-full bg-white" style={{ width: `${(l.n / top) * 100}%` }} />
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
                <li key={r.id} className="rounded-[16px] border crate-pane p-5">
                  <Stars n={r.stars} className="text-white" />
                  <p className="mt-2 whitespace-pre-line break-words text-[15px] leading-[1.5] text-white/85">{r.comment}</p>
                  <div className="mt-4 flex items-center gap-3">
                    <Avatar name={r.author?.display_name ?? "?"} url={r.author?.avatar_url} size={36} />
                    <span className="min-w-0 text-[13px]">
                      <span className="block truncate font-medium text-white">{r.author?.display_name}</span>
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
