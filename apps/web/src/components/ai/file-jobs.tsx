"use client";

import type { FileRecord } from "@crate/file-core";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@crate/ui";
import { ChevronDown, EyeOff } from "lucide-react";
import { useShell } from "@/components/shell/shell-context";
import { FIRST, readyFor } from "@/lib/ai/ready";
import { useT } from "@/lib/i18n";
import { JobIcon } from "./job-icon";
import { useJob } from "./use-job";

const pill = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink-2 outline-none transition-colors hover:bg-hover hover:text-ink focus-visible:shadow-focus";

/** The jobs that suit the open file, on one quiet line above it: the three wanted most, then the rest. */
export function FileJobs({ file }: { file: FileRecord }) {
  const t = useT();
  const { setPrefs } = useShell();
  const start = useJob();
  const jobs = readyFor(file);
  return (
    <div role="toolbar" aria-label={t("Jobs for this file")} className="flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto border-t border-line-subtle px-2 [scrollbar-width:none] md:px-3">
      {jobs.slice(0, FIRST).map((r) => (
        <button key={r.label} type="button" title={r.note ? t(r.note) : undefined} onClick={() => start(file.id, r)} className={pill}>
          <JobIcon job={r} size={14} className="text-ink-3" />
          {t(r.label)}
        </button>
      ))}
      <Menu>
        <MenuTrigger asChild>
          <button type="button" className={pill}>
            {t("More jobs")}
            <ChevronDown size={12} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent align="start" label={t("More jobs")}>
          {jobs.slice(FIRST).map((r) => (
            <MenuItem key={r.label} icon={<JobIcon job={r} size={14} />} onSelect={() => start(file.id, r)}>
              {t(r.label)}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem icon={<EyeOff size={14} aria-hidden />} onSelect={() => setPrefs({ fileJobs: false })}>
            {t("Hide this line")}
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
