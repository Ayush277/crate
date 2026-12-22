"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, Dialog, inputClass } from "@crate/ui";
import { Plus, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { addTag, allTags, cleanTag, hasTag, MAX_TAGS } from "@/lib/library/tags";
import { useLibrary } from "./library-context";

/** Tags on one or several files. With several, tags only some of them have are kept unless taken off here. */
export default function TagsDialog({ files, onClose }: { files: FileRecord[]; onClose: () => void }) {
  const { snapshot, setTags } = useLibrary();
  const [start] = useState(() => files.reduce<string[]>((all, f) => (f.tags ?? []).reduce((a, t) => (a.some((x) => x.toLowerCase() === t.toLowerCase()) ? a : [...a, t]), all), []));
  const [shared] = useState(() => new Set(start.filter((t) => files.every((f) => hasTag(f, t)))));
  const [tags, setList] = useState(start);
  /** Tags only some files have, given to all of them. */
  const [spread, setSpread] = useState<ReadonlySet<string>>(new Set());
  const [text, setText] = useState("");
  const known = useMemo(() => allTags(snapshot), [snapshot]);
  const typed = cleanTag(text).toLowerCase();
  const ideas = known.filter((k) => !tags.some((t) => t.toLowerCase() === k.tag.toLowerCase()) && k.tag.toLowerCase().includes(typed)).slice(0, 12);
  const add = (t: string) => {
    setList((l) => addTag(l, t));
    setText("");
  };
  const partial = (t: string) => start.includes(t) && !shared.has(t) && !spread.has(t);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const final = text.trim() ? addTag(tags, text) : tags;
    await setTags(files.map((file) => ({ file, tags: final.filter((t) => !partial(t) || hasTag(file, t)).slice(0, MAX_TAGS) })));
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={files.length === 1 ? `Tags for “${files[0]!.name}”` : `Tags for ${files.length} files`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="tags-form">
            Save
          </Button>
        </>
      }
    >
      <form id="tags-form" onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        {tags.length ? (
          <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <li key={t} className="inline-flex items-center gap-1 rounded-full bg-selected py-0.5 pl-2.5 pr-1 text-xs font-medium">
                {partial(t) ? (
                  <button type="button" title="Only some of these files have it. Click to give it to all." className="rounded-xs text-ink-2 underline decoration-dotted outline-none focus-visible:shadow-focus" onClick={() => setSpread(new Set([...spread, t]))}>
                    {t} (some)
                  </button>
                ) : (
                  t
                )}
                <button type="button" aria-label={`Remove tag ${t}`} className="grid size-4 place-items-center rounded-full text-ink-3 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus" onClick={() => setList(tags.filter((x) => x !== t))}>
                  <X size={11} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex gap-2">
          <input
            autoFocus
            aria-label="Add a tag"
            placeholder="Add a tag, such as college or bills"
            value={text}
            maxLength={41}
            onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setText(e.target.value))}
            onKeyDown={(e) => {
              // Enter adds what's typed; with nothing typed it saves.
              if (e.key !== "Enter" || !text.trim()) return;
              e.preventDefault();
              add(text);
            }}
            className={inputClass}
          />
          <Button icon={<Plus size={14} aria-hidden />} disabled={!typed || tags.length >= MAX_TAGS} onClick={() => add(text)}>
            Add
          </Button>
        </div>
        {ideas.length ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags you use">
            {ideas.map((k) => (
              <button key={k.tag} type="button" onClick={() => add(k.tag)} className="rounded-full border border-line-subtle px-2.5 py-0.5 text-xs text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                {k.tag}
              </button>
            ))}
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
