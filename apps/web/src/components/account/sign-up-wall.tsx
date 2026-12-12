"use client";

import { Button, Dialog } from "@crate/ui";
import { Check, Lock } from "lucide-react";
import { useState } from "react";
import { GUEST_FILE_LIMIT, LOCKED, type LockedFeature } from "@/lib/account/guest";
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
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-selected text-accent">
          <Lock size={18} aria-hidden />
        </span>
        <div>
          <p className="text-md font-semibold text-ink">{feature === "files" ? `Guests can open ${GUEST_FILE_LIMIT} files` : `${LOCKED[feature]} needs a free account`}</p>
          <p className="mt-0.5 text-sm text-ink-2">Sign up free with Google to use all of Crate. Your files stay on this device either way.</p>
        </div>
      </div>
      <ul className="grid gap-1.5 text-sm text-ink-2">
        {PERKS.map((p, i) => (
          <li key={p} className="crate-enter flex items-center gap-2" style={{ animationDelay: `${80 + i * 60}ms` }}>
            <Check size={14} className="text-accent" aria-hidden />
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
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Sign up to keep going">
      <SignUpPrompt feature={feature} onDone={onClose} />
    </Dialog>
  );
}
