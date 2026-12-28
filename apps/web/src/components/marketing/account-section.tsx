"use client";

import { Check, MessageSquareHeart, UserRound } from "lucide-react";
import Link from "next/link";
import { StarRepo } from "@/components/account/star-repo";

/** The website's "Free account" section: what the account unlocks, and the profile. */
export function AccountSection() {
  return (
    <section id="account" aria-labelledby="account-title" className="px-2 md:px-3">
      <div className="relative overflow-hidden rounded-[28px] crate-night text-white md:rounded-[44px]">
        <div className="relative mx-auto grid max-w-[1180px] gap-12 px-5 py-24 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:px-8">
          <div>
            <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-white/60">Free account</p>
            <h2 id="account-title" className="mt-3 text-[clamp(32px,4vw,48px)] font-medium leading-[1.04] tracking-[-0.042em] text-balance">
              Tired of signing up just to try something? <span className="site-ink">Read three files first.</span>
            </h2>
            <p className="mt-4 max-w-[46ch] text-[16px] leading-[1.5] text-white/60">
              They need no account. When you want to edit, make something new or open more, one Google button makes a free one and unlocks everything else. Your files still stay on your device: the account adds your profile, every tool and your feedback, and never uploads a file.
            </p>
            <div className="mt-8 grid max-w-[420px] gap-3">
              <div className="rounded-[16px] border border-[#8FB0FF]/40 bg-[#3357F0]/20 p-5">
                <p className="flex items-center gap-2 text-[14px] font-semibold">
                  <Check size={14} aria-hidden /> Your free account
                </p>
                <ul className="mt-3 grid gap-1.5 text-[13px] text-white/75">
                  <li>Every file, and editing in every studio</li>
                  <li>New files and folders</li>
                  <li>Live editing, share links, PDF tools</li>
                  <li>Convert, Ask and Extract, Team</li>
                  <li>Your profile and feedback</li>
                </ul>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup/" className="inline-flex h-11 items-center rounded-[12px] bg-white px-5 text-[15px] font-medium text-[#0A0A0A] hover:bg-white/90">
                Continue with Google
              </Link>
              <StarRepo dark />
            </div>
          </div>

          {/* A profile card, the way it appears beside feedback and live cursors. */}
          <div aria-hidden className="relative mx-auto w-full max-w-[420px] self-center">
            <div className="rounded-[22px] crate-smoke border p-6 shadow-[0_30px_80px_rgb(0_0_0/0.5)]">
              <div className="h-20 rounded-[14px] bg-[linear-gradient(100deg,#1B3BF0,#5C8DFF_60%,#CFE0FF)]" />
              <div className="-mt-10 flex items-end gap-4 px-2">
                <span className="relative grid size-20 place-items-center">
                  <span className="absolute inset-0 rounded-full bg-white" />
                  <span className="relative grid size-[72px] place-items-center rounded-full bg-[#141416] text-[24px] font-semibold">
                    <UserRound size={30} />
                  </span>
                </span>
                <span className="mb-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/70">GIFs welcome</span>
              </div>
              <p className="mt-4 px-2 text-[18px] font-semibold">Asha Rao</p>
              <p className="px-2 text-[13px] text-white/55">Product designer at Northwind Studio</p>
              <p className="mt-5 flex items-center gap-2 rounded-[14px] border border-white/10 bg-white/[0.03] p-4 text-[13px] text-white/75">
                <MessageSquareHeart size={14} className="shrink-0" /> Your name and picture appear beside your cursor when you edit together, and on feedback you leave.
              </p>
            </div>
            <p className="mt-3 text-center text-[11px] text-white/55">An example profile.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
