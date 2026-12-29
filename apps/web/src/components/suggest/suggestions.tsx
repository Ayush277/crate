"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, Dialog, useToast } from "@crate/ui";
import { ListChecks, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ChangeList } from "@/components/ai/change-list";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { applyOffer, type Offer } from "@/lib/ai/assistant";
import type { Changes } from "@/lib/ai/chats";
import type { Reading } from "@/lib/ai/reading";
import { boardWith, cardRows, isSuggestion, offerOf, readSuggestion, rowsOf, type Suggestion } from "@/lib/ai/suggestion";
import { flushFile, reloadFile } from "@/lib/editing/bus";
import { describeError } from "@/lib/library/import";
import { liveFor } from "@/lib/live/rooms";
import { say } from "@/lib/notices";
import { fileHref } from "@/lib/places";
import { askSpot } from "@/lib/spot";
import { makeStore } from "@/lib/store";

interface Waiting {
  /** The small file it came in. */
  record: FileRecord;
  s: Suggestion;
}
const waiting = makeStore<Waiting[]>([]);

/** Reads what Claude Code or Codex left, and says so in the bell. Nothing is changed here. */
export function SuggestionsHost() {
  const { snapshot, status, getBytes } = useLibrary();
  const known = useRef(new Map<string, Suggestion | null>());
  const files = snapshot.files;
  useEffect(() => {
    if (status.state !== "ready") return;
    const mine = files.filter(isSuggestion);
    if (!mine.length && !waiting.get().length) return;
    let gone = false;
    void (async () => {
      const out: Waiting[] = [];
      for (const record of mine) {
        if (!known.current.has(record.id)) {
          const s = readSuggestion((await (await getBytes(record).catch(() => null))?.text()) ?? "");
          known.current.set(record.id, s);
          const target = s && files.find((f) => f.id === s.fileId && f.trashedAt === null);
          const n = s ? (s.cards?.length ?? s.changes?.length ?? 0) : 0;
          if (s && target) say({ id: `suggestion:${record.id}`, tone: "soon", about: "files", title: `${s.from} suggests ${n} ${s.cards ? (n === 1 ? "card" : "cards") : n === 1 ? "change" : "changes"} for “${target.name}”`, ...(s.why ? { note: s.why } : {}), href: fileHref(target.id) }, [record.id]);
        }
        const s = known.current.get(record.id);
        if (s) out.push({ record, s });
      }
      if (!gone) waiting.set(out);
    })();
    return () => {
      gone = true;
    };
  }, [files, status.state, getBytes]);
  return null;
}

/** On a file with suggestions waiting: how many, and a way to look them over. */
export function FileSuggestions({ file }: { file: FileRecord }) {
  const all = waiting.use().filter((w) => w.s.fileId === file.id);
  const [open, setOpen] = useState(false);
  if (!all.length && !open) return null;
  return (
    <>
      <Button size="sm" variant="primary" icon={<ListChecks size={13} aria-hidden />} className="shadow-2" onClick={() => setOpen(true)}>
        {all.length === 1 ? `${all[0]!.s.from} suggests a change` : `${all.length} suggestions`}
      </Button>
      {open ? (
        <Dialog open onOpenChange={setOpen} title="Suggested changes" description="Nothing in your file changes until you press Accept. The old version is kept." width={560} readable>
          <div className="space-y-5">
            {all.length ? all.map((w) => <One key={w.record.id} w={w} file={file} onClose={() => setOpen(false)} />) : <p className="text-sm text-ink-2">That&apos;s all of them.</p>}
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

function One({ w, file, onClose }: { w: Waiting; file: FileRecord; onClose: () => void }) {
  const { getBytes, saveContent, checkpoint, createFile, deleteForever, snapshot } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const read = useReadings();
  const [state, setState] = useState<{ changes: Changes; offer: Offer | null; reading: Reading | null } | null>(null);
  const base = { file: { id: file.id, name: file.name } };
  useEffect(() => {
    let gone = false;
    const put = (changes: Partial<Changes> & Pick<Changes, "state">, offer: Offer | null = null, reading: Reading | null = null) => !gone && setState({ changes: { file: { id: file.id, name: file.name }, rows: [], ...changes }, offer, reading });
    void (async () => {
      if (w.s.cards) return put({ state: "open", rows: cardRows(w.s) });
      const r = await read(file.id);
      const offer = offerOf(w.s, r);
      const rows = rowsOf(w.s, r);
      if ("problem" in offer || "problem" in rows) return put({ state: "problem", problem: "problem" in offer ? offer.problem : "problem" in rows ? rows.problem : "" });
      put({ state: "open", rows, ...(file.modifiedAt !== w.s.modifiedAt ? { problem: "The file has changed since this was written. Look closely, or ask for it again." } : {}) }, offer, r);
    })().catch((e: unknown) => put({ state: "problem", problem: describeError(e) }));
    return () => {
      gone = true;
    };
    // Worked out once for each suggestion: accepting it changes the file, which mustn't start it over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w.record.id]);

  const drop = () => deleteForever([{ type: "file", file: w.record }]);
  const refuse = () => void Promise.resolve(drop()).catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" }));
  const accept = async (picked: ReadonlySet<number>) => {
    if (!state) return;
    const set = (c: Partial<Changes>) => setState((x) => x && { ...x, changes: { ...x.changes, ...c } });
    set({ state: "saving", problem: undefined });
    try {
      if (liveFor(file.id)) throw new Error("This file is being edited together right now. Stop the live session first.");
      await flushFile(file.id);
      const now = snapshot.files.find((f) => f.id === file.id) ?? file;
      const blob = await getBytes(now);
      if (!blob) throw new Error("The file isn't in Crate any more.");
      const old = new Blob([await blob.arrayBuffer()], { type: blob.type });
      const next = w.s.cards ? new Blob([boardWith(await old.text(), w.s, picked)], { type: old.type }) : await applyOffer(state.offer!, picked, state.reading!, old);
      if (state.offer?.copy) {
        const made = await createFile(`${file.name.replace(/\.[^.]+$/, "")}.xlsx`, file.folderId, next);
        await drop();
        onClose();
        return navigate(fileHref(made.id));
      }
      await checkpoint(now, old, `Before ${w.s.from}: ${w.s.why || "changes"}`.slice(0, 100), "ai");
      await saveContent(now, next, now.modifiedAt);
      window.setTimeout(() => reloadFile(file.id));
      await drop();
      toast.show({ message: w.s.cards ? "The new cards are at the right of your board." : "Accepted. The version before it is in Details, under Versions." });
      onClose();
    } catch (e) {
      set({ state: "open", problem: describeError(e) });
    }
  };
  return (
    <section>
      <p className="mb-2 text-sm text-ink">
        <span className="font-medium">{w.s.from}</span>
        {w.s.why ? `: ${w.s.why}` : ""}
      </p>
      {state ? (
        <ChangeList
          changes={{ ...base, ...state.changes }}
          onAccept={(p) => void accept(p)}
          onRefuse={refuse}
          onUndo={() => undefined}
          canUndo={false}
          onOpen={(id) => navigate(fileHref(id))}
          onGo={(s) => {
            onClose();
            askSpot(file.id, s);
          }}
        />
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
          <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Looking…
        </p>
      )}
      {state?.changes.state === "problem" ? (
        <Button size="sm" className="mt-2" onClick={refuse}>
          Remove it
        </Button>
      ) : null}
    </section>
  );
}
