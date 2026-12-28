"use client";

import { Button, Dialog } from "@crate/ui";
import { Check } from "lucide-react";
import { useState } from "react";
import { GUEST_FILE_LIMIT, lockedPhrase, type LockedFeature } from "@/lib/account/guest";
import { CrateScene } from "@/components/crate-scene";
import { useAccount } from "./account-context";
import { GoogleMark } from "./google-mark";
import { StarRepo } from "./star-repo";

const PERKS = [
  "Every file you have, not just three",
  "New documents, sheets, slides and notes, and every template",
  "All the tools, the Planner and the Graph",
  "Live editing, share links, PDF tools, converting, Ask and Extract",
];

/** Shown when a guest reaches something that needs an account. Signing up is free. */
export function SignUpPrompt({ feature, onDone }: { feature: LockedFeature; onDone?: () => void }) {
  const { signIn } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start signing up.");
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <div className="relative -mx-1 overflow-hidden rounded-xl bg-[#2747D9] px-5 pb-5 pt-4 text-center text-white">
        <CrateScene size={84} onBlue />
        <div className="relative mt-4">
          <p className="text-lg font-semibold tracking-[-0.015em]">{feature === "files" ? `You've opened your ${GUEST_FILE_LIMIT} free files` : `A free account unlocks ${lockedPhrase(feature)}`}</p>
          <p className="mx-auto mt-1 max-w-[40ch] text-sm text-white/80">Sign up free with Google to use all of Crate. Your files stay on this device either way.</p>
        </div>
      </div>
      <ul className="grid gap-1.5 text-sm text-ink-2">
        {PERKS.map((p, i) => (
          <li key={p} className="flex items-center gap-2" style={{ animationDelay: `${80 + i * 60}ms` }}>
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent/12 text-accent">
              <Check size={12} strokeWidth={2.6} aria-hidden />
            </span>
            {p}
          </li>
        ))}
      </ul>
      <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => void go()} icon={<GoogleMark />}>
        {busy ? "Opening Google…" : "Sign up free with Google"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
        <span className="text-xs text-ink-3">While you&apos;re here, a star helps Crate grow.</span>
        <StarRepo compact />
      </div>
      {onDone ? (
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onDone}>
            Not now
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export default function SignUpWall({ feature, onClose }: { feature: LockedFeature; onClose: () => void }) {
  return (
    <Dialog open solid onOpenChange={(o) => !o && onClose()} title="Sign up to keep going">
      <SignUpPrompt feature={feature} onDone={onClose} />
    </Dialog>
  );
}
