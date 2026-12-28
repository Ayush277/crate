"use client";

import { Button, Dialog } from "@crate/ui";
import { Check, Download } from "lucide-react";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { GUEST_TABS, GUEST_UPLOADS, lockedPhrase, type LockedFeature } from "@/lib/account/guest";
import { hrefParam } from "@/lib/places";
import { CrateScene } from "@/components/crate-scene";
import { useAccount } from "./account-context";
import { GoogleMark } from "./google-mark";
import { StarRepo } from "./star-repo";

const PERKS = [
  "All your files, and up to 20 tabs open",
  "Edit your files, make new ones and sort them into folders",
  "Templates, all the tools, the Planner and the Graph",
  "Live editing, share links, PDF tools, converting, Ask and Extract",
];

/** What the box says at the top. The two limits say what's full and how to free a place. */
function words(feature: LockedFeature): { title: string; note: string } {
  if (feature === "tabs") return { title: `Your ${GUEST_TABS} free tabs are open`, note: "Close one to open something else, or sign up free with Google for more." };
  if (feature === "uploads") return { title: `You can add ${GUEST_UPLOADS} files for free`, note: "Move one to the Trash to add another, or sign up free with Google for all of them." };
  return { title: `A free account unlocks ${lockedPhrase(feature)}`, note: "Sign up free with Google to use all of Crate. Your files stay on this device either way." };
}

/** Shown when a guest reaches something that needs an account. Signing up is free. */
export function SignUpPrompt({ feature, onDone }: { feature: LockedFeature; onDone?: () => void }) {
  const { signIn } = useAccount();
  const { title, note } = words(feature);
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
          <p className="text-lg font-semibold tracking-[-0.015em]">{title}</p>
          <p className="mx-auto mt-1 max-w-[40ch] text-sm text-white/80">{note}</p>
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

/** `wanted` is the page that found no free tab. A file can still be downloaded from here. */
export default function SignUpWall({ feature, wanted, onClose }: { feature: LockedFeature; wanted?: string | null; onClose: () => void }) {
  const { snapshot, download } = useLibrary();
  const id = wanted ? hrefParam(wanted, "id") : null;
  const file = id ? snapshot.files.find((f) => f.id === id) : undefined;
  return (
    <Dialog open solid onOpenChange={(o) => !o && onClose()} title="Sign up to keep going">
      {file ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-sm text-ink-2">{file.name}</span>
          <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
            Download
          </Button>
        </div>
      ) : null}
      <SignUpPrompt feature={feature} onDone={onClose} />
    </Dialog>
  );
}
