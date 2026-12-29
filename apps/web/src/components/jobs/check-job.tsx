"use client";

import { ClipboardCheck } from "lucide-react";
import { useCallback, useEffect } from "react";
import { useAccount } from "@/components/account/account-context";
import { readableByAi } from "@/lib/ai/readable";
import { useShell } from "@/components/shell/shell-context";
import { CHECK } from "@/lib/ai/ready";
import { jobSoon } from "@/lib/ai/soon";
import { fileHref } from "@/lib/places";
import { AiNote, DropFiles, useStartFiles } from "./parts";

/** Chooses the file; the checking itself happens beside it, so every problem can be pressed. */
export default function CheckJob() {
  const { navigate, setPrefs } = useShell();
  const { requireAccount } = useAccount();
  const start = useStartFiles();
  const open = useCallback(
    (id: string) => {
      if (!requireAccount("ask")) return;
      jobSoon(id, CHECK);
      setPrefs({ assistant: true, inspector: false });
      navigate(fileHref(id));
    },
    [navigate, requireAccount, setPrefs],
  );
  const first = start[0]?.id;
  useEffect(() => {
    if (!first) return;
    const t = window.setTimeout(() => open(first), 0);
    return () => window.clearTimeout(t);
  }, [first, open]);
  return (
    <div className="space-y-5">
      <DropFiles title="Which file are you about to send?" note="Word, Excel, PowerPoint, PDF or a photo. Crate checks sums, dates, blanks, names, GST and PAN numbers, and what's hidden inside. Press a problem to go to it." accept={(f) => f.formatId !== "canvas" && readableByAi(f)} icon={<ClipboardCheck size={22} aria-hidden />} action="Choose a file" onFiles={([f]) => f && open(f.id)} />
      <AiNote without="Crate does its own checks without AI." />
    </div>
  );
}
