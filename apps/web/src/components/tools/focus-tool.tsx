"use client";

import type { FileRecord } from "@crate/file-core";
import { getFormat } from "@crate/file-core";
import { Button, cx, FileTypeIcon, Segmented } from "@crate/ui";
import { FolderSearch, Play } from "lucide-react";
import { useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { FOCUS_TIMES } from "@/components/shell/focus-timer";
import { useShell } from "@/components/shell/shell-context";
import { clearFocusLog, focusLog, howLong, startFocus } from "@/lib/focus";
import { glyphExt } from "@/lib/library/glyph";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { panel } from "./common";

const value = (m: number | null) => String(m ?? "none");

/** Choose a file and a time; everything else goes away until you're done. */
export default function FocusTool() {
  const { snapshot } = useLibrary();
  const { navigate } = useShell();
  const [minutes, setMinutes] = useState<number | null>(25);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [log, setLog] = useState(focusLog);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => snapshot.files.filter((f) => fileActive(fm, f)), [snapshot.files, fm]);
  const recent = useMemo(() => [...files].sort((a, b) => Math.max(b.openedAt ?? 0, b.modifiedAt) - Math.max(a.openedAt ?? 0, a.modifiedAt)), [files]);
  const file = files.find((f) => f.id === chosen) ?? recent[0];
  const top = recent.slice(0, 6);
  const shown = file && !top.includes(file) ? [file, ...top.slice(0, 5)] : top;
  const begin = (f: FileRecord) => {
    startFocus(f, minutes);
    navigate(fileHref(f.id));
  };

  if (!file) return <p className="text-sm text-ink-2">Add a file to Crate first, then come back to focus on it.</p>;
  return (
    <div className="grid max-w-[960px] gap-4 lg:grid-cols-[1fr_320px]">
      <section className={panel}>
        <h2 className="text-sm font-semibold text-ink">What are you working on?</h2>
        <div role="radiogroup" aria-label="File" className="mt-3 grid gap-2 sm:grid-cols-2">
          {shown.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={f.id === file.id}
              onClick={() => setChosen(f.id)}
              className={cx("flex h-12 min-w-0 items-center gap-2.5 rounded-md border px-3 text-left outline-none transition-colors focus-visible:shadow-focus", f.id === file.id ? "border-accent bg-accent/12" : "border-line-subtle hover:bg-hover")}
            >
              <FileTypeIcon ext={glyphExt(f.name, f.formatId)} family={getFormat(f.formatId).family} size={24} />
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{f.name}</span>
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" className="mt-2" icon={<FolderSearch size={14} aria-hidden />} onClick={() => setPicking(true)}>
          Another file…
        </Button>
        <h2 className="mb-2 mt-4 text-sm font-semibold text-ink">For how long?</h2>
        <Segmented label="Time" value={value(minutes)} onValueChange={(v) => setMinutes(v === "none" ? null : Number(v))} options={FOCUS_TIMES.map((t) => ({ value: value(t.minutes), label: t.label }))} className="max-w-full overflow-x-auto" />
        <div className="mt-5">
          <Button variant="primary" size="lg" icon={<Play size={15} aria-hidden />} onClick={() => begin(file)}>
            Start
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink-2">Only the file stays on screen, with a small timer. Press Esc or Finish to leave.</p>
      </section>
      <section className={panel} aria-label="Before">
        <h2 className="text-sm font-semibold text-ink">Before</h2>
        {log.length ? (
          <>
            <ul className="mt-2 divide-y divide-line-subtle">
              {log
                .slice(-8)
                .reverse()
                .map((x) => (
                  <li key={x.at} className="flex items-baseline gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{x.name}</span>
                    <span className="shrink-0 text-xs text-ink-2">{new Date(x.at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
                    <span className="w-16 shrink-0 text-right text-xs font-medium tabular-nums text-ink">{howLong(x.seconds)}</span>
                  </li>
                ))}
            </ul>
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              onClick={() => {
                clearFocusLog();
                setLog([]);
              }}
            >
              Clear the list
            </Button>
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-2">Times of a minute or more are listed here, on this device only.</p>
        )}
      </section>
      {picking ? <PickFiles title="Focus on a file" onClose={() => setPicking(false)} onPick={(list) => list[0] && setChosen(list[0].id)} /> : null}
    </div>
  );
}
