"use client";

import { Button, cx, IconButton, inputClass, useToast } from "@crate/ui";
import { Bookmark, FileText, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { fileHref, hrefParam } from "@/lib/places";
import { addLink, readLinks, setLink, titleOf, toUrl, type SavedLink } from "@/lib/tools/links";
import { localDay } from "@/lib/tools/money";
import { Field, panel, useToolFile } from "./common";

/** Links to read later, kept in "Saved links.md". */
export default function LinksTool() {
  const toast = useToast();
  const { href, navigate } = useShell();
  const { file, text, update } = useToolFile("links", "Saved links.md", "text/markdown");
  // A link shared from another app, or read from a QR code, arrives in the address.
  const [url, setUrl] = useState(() => hrefParam(href, "add") ?? "");
  const [title, setTitle] = useState(() => hrefParam(href, "title") ?? "");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const links = useMemo(() => readLinks(text ?? ""), [text]);
  const q = query.trim().toLowerCase();
  const shown = links.filter((l) => !q || `${l.title} ${l.url} ${l.note}`.toLowerCase().includes(q));
  const run = (work: Promise<void>) => void work.catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const whole = toUrl(url);
    if (!whole) return setError("Paste a web address, such as https://example.com/article.");
    try {
      await update((t) => addLink(t, { url: whole, title: title.trim() || titleOf(whole), note, day: localDay() }));
      setUrl("");
      setTitle("");
      setNote("");
      setError(null);
    } catch (err) {
      setError(describeError(err));
    }
  };
  const row = (l: SavedLink) => (
    <li key={l.line} className="flex items-start gap-3 px-3 py-2.5 hover:bg-hover">
      <input type="checkbox" className="mt-1" aria-label={`Read: ${l.title}`} checked={l.done} onChange={() => run(update((t) => setLink(t, l, !l.done)))} />
      <span className="min-w-0 flex-1">
        <a href={l.url} target="_blank" rel="noopener noreferrer" className={cx("block break-words text-sm font-medium outline-none hover:underline focus-visible:shadow-focus", l.done && "text-ink-3 line-through")}>
          {l.title}
        </a>
        <span className="block truncate text-xs text-ink-3">{[new URL(l.url).hostname, l.note, l.day].filter(Boolean).join(" · ")}</span>
      </span>
      <IconButton label={`Remove ${l.title}`} size="sm" onClick={() => run(update((t) => setLink(t, l, null)))}>
        <Trash2 size={14} aria-hidden />
      </IconButton>
    </li>
  );
  const unread = shown.filter((l) => !l.done);
  const read = shown.filter((l) => l.done);
  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <form onSubmit={(e) => void submit(e)} className={cx(panel, "flex flex-col gap-3")}>
        <Field label="Link" type="text" inputMode="url" autoFocus autoComplete="off" placeholder="https://…" value={url} aria-invalid={error ? true : undefined} onChange={(e) => setUrl(e.target.value)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" className="self-start" disabled={text === null} icon={<Bookmark size={14} aria-hidden />}>
          Save link
        </Button>
      </form>
      {links.length > 5 ? <input type="search" aria-label="Search saved links" placeholder="Search saved links" value={query} onChange={(e) => setQuery(e.target.value)} className={cx(inputClass, "max-w-[320px]")} /> : null}
      {unread.length ? <ul aria-label="To read" className="divide-y divide-line-subtle overflow-hidden rounded-lg border border-line-subtle bg-surface">{unread.map(row)}</ul> : null}
      {read.length ? (
        <details>
          <summary className="cursor-pointer text-sm text-ink-2">Read ({read.length})</summary>
          <ul className="mt-2 divide-y divide-line-subtle overflow-hidden rounded-lg border border-line-subtle bg-surface">{read.map(row)}</ul>
        </details>
      ) : null}
      <p className="text-xs text-ink-3">
        Only the link is saved, not a copy of the page.{" "}
        {file ? (
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => navigate(fileHref(file.id))}>
            <FileText size={12} aria-hidden /> Open {file.name}
          </button>
        ) : (
          "They're kept in a file called “Saved links.md” in your library."
        )}
      </p>
    </div>
  );
}
