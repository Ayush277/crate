"use client";

import { splitName } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { extractable } from "@/lib/search/extract";
import { stampOf } from "@/lib/search/index-db";
import { nameable, suggestName } from "@/lib/naming/names";
import { doneNaming, onNaming, waitingNames } from "@/lib/naming/queue";
import { useShell } from "./shell-context";

const NONE: ReadonlyMap<string, string> = new Map();

/** Gives files just added as “94856.xlsx” a name from the words in them, once those have been read. */
export function AutoName() {
  const waiting = useSyncExternalStore(onNaming, waitingNames, () => NONE);
  const { snapshot, renameMany } = useLibrary();
  const { entries } = useTextIndex();
  const { prefs } = useShell();
  const toast = useToast();
  const busy = useRef(false);
  const said = useRef<{ list: { id: string; from: string; to: string }[]; timer: number }>({ list: [], timer: 0 });
  const on = prefs.autoName && prefs.readText;

  useEffect(() => {
    if (!waiting.size || busy.current) return;
    if (!on) return doneNaming([...waiting.keys()]);
    const byId = new Map(snapshot.files.map((f) => [f.id, f]));
    const over: string[] = [];
    const names: { id: string; name: string }[] = [];
    for (const [id, name] of waiting) {
      const file = byId.get(id);
      // Renamed by hand or thrown away meanwhile, or of a kind with no words to read.
      if (!file || file.name !== name || file.trashedAt !== null || !nameable(file.formatId) || !extractable(file)) {
        over.push(id);
        continue;
      }
      const entry = entries.get(id);
      if (!entry || entry.stamp !== stampOf(file)) continue;
      over.push(id);
      const idea = entry.error ? null : suggestName(file, entry.pages, entry.ocrPages);
      const { ext } = splitName(name);
      if (idea?.sure) names.push({ id, name: ext ? `${idea.base}.${ext}` : idea.base });
    }
    if (!names.length) return doneNaming(over);

    /** One message for files that were added together. */
    const tell = () => {
      const list = said.current.list;
      said.current = { list: [], timer: 0 };
      if (!list.length) return;
      toast.show({
        message: list.length === 1 ? `“${list[0]!.from}” is now “${list[0]!.to}”, from what's inside it.` : `${list.length} files got names from what's inside them.`,
        action: { label: "Undo", onClick: () => void renameMany(list.map((l) => ({ id: l.id, name: l.from }))) },
        duration: 10_000,
      });
    };
    busy.current = true;
    void renameMany(names)
      .then((done) => {
        said.current.list.push(...done);
        window.clearTimeout(said.current.timer);
        said.current.timer = window.setTimeout(tell, 1500);
      })
      .finally(() => {
        busy.current = false;
        doneNaming(over);
      });
  }, [waiting, on, snapshot.files, entries, renameMany, toast]);

  return null;
}
