"use client";

import { splitName, validateName, type FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, Tooltip, useToast, NameText } from "@crate/ui";
import { ArrowRight, CheckCircle2, Eye, FolderOpen, Loader2, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ItemGlyph } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { PickFiles } from "@/components/library/pick-files";
import { useTextIndex } from "@/components/search/text-index";
import { useShell } from "@/components/shell/shell-context";
import { aiReady, providerOf } from "@/lib/ai/ai";
import { PROVIDERS } from "@/lib/ai/providers";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { askNames } from "@/lib/naming/ask";
import { isShortNumber, nameable, saysNothing, suggestName } from "@/lib/naming/names";
import { sendToNames, sentToNames } from "@/lib/naming/queue";
import { extractable } from "@/lib/search/extract";
import { stampOf } from "@/lib/search/index-db";
import { panel } from "./common";

const canName = (f: FileRecord) => nameable(f.formatId) && !!extractable(f);

/** Files whose names say nothing, each beside a name from its own words, to check and rename in one go. */
export default function NamesTool() {
  const { status, snapshot, renameMany } = useLibrary();
  const { prefs } = useShell();
  const aiId = providerOf(prefs);
  const provider = aiId ? PROVIDERS[aiId] : null;
  const index = useTextIndex();
  const ui = useLibraryUI();
  const toast = useToast();
  /** Files chosen by hand. Otherwise every file whose name says nothing. */
  const [chosen, setChosen] = useState<readonly string[]>(sentToNames);
  // Taken over from the library once; coming back later starts with everything again.
  useEffect(() => sendToNames([]), []);
  const [choosing, setChoosing] = useState(false);
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [typed, setTyped] = useState<ReadonlyMap<string, string>>(new Map());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"rename" | "ask" | null>(null);

  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => {
    const some = new Set(chosen);
    return snapshot.files
      .filter((f) => fileActive(fm, f) && canName(f) && (some.size ? some.has(f.id) : saysNothing(f.name)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 300);
  }, [snapshot.files, fm, chosen]);

  const { entries } = index;
  const read = (f: FileRecord) => {
    const e = entries.get(f.id);
    return e && e.stamp === stampOf(f) ? e : null;
  };
  const rows = files.map((file) => {
    const e = read(file);
    return { file, waiting: !e && !failed.has(file.id), idea: e && !e.error ? suggestName(file, e.pages, e.ocrPages) : null };
  });

  // Reads what the background reading hasn't got to, or never will because it's switched off.
  const live = useRef({ index, files });
  useEffect(() => {
    live.current = { index, files };
  });
  const wanted = files.map((f) => f.id).join();
  useEffect(() => {
    if (prefs.readText || status.state !== "ready") return;
    let gone = false;
    void (async () => {
      for (const f of live.current.files) {
        if (gone) return;
        const e = await live.current.index.ensure(f).catch(() => null);
        if (!e && !gone) setFailed((s) => new Set(s).add(f.id));
      }
    })();
    return () => {
      gone = true;
    };
  }, [wanted, prefs.readText, status.state]);

  if (status.state !== "ready") return <Loader2 size={18} aria-label="Loading" className="m-8 animate-spin text-ink-3 motion-reduce:animate-none" />;

  const value = (r: (typeof rows)[number]) => typed.get(r.file.id) ?? r.idea?.base ?? "";
  const ticked = (r: (typeof rows)[number]) => !!value(r).trim() && !validateName(value(r)) && (ticks.get(r.file.id) ?? (typed.has(r.file.id) || (!!r.idea?.sure && !isShortNumber(r.file.name))));
  // Files with nothing to go on are only counted, unless they were chosen by hand.
  const shown = rows.filter((r) => chosen.length || r.idea || typed.has(r.file.id));
  const waiting = rows.filter((r) => r.waiting).length;
  const silent = rows.length - shown.length - rows.filter((r) => r.waiting && !shown.includes(r)).length;
  const going = shown.filter(ticked);
  const askable = rows.filter((r) => (read(r.file)?.pages.join("").trim().length ?? 0) > 20);
  const place = (f: FileRecord) => folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Files";

  const rename = async () => {
    setBusy("rename");
    const done = await renameMany(
      going.map((r) => {
        const { ext } = splitName(r.file.name);
        return { id: r.file.id, name: ext ? `${value(r).trim()}.${ext}` : value(r).trim() };
      }),
    );
    setBusy(null);
    if (!done.length) return;
    setChosen([]);
    setTyped(new Map());
    setTicks(new Map());
    toast.show({
      message: done.length === 1 ? `“${done[0]!.from}” is now “${done[0]!.to}”.` : `Renamed ${done.length} files.`,
      action: { label: "Undo", onClick: () => void renameMany(done.map((d) => ({ id: d.id, name: d.from }))) },
    });
  };
  const ask = async () => {
    setBusy("ask");
    try {
      const names = await askNames(
        prefs,
        askable.map((r) => ({ id: r.file.id, name: r.file.name, text: read(r.file)!.pages.join("\n") })),
      );
      const clean = [...names].map(([id, n]) => [id, n.replace(/[/\\:]/g, "-")] as const);
      setTyped((m) => new Map([...m, ...clean]));
      if (!names.size) toast.show({ message: "It had no better names for these." });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : String(e), tone: "danger", duration: 8000 });
    }
    setBusy(null);
  };

  return (
    <div className="space-y-4">
      <div className={cx(panel, "sticky top-0 z-10 flex flex-wrap items-center gap-3")}>
        <div className="min-w-[200px] flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold" role="status">
            {waiting ? <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> : null}
            {waiting ? `Reading ${waiting} ${waiting === 1 ? "file" : "files"}…` : shown.length ? `${shown.length} ${shown.length === 1 ? "file" : "files"} to look over` : "Names that say what's inside"}
          </p>
          <p className="text-xs text-ink-2">Read on this device. Change any name first; untick what should stay as it is.</p>
        </div>
        <Button disabled={!!busy} icon={<FolderOpen size={14} aria-hidden />} onClick={() => setChoosing(true)}>
          Choose files
        </Button>
        {aiReady(prefs).ok && askable.length ? (
          <Tooltip content={provider?.id === "ollama" ? "Uses the model on this computer" : `Sends the names and the first words of these files to ${provider?.sentTo}`}>
            <Button disabled={!!busy} icon={busy === "ask" ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Sparkles size={14} aria-hidden />} onClick={() => void ask()}>
              Ask AI
            </Button>
          </Tooltip>
        ) : null}
        <Button variant="primary" disabled={!!busy || !going.length} onClick={() => void rename()}>
          {going.length ? `Rename ${going.length}` : "Nothing ticked"}
        </Button>
      </div>

      {shown.length ? (
        <ul className={cx(panel, "divide-y divide-line-subtle p-0")}>
          {shown.map((r) => {
            const { file } = r;
            const { ext } = splitName(file.name);
            const text = value(r);
            const problem = text.trim() ? validateName(text) : null;
            return (
              <li key={file.id} className="flex items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  checked={ticked(r)}
                  disabled={!text.trim() || !!problem}
                  onChange={() => setTicks((m) => new Map(m).set(file.id, !ticked(r)))}
                  aria-label={`Rename ${file.name}`}
                  className="size-4 shrink-0 accent-[var(--accent)]"
                />
                <ItemGlyph item={{ type: "file", file }} />
                <div className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1.5 md:grid-cols-[minmax(0,2fr)_auto_minmax(0,3fr)]">
                  <span className="min-w-0">
                    <NameText name={file.name} className="text-sm" />
                    <span className="block truncate text-xs text-ink-3">{place(file)}</span>
                  </span>
                  <ArrowRight size={14} aria-hidden className="hidden text-ink-3 md:block" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <input
                        className={inputClass}
                        value={text}
                        maxLength={150}
                        placeholder={r.waiting ? "Reading…" : "Type a name"}
                        aria-label={`New name for ${file.name}`}
                        aria-invalid={!!problem}
                        onChange={(e) => setTyped((m) => new Map(m).set(file.id, e.target.value))}
                      />
                      {ext ? <span className="shrink-0 text-xs text-ink-3">.{ext}</span> : null}
                    </span>
                    <span className={cx("mt-1 block truncate text-xs", problem ? "text-danger" : "text-ink-3")}>
                      {problem ?? (typed.has(file.id) ? "Changed from the first idea" : (r.idea?.why ?? (r.waiting ? "Still being read" : "Nothing inside suggests a name")))}
                    </span>
                  </span>
                </div>
                <Tooltip content="Quick look">
                  <IconButton label={`Quick look at ${file.name}`} size="sm" onClick={() => ui.openQuickLook({ items: shown.map((s) => ({ type: "file" as const, file: s.file })), start: file.id })}>
                    <Eye size={15} aria-hidden />
                  </IconButton>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      ) : waiting ? null : (
        <div className={cx(panel, "flex items-center gap-3")}>
          <CheckCircle2 size={20} aria-hidden className="shrink-0 text-ok" />
          <div>
            <p className="text-sm font-semibold">Nothing to rename</p>
            <p className="text-xs text-ink-2">No file with a name like 94856 or document (3) has words Crate could name it by. Choose files to name any others.</p>
          </div>
        </div>
      )}
      {silent > 0 && shown.length ? (
        <p className="text-xs text-ink-3">
          {silent} more {silent === 1 ? "has" : "have"} a name that says nothing, and no words inside to go by, such as photos.
        </p>
      ) : null}
      {choosing ? <PickFiles title="Choose files to name" accept={canName} many action="Choose" onPick={(list) => setChosen(list.map((f) => f.id))} onClose={() => setChoosing(false)} /> : null}
    </div>
  );
}
