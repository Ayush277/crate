"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, Segmented, Tooltip, useToast, NameText } from "@crate/ui";
import { ArrowRight, CheckCircle2, Eye, FolderInput, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ItemGlyph } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { useTextIndex } from "@/components/search/text-index";
import { useShell } from "@/components/shell/shell-context";
import { fileActive, folderMap } from "@/lib/library/ops";
import { nameable } from "@/lib/naming/names";
import { extractable } from "@/lib/search/extract";
import { stampOf } from "@/lib/search/index-db";
import { folderChoices, folderOf, keepChoices, readChoices, SHELVES, sortIdea, wordsFrom, type SortChoices } from "@/lib/sorting/sort";
import { panel } from "./common";

const select = "h-8 w-full min-w-0 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus";
/** A folder that has to be made first, as a value in a menu. */
const NEW = "new:";

/** Loose files, each beside the folder it belongs in, and the rules new files are sorted by. */
export default function SortTool() {
  const { status, snapshot, tidyMany, createFolder, dropEmptyFolders } = useLibrary();
  const { prefs, setPrefs } = useShell();
  const { entries } = useTextIndex();
  const ui = useLibraryUI();
  const toast = useToast();
  const [choices, setChoices] = useState<SortChoices>(readChoices);
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>(new Map());
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState("");
  const [into, setInto] = useState("");

  // Changed in another tab of Crate.
  useEffect(() => {
    const read = () => setChoices(readChoices());
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, []);

  const folders = useMemo(() => folderChoices(snapshot.folders), [snapshot.folders]);
  const rows = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files
      .filter((f) => f.folderId === null && fileActive(fm, f))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 500)
      .map((file) => {
        const e = entries.get(file.id);
        const read = e && e.stamp === stampOf(file) ? e : null;
        return { file, waiting: !read && prefs.readText && nameable(file.formatId) && !!extractable(file), idea: sortIdea(file, read && !read.error ? read.pages : [], read?.ocrPages ?? 0, snapshot.folders, choices) };
      });
  }, [snapshot, entries, choices, prefs.readText]);

  if (status.state !== "ready") return <Loader2 size={18} aria-label="Loading" className="m-8 animate-spin text-ink-3 motion-reduce:animate-none" />;

  const save = (next: SortChoices) => {
    setChoices(next);
    if (!keepChoices(next)) toast.show({ message: "This browser wouldn't keep that choice.", tone: "danger" });
  };
  type Row = (typeof rows)[number];
  const target = (r: Row) => picked.get(r.file.id) ?? (r.idea ? (r.idea.folderId ?? NEW + r.idea.make) : "");
  const ticked = (r: Row) => !!target(r) && (ticks.get(r.file.id) ?? true);
  const shown = rows.filter((r) => all || r.idea || picked.has(r.file.id));
  const going = shown.filter(ticked);
  const waiting = rows.filter((r) => r.waiting).length;
  const unclear = rows.filter((r) => !r.idea && !picked.has(r.file.id)).length;
  const fresh = (r: Row) => (r.idea?.make ? [r.idea.make] : []);

  const move = async () => {
    setBusy(true);
    const made = new Map<string, string>();
    for (const name of new Set(going.map(target).filter((t) => t.startsWith(NEW)))) {
      const folder = await createFolder(name.slice(NEW.length), null);
      if ("error" in folder) toast.show({ message: folder.error, tone: "danger" });
      else made.set(name, folder.id);
    }
    const done = await tidyMany(
      going.flatMap((r) => {
        const folderId = target(r).startsWith(NEW) ? made.get(target(r)) : target(r);
        return folderId ? [{ id: r.file.id, folderId }] : [];
      }),
    );
    setBusy(false);
    setPicked(new Map());
    setTicks(new Map());
    if (!done.length) return;
    toast.show({
      message: `Moved ${done.length} ${done.length === 1 ? "file" : "files"}.`,
      action: { label: "Undo", onClick: () => void tidyMany(done.map((d) => ({ id: d.id, name: d.from, folderId: d.fromFolder }))).then(() => dropEmptyFolders([...made.values()])) },
    });
  };

  const addRule = (e: FormEvent) => {
    e.preventDefault();
    const list = wordsFrom(words);
    if (!list.length || !into) return;
    save({ ...choices, own: [...choices.own, { id: crypto.randomUUID(), words: list, folderId: into }] });
    setWords("");
  };
  const look = (file: FileRecord) => ui.openQuickLook({ items: shown.map((s) => ({ type: "file" as const, file: s.file })), start: file.id });

  return (
    <div className="space-y-6">
      <section aria-label="Files in no folder" className="space-y-3">
        <div className={cx(panel, "sticky top-0 z-10 flex flex-wrap items-center gap-3")}>
          <div className="min-w-[200px] flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold" role="status">
              {waiting ? <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> : null}
              {waiting ? `Reading ${waiting} ${waiting === 1 ? "file" : "files"}…` : `${rows.length} ${rows.length === 1 ? "file" : "files"} in no folder`}
            </p>
            <p className="text-xs text-ink-2">Untick what should stay. Pick another folder to change where a file goes.</p>
          </div>
          {unclear ? (
            <Button disabled={busy} onClick={() => setAll(!all)}>
              {all ? "Show only the clear ones" : `Show ${unclear} more`}
            </Button>
          ) : null}
          <Button variant="primary" disabled={busy || !going.length} icon={<FolderInput size={14} aria-hidden />} onClick={() => void move()}>
            {going.length ? `Move ${going.length}` : "Nothing ticked"}
          </Button>
        </div>

        {shown.length ? (
          <ul className={cx(panel, "divide-y divide-line-subtle p-0")}>
            {shown.map((r) => (
              <li key={r.file.id} className="flex items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  checked={ticked(r)}
                  disabled={!target(r)}
                  onChange={() => setTicks((m) => new Map(m).set(r.file.id, !ticked(r)))}
                  aria-label={`Move ${r.file.name}`}
                  className="size-4 shrink-0 accent-[var(--accent)]"
                />
                <ItemGlyph item={{ type: "file", file: r.file }} />
                <div className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1.5 md:grid-cols-[minmax(0,3fr)_auto_minmax(0,2fr)]">
                  <span className="min-w-0">
                    <NameText name={r.file.name} className="text-sm" />
                    <span className="block truncate text-xs text-ink-3">{picked.has(r.file.id) ? "Your choice" : (r.idea?.why ?? (r.waiting ? "Still being read" : "Not clear where it goes"))}</span>
                  </span>
                  <ArrowRight size={14} aria-hidden className="hidden text-ink-3 md:block" />
                  <select aria-label={`Folder for ${r.file.name}`} value={target(r)} onChange={(e) => setPicked((m) => new Map(m).set(r.file.id, e.target.value))} className={select}>
                    <option value="">Leave it here</option>
                    {fresh(r).map((name) => (
                      <option key={name} value={NEW + name}>
                        {name} (new folder)
                      </option>
                    ))}
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                </div>
                <Tooltip content="Quick look">
                  <IconButton label={`Quick look at ${r.file.name}`} size="sm" onClick={() => look(r.file)}>
                    <Eye size={15} aria-hidden />
                  </IconButton>
                </Tooltip>
              </li>
            ))}
          </ul>
        ) : waiting ? null : (
          <div className={cx(panel, "flex items-center gap-3")}>
            <CheckCircle2 size={20} aria-hidden className="shrink-0 text-ok" />
            <div>
              <p className="text-sm font-semibold">Nothing to sort</p>
              <p className="text-xs text-ink-2">{rows.length ? "It isn't clear where the files in no folder belong. Show them to choose folders yourself, or add a rule below." : "Every file is in a folder already."}</p>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="sort-rules" className={cx(panel, "space-y-4")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="sort-rules" className="text-sm font-semibold">
              Sort new files by itself
            </h3>
            <p className="mt-0.5 max-w-[60ch] text-xs text-ink-2">Files you add to the top of your library go into these folders, with an Undo. A folder is made the first time it&apos;s needed.</p>
          </div>
          <Segmented<"on" | "off">
            label="Sort new files by itself"
            value={prefs.autoSort ? "on" : "off"}
            onValueChange={(v) => setPrefs({ autoSort: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </div>
        <ul className="divide-y divide-line-subtle">
          {SHELVES.map((s) => {
            const off = choices.off.includes(s.id);
            const chosen = folders.find((f) => f.id === choices.folders[s.id]);
            const found = folders.find((f) => f.id === folderOf(s, snapshot.folders, { ...choices, folders: {} }));
            return (
              <li key={s.id} className="grid items-center gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <span className="min-w-0">
                  <span className={cx("block text-sm", off && "text-ink-3")}>{s.folder}</span>
                  <span className="block text-xs text-ink-3">{s.about}</span>
                </span>
                <select
                  aria-label={`Where ${s.folder} files go`}
                  value={off ? "off" : (chosen?.id ?? "")}
                  onChange={(e) => {
                    const v = e.target.value;
                    const { [s.id]: _was, ...rest } = choices.folders;
                    save({ ...choices, off: v === "off" ? [...choices.off, s.id] : choices.off.filter((x) => x !== s.id), folders: v && v !== "off" ? { ...rest, [s.id]: v } : rest });
                  }}
                  className={select}
                >
                  <option value="">{found ? found.path : `${s.folder} (made when needed)`}</option>
                  {folders
                    .filter((f) => f.id !== found?.id || f.id === chosen?.id)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.path}
                      </option>
                    ))}
                  <option value="off">Don&apos;t sort these</option>
                </select>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="own-rules" className={cx(panel, "space-y-3")}>
        <div>
          <h3 id="own-rules" className="text-sm font-semibold">
            Your own rules
          </h3>
          <p className="mt-0.5 text-xs text-ink-2">Used before the folders above. A file goes there when any of the words is in its name or on its first pages.</p>
        </div>
        {choices.own.length ? (
          <ul className="divide-y divide-line-subtle">
            {choices.own.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{r.words.join(", ")}</span>
                <ArrowRight size={14} aria-hidden className="shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate text-sm text-ink-2">{folders.find((f) => f.id === r.folderId)?.path ?? "Its folder is gone"}</span>
                <IconButton label={`Remove the rule for ${r.words.join(", ")}`} size="sm" onClick={() => save({ ...choices, own: choices.own.filter((x) => x.id !== r.id) })}>
                  <Trash2 size={14} aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : null}
        {folders.length ? (
          <form onSubmit={addRule} className="grid items-center gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto]">
            <input className={inputClass} value={words} maxLength={300} onChange={(e) => setWords(e.target.value)} aria-label="Words to look for" placeholder="Words, with commas: physics, optics lab" />
            <select aria-label="Folder for this rule" value={into} onChange={(e) => setInto(e.target.value)} className={select}>
              <option value="">Choose a folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
            <Button type="submit" disabled={!into || !wordsFrom(words).length} icon={<Plus size={14} aria-hidden />}>
              Add
            </Button>
          </form>
        ) : (
          <p className="text-xs text-ink-3">Make a folder in your library first, then add a rule for it here.</p>
        )}
      </section>
    </div>
  );
}
