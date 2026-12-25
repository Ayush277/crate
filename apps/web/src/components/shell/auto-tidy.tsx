"use client";

import { splitName } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useLibrary, type Tidied } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { nameable, suggestName } from "@/lib/naming/names";
import { doneTidying, onTidying, waitingFiles, type Waiting } from "@/lib/naming/queue";
import { say } from "@/lib/notices";
import { fileHref, folderHref } from "@/lib/places";
import { extractable } from "@/lib/search/extract";
import { stampOf } from "@/lib/search/index-db";
import { readChoices, sortIdea } from "@/lib/sorting/sort";
import { useShell } from "./shell-context";

const NONE: ReadonlyMap<string, Waiting> = new Map();
interface Plan {
  id: string;
  name?: string;
  folderId?: string;
  make?: string;
}

/**
 * Looks after files just added, once their words have been read: one called “94856.xlsx” gets a name
 * from what's inside it, and one put nowhere in particular goes into the folder it belongs in.
 */
export function AutoTidy() {
  const waiting = useSyncExternalStore(onTidying, waitingFiles, () => NONE);
  const lib = useLibrary();
  const { snapshot } = lib;
  const { entries } = useTextIndex();
  const { prefs } = useShell();
  const toast = useToast();
  const busy = useRef(false);
  const live = useRef(lib);
  useEffect(() => {
    live.current = lib;
  });
  const said = useRef<{ list: Tidied[]; made: string[]; timer: number }>({ list: [], made: [], timer: 0 });
  const naming = prefs.autoName && prefs.readText;
  const sorting = prefs.autoSort;

  useEffect(() => {
    if (!waiting.size || busy.current) return;
    const byId = new Map(snapshot.files.map((f) => [f.id, f]));
    const choices = readChoices();
    const over: string[] = [];
    const plans: Plan[] = [];
    for (const [id, w] of waiting) {
      const file = byId.get(id);
      const rename = w.rename && naming;
      // Moved by hand meanwhile: it's where it should be.
      const sort = w.sort && sorting && file?.folderId === null;
      // Renamed by hand or thrown away meanwhile, or of a kind Crate leaves alone.
      if (!file || file.name !== w.name || file.trashedAt !== null || !nameable(file.formatId) || (!rename && !sort)) {
        over.push(id);
        continue;
      }
      const entry = entries.get(id);
      const read = entry && entry.stamp === stampOf(file) ? entry : null;
      if (!read && prefs.readText && extractable(file)) continue;
      over.push(id);
      const pages = read && !read.error ? read.pages : [];
      const plan: Plan = { id };
      const idea = rename ? suggestName(file, pages, read?.ocrPages) : null;
      const { ext } = splitName(file.name);
      if (idea?.sure) plan.name = ext ? `${idea.base}.${ext}` : idea.base;
      const place = sort ? sortIdea(file, pages, read?.ocrPages ?? 0, snapshot.folders, choices) : null;
      if (place?.folderId) plan.folderId = place.folderId;
      else if (place?.make) plan.make = place.make;
      if (plan.name || plan.folderId || plan.make) plans.push(plan);
    }
    if (!plans.length) return doneTidying(over);

    const undo = async (list: Tidied[], made: string[]) => {
      await live.current.tidyMany(list.map((l) => ({ id: l.id, name: l.from, folderId: l.fromFolder })));
      await live.current.dropEmptyFolders(made).catch(() => undefined);
    };
    /** One message for files that were added together. */
    const tell = () => {
      const { list, made } = said.current;
      said.current = { list: [], made: [], timer: 0 };
      if (!list.length) return;
      const moved = list.filter((l) => l.fromFolder !== l.toFolder);
      const named = list.filter((l) => l.from !== l.to);
      const called = (id: string | null) => live.current.snapshot.folders.find((f) => f.id === id)?.name ?? "Library";
      const into = [...new Set(moved.map((m) => m.toFolder))];
      const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
      const one = list[0]!;
      const message =
        list.length === 1
          ? named.length
            ? `“${one.from}” is now “${one.to}”${moved.length ? `, in ${called(one.toFolder)}` : ", from what's inside it"}.`
            : `“${one.to}” went into ${called(one.toFolder)}.`
          : [named.length ? `${files(named.length)} got ${named.length === 1 ? "a name" : "names"} from what's inside.` : "", moved.length ? `${files(moved.length)} went into ${into.length === 1 ? called(into[0]!) : `${into.length} folders`}.` : ""].filter(Boolean).join(" ");
      toast.show({ message, action: { label: "Undo", onClick: () => void undo(list, made) }, duration: 10_000 });
      say({ id: list.length === 1 ? `file:${one.id}` : `files:${one.id}`, tone: "good", about: "files", title: message, href: list.length === 1 ? fileHref(one.id) : folderHref(into.length === 1 ? into[0]! : null), quiet: true }, list.map((l) => l.id));
    };
    busy.current = true;
    void (async () => {
      const made = new Map<string, string | null>();
      for (const name of new Set(plans.flatMap((p) => (p.make ? [p.make] : [])))) {
        const folder = await live.current.createFolder(name, null);
        made.set(name, "error" in folder ? null : folder.id);
      }
      const done = await live.current.tidyMany(
        plans.map((p) => {
          const folderId = p.folderId ?? (p.make ? made.get(p.make) : undefined);
          return { id: p.id, ...(p.name ? { name: p.name } : {}), ...(folderId ? { folderId } : {}) };
        }),
      );
      said.current.list.push(...done);
      said.current.made.push(...[...made.values()].filter((x): x is string => !!x));
      window.clearTimeout(said.current.timer);
      said.current.timer = window.setTimeout(tell, 1500);
    })().finally(() => {
      busy.current = false;
      doneTidying(over);
    });
  }, [waiting, naming, sorting, prefs.readText, snapshot, entries, toast]);

  return null;
}
