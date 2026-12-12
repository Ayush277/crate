"use client";

import { Check, Lock, MessageSquareHeart, Star, UserRound } from "lucide-react";
import Link from "next/link";
import { StarRepo } from "@/components/account/star-repo";
import { GUEST_FILE_LIMIT } from "@/lib/account/guest";

/** The website's "Free with an account" section: guest vs signed up, and the profile. Shown only when accounts exist. */
export function AccountSection() {
  return (
    <section data-reveal id="account" aria-labelledby="account-title" className="px-2 md:px-3">
      <div className="crate-panel relative overflow-hidden rounded-[28px] bg-[#0B0B0C] text-white md:rounded-[44px]">
        <div aria-hidden className="absolute right-[-200px] top-[-160px] h-[420px] w-[700px] rounded-[50%] bg-[radial-gradient(closest-side,#2747D955,transparent)]" />
        <div className="relative mx-auto grid max-w-[1180px] gap-12 px-5 py-24 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:px-8">
          <div>
            <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-[#8FA3FF]">Free account</p>
            <h2 id="account-title" className="mt-3 text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance">
              Try two files. Sign up free for everything.
            </h2>
            <p className="mt-4 max-w-[46ch] text-[16px] leading-[1.5] text-white/60">
              One Google button makes your account. Your files still stay on your device: an account adds your profile, the tools and your feedback, never uploads.
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[16px] border border-white/10 bg-white/[0.03] p-5">
                <p className="flex items-center gap-2 text-[14px] font-semibold">
                  <Lock size={14} aria-hidden /> Without an account
                </p>
                <ul className="mt-3 grid gap-1.5 text-[13px] text-white/60">
                  <li>Open {GUEST_FILE_LIMIT} files, view and edit them</li>
                  <li>Everything stays on this device</li>
                </ul>
              </div>
              <div className="rounded-[16px] border border-[#2747D9] bg-[#2747D9]/15 p-5 shadow-[0_0_0_4px_rgb(39_71_217/0.15)]">
                <p className="flex items-center gap-2 text-[14px] font-semibold">
                  <Check size={14} aria-hidden /> With a free account
                </p>
                <ul className="mt-3 grid gap-1.5 text-[13px] text-white/75">
                  <li>Every file, every studio</li>
                  <li>Live editing, short links, PDF tools</li>
                  <li>Convert, Ask and Extract, Team</li>
                  <li>Your profile and feedback</li>
                </ul>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/app/account/" data-magnet="0.25" className="crate-shine inline-flex h-11 items-center rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-white/90">
                Sign up free with Google
              </Link>
              <StarRepo dark />
            </div>
          </div>

          {/* A profile card, the way it appears beside feedback and live cursors. */}
          <div aria-hidden className="relative mx-auto w-full max-w-[420px] self-center">
            <div data-tilt="6" className="rounded-[22px] border border-white/10 bg-[#141416] p-6 shadow-[0_30px_80px_rgb(0_0_0/0.5)]">
              <div className="h-20 rounded-[14px] bg-[linear-gradient(120deg,#2747D9,#7a5af8_55%,#F5A524)]" />
              <div className="-mt-10 flex items-end gap-4 px-2">
                <span className="relative grid size-20 place-items-center">
                  <span className="crate-ring absolute inset-0 rounded-full bg-[conic-gradient(#2747D9,#F5A524,#3FCF8E,#2747D9)]" />
                  <span className="relative grid size-[72px] place-items-center rounded-full bg-[#141416] text-[24px] font-semibold">
                    <UserRound size={30} />
                  </span>
                </span>
                <span className="mb-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/70">GIFs welcome</span>
              </div>
              <p className="mt-4 px-2 text-[18px] font-semibold">Asha Rao</p>
              <p className="px-2 text-[13px] text-white/55">Product designer at Northwind Studio</p>
              <div className="mt-5 rounded-[14px] border border-white/10 bg-white/[0.03] p-4">
                <p className="flex items-center gap-1 text-[#F5A524]">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Star key={i} size={14} fill="currentColor" className="crate-enter" style={{ animationDelay: `${300 + i * 120}ms` }} />
                  ))}
                </p>
                <p className="mt-2 text-[13px] leading-[1.45] text-white/75">Search found a receipt inside a scanned PDF. Lovely.</p>
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-white/45">
                  <MessageSquareHeart size={12} /> Feedback in about ten seconds
                </p>
              </div>
            </div>
            <p className="mt-3 text-center text-[11px] text-white/35">An example profile.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
