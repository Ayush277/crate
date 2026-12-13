"use client";

import { Button, useToast } from "@crate/ui";
import { Download, ShieldCheck, ShieldAlert, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ACTION_LABELS, clearActivity, readActivity, verifyChain, type AuditEntry, type Verdict } from "@/lib/library/audit";
import { downloadBlob } from "@/lib/download";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });

/** Settings → Storage: the activity log, with Verify, Export and Clear. */
export function ActivityLog() {
  const toast = useToast();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [limit, setLimit] = useState(50);
  const [stamp, setStamp] = useState(0);

  useEffect(() => {
    let live = true;
    void readActivity().then((e) => live && setEntries(e));
    return () => {
      live = false;
    };
  }, [stamp]);

  const verify = async () => setVerdict(await verifyChain(await readActivity()));
  const exportLog = async () => {
    const all = await readActivity();
    downloadBlob(`Crate activity ${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify({ format: "crate-activity", version: 1, algorithm: "SHA-256 over JSON [seq, at, action, target, detail, prev]", entries: all }, null, 2)], { type: "application/json" }));
  };
  const clear = async () => {
    await clearActivity();
    setVerdict(null);
    setStamp((s) => s + 1);
    toast.show({ message: "Activity log cleared. A note that it was cleared is kept." });
  };
  const shown = (entries ?? []).slice(-limit).reverse();

  return (
    <div className="mt-6 border-t border-line-subtle pt-5">
      <h4 className="text-sm font-semibold text-ink">Activity log</h4>
      <p className="mt-1 max-w-prose text-xs text-ink-2">
        What happened to your files on this device: deletions, restores, moves, AI skill edits, macros and the access you give interactive blocks. Names only, never contents. Each entry is chained to the one before it with a SHA-256 hash, so Verify shows if an entry was changed or removed. It can&apos;t stop someone with full access to this browser rewriting the whole log.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<ShieldCheck size={14} aria-hidden />} onClick={() => void verify()}>
          Verify
        </Button>
        <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />} onClick={() => void exportLog()} disabled={!entries?.length}>
          Export
        </Button>
        <Button size="sm" variant="ghost" icon={<Trash2 size={14} aria-hidden />} onClick={() => void clear()} disabled={!entries?.length}>
          Clear
        </Button>
        {verdict ? (
          verdict.ok ? (
            <span role="status" className="flex items-center gap-1 text-xs text-ok">
              <ShieldCheck size={13} aria-hidden /> All {verdict.count} entries check out.
            </span>
          ) : (
            <span role="status" className="flex items-center gap-1 text-xs text-danger">
              <ShieldAlert size={13} aria-hidden /> {verdict.reason}
            </span>
          )
        ) : null}
      </div>
      {entries === null ? (
        <p className="mt-3 text-xs text-ink-3">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="mt-3 text-xs text-ink-3">Nothing yet.</p>
      ) : (
        <>
          <ol className="mt-3 max-h-80 divide-y divide-line-subtle overflow-auto rounded-md border border-line-subtle text-xs">
            {shown.map((e) => (
              <li key={e.seq} className="flex gap-3 px-3 py-1.5">
                <span className="w-10 shrink-0 font-mono text-ink-3">#{e.seq}</span>
                <span className="w-40 shrink-0 text-ink-3">{when.format(e.at)}</span>
                <span className="min-w-0 flex-1 text-ink">
                  {ACTION_LABELS[e.action] ?? e.action}
                  {e.target ? <span className="text-ink-2"> · {e.target}</span> : null}
                  {e.detail ? <span className="text-ink-3"> · {e.detail}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          {entries.length > limit ? (
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setLimit((l) => l + 200)}>
              Show older ({entries.length - limit} more)
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
