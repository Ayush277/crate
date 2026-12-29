"use client";

import { useCallback } from "react";
import { useAccount } from "@/components/account/account-context";
import { useShell } from "@/components/shell/shell-context";
import type { Ready } from "@/lib/ai/ready";
import { jobSoon } from "@/lib/ai/soon";
import { fileHref } from "@/lib/places";
import { toolHref } from "@/lib/tools/list";

/** Starts a ready job on a file from anywhere: its page opens with the chat beside it, already at work. */
export function useJob() {
  const { navigate, setPrefs } = useShell();
  const { requireAccount } = useAccount();
  return useCallback(
    (id: string, job: Ready) => {
      if (!requireAccount("ask")) return;
      if (job.tool) return navigate(`${toolHref(job.tool)}&f=${encodeURIComponent(id)}`);
      jobSoon(id, job);
      setPrefs({ assistant: true, inspector: false });
      navigate(fileHref(id));
    },
    [navigate, requireAccount, setPrefs],
  );
}
