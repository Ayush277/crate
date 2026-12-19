"use client";

import { Button, cx, Kbd } from "@crate/ui";
import { Check, DatabaseBackup, FolderHeart, Search, Upload, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useBackup } from "@/components/backup/backup-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { onChecklist, readChecklist, updateChecklist } from "@/lib/onboarding";
import { SAMPLE_WORD } from "@/lib/sample";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useSample } from "./sample";

/** Three first steps on Home: add a file, search inside it, back up. Gone once done or put away. */
export function FirstSteps() {
  const { setOverlay, mac } = useShell();
  const ui = useLibraryUI();
  const sample = useSample();
  const backup = useBackup();
  const [list, setList] = useState<{ searched: boolean; hidden: boolean } | null>(null);
  useEffect(() => {
    setList(readChecklist()); // eslint-disable-line react-hooks/set-state-in-effect -- saved in this browser
    return onChecklist(() => setList(readChecklist()));
  }, []);

  const added = sample.own > 0;
  const backed = backup.last !== null;
  const done = [added, !!list?.searched, backed].filter(Boolean).length;
  const hasSample = sample.ids.size > 0;
  if (!list || ((list.hidden || done === 3) && !hasSample)) return null;
  // Finished, but the sample is still around: only offer to clear it away.
  if (list.hidden || done === 3)
    return (
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-line-subtle bg-surface px-4 py-2.5 text-sm text-ink-2">
        <FolderHeart size={16} aria-hidden className="text-accent" />
        <span className="flex-1">The sample workspace is still in your library.</span>
        <Button size="sm" variant="ghost" onClick={() => void sample.remove()}>
          Remove samples
        </Button>
      </div>
    );

  return (
    <section aria-labelledby="steps-heading" className="crate-enter mb-6 overflow-hidden rounded-xl border border-line-subtle bg-raised shadow-1">
      <div className="flex items-center gap-3 px-4 pb-3 pt-4 md:px-5">
        <h3 id="steps-heading" className="text-md font-semibold text-ink">
          Three first steps
        </h3>
        <span className="text-xs tabular-nums text-ink-3">{done} of 3 done</span>
        <span aria-hidden className="h-1 max-w-32 flex-1 overflow-hidden rounded-full bg-sunken">
          <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(done / 3) * 100}%` }} />
        </span>
        <button type="button" aria-label="Hide first steps" onClick={() => updateChecklist({ hidden: true })} className="ml-auto grid size-7 place-items-center rounded-full text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
          <X size={14} aria-hidden />
        </button>
      </div>
      <ol className="grid border-t border-line-subtle md:grid-cols-3 md:divide-x md:divide-line-subtle max-md:divide-y max-md:divide-line-subtle">
        <Step
          done={added}
          icon={<Upload size={16} aria-hidden />}
          title="Add a file"
          note={hasSample ? "Add one of your own, or keep exploring the sample." : "A PDF, Word, Excel or PowerPoint file, a photo or a note. It stays on this device."}
        >
          <Button size="sm" variant={added ? "secondary" : "primary"} onClick={() => ui.openAdd()}>
            Add files
          </Button>
          <Button size="sm" variant="ghost" disabled={sample.busy} onClick={() => void sample.open()}>
            {hasSample ? "Open the sample" : sample.busy ? "Making it…" : "Try a sample"}
          </Button>
        </Step>
        <Step
          done={list.searched}
          icon={<Search size={16} aria-hidden />}
          title="Search inside it"
          note={hasSample ? `Type “${SAMPLE_WORD}”. Crate finds it inside the spreadsheet and the PDF.` : "Type any word you remember from a file, not only its name. Excel and PDF work too."}
        >
          <Button size="sm" variant={added && !list.searched ? "primary" : "secondary"} onClick={() => setOverlay("palette")}>
            Search <Kbd keys={shortcutKeys(getShortcut("palette"), mac)} className="ml-1" />
          </Button>
        </Step>
        <Step done={backed} icon={<DatabaseBackup size={16} aria-hidden />} title="Back up" note="One ZIP with every file in its folders. Keep it somewhere other than this device.">
          <Button size="sm" variant={added && list.searched && !backed ? "primary" : "secondary"} disabled={!!backup.busy || (!added && !hasSample)} onClick={() => void backup.backUp()}>
            Back up now
          </Button>
        </Step>
      </ol>
    </section>
  );
}

function Step({ done, icon, title, note, children }: { done: boolean; icon: ReactNode; title: string; note: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 p-4 md:p-5">
      <div className="flex items-center gap-2.5">
        <span className={cx("grid size-7 shrink-0 place-items-center rounded-full transition-colors", done ? "bg-ok/15 text-ok" : "bg-accent/12 text-accent")}>{done ? <Check size={15} aria-hidden /> : icon}</span>
        <h4 className={cx("text-sm font-semibold", done ? "text-ink-2" : "text-ink")}>
          {title}
          {done ? <span className="ml-1.5 text-xs font-normal text-ink-3">Done</span> : null}
        </h4>
      </div>
      <p className="text-sm text-ink-2">{note}</p>
      <div className="mt-auto flex flex-wrap gap-2 pt-1">{children}</div>
    </li>
  );
}
