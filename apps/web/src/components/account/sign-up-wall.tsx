"use client";

import { Button, Dialog } from "@crate/ui";
import { Check } from "lucide-react";
import { useState } from "react";
import { GUEST_FILE_LIMIT, LOCKED, type LockedFeature } from "@/lib/account/guest";
import { CrateScene } from "@/components/crate-scene";
import { useAccount } from "./account-context";
import { GoogleMark } from "./google-mark";
import { StarRepo } from "./star-repo";

const PERKS = [
  "Open every file, in every studio",
  "Live editing on documents, sheets, PDFs and code",
  "Short share links, PDF tools, convert, Ask and Extract",
  "A profile with your picture (GIFs too) and feedback",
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
    <div className="crate-enter space-y-5">
      <div className="relative -mx-1 overflow-hidden rounded-[18px] bg-[radial-gradient(120%_110%_at_50%_0%,#4D6BFF_0%,#2747D9_55%,#1A2FA0_100%)] px-5 pb-5 pt-4 text-center text-white">
        <div aria-hidden className="absolute inset-0 [background-image:linear-gradient(#ffffff14_1px,transparent_1px),linear-gradient(90deg,#ffffff14_1px,transparent_1px)] [background-size:36px_36px] [mask-image:radial-gradient(ellipse_70%_80%_at_50%_30%,#000,transparent)]" />
        <CrateScene size={84} onBlue />
        <div className="relative mt-4">
          <p className="text-[17px] font-semibold tracking-[-0.015em]">{feature === "files" ? `Guests can open ${GUEST_FILE_LIMIT} files` : `${LOCKED[feature]} needs a free account`}</p>
          <p className="mx-auto mt-1 max-w-[40ch] text-sm text-white/80">Sign up free with Google to use all of Crate. Your files stay on this device either way.</p>
        </div>
      </div>
      <ul className="grid gap-1.5 text-sm text-ink-2">
        {PERKS.map((p, i) => (
          <li key={p} className="crate-enter flex items-center gap-2" style={{ animationDelay: `${80 + i * 60}ms` }}>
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
