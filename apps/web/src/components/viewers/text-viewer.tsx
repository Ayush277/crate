"use client";

import { countLines, decodeText, encodingLabels, splitName, type DecodedText } from "@crate/file-core";
import { ListTree, WrapText } from "lucide-react";
import { Children, isValidElement, useEffect, useMemo, useState, type ReactNode } from "react";
import { outline, slug, stats, type Heading as Head } from "@/lib/markdown/edit";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeView, languageFor } from "./code-view";
import { NoteHead } from "@/components/editors/note-head";
import { ViewerSkeleton } from "./skeleton";
import { Meta, Sep, ToolbarToggle, truncationNotice, ViewerError, ViewerFrame, ViewerNotice, ViewSwitch, type ViewerProps } from "./frame";

/** Reads a blob as text once. */
export function useDecoded(blob: Blob): DecodedText | { error: string } | null {
  const [state, setState] = useState<DecodedText | { error: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    blob
      .arrayBuffer()
      .then((buf) => !cancelled && setState(decodeText(new Uint8Array(buf))))
      .catch(() => !cancelled && setState({ error: "The file's contents couldn't be read from browser storage." }));
    return () => {
      cancelled = true;
    };
  }, [blob]);
  return state;
}

export function TextMeta({ d }: { d: DecodedText }) {
  return (
    <>
      <Meta>{countLines(d.text).toLocaleString()} lines</Meta>
      <Sep />
      <Meta>{encodingLabels[d.encoding]}</Meta>
    </>
  );
}

export function TextNotices({ d, size }: { d: DecodedText; size: number }) {
  return (
    <>
      {d.truncated ? <ViewerNotice tone="warn">{truncationNotice(size)}</ViewerNotice> : null}
      {d.fallback ? <ViewerNotice tone="warn">This file isn&apos;t valid UTF-8, so it&apos;s shown as Windows-1252. Some characters may look wrong.</ViewerNotice> : null}
    </>
  );
}

/** Plain text, logs, source code and SQL: syntax-highlighted, read-only, never executed. */
export default function TextViewer({ file, blob }: ViewerProps) {
  const d = useDecoded(blob);
  const [wrap, setWrap] = useState(file.formatId === "txt" || file.formatId === "log");
  const isNote = file.formatId === "txt";
  const [mode, setMode] = useState<"page" | "plain">("page");
  const [find, setFind] = useState(0);
  const lang = languageFor(splitName(file.name).ext);
  if (d === null) return <ViewerSkeleton label="Opening…" />;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  if (isNote && mode === "page" && !d.truncated)
    return (
      <ViewerFrame
        findable
        toolbar={
          <>
            <ViewSwitch label="Text view" value={mode} onChange={setMode} options={[["page", "Page"], ["plain", "Plain"]]} />
            <Sep />
            <TextMeta d={d} />
          </>
        }
      >
        <div className="h-full overflow-auto outline-none" data-reader-scroll="text" tabIndex={0} role="document" aria-label={`Contents of ${file.name}`}>
          <NoteHead file={file} text={d.text} editable={false} />
          <NotePage text={d.text} />
        </div>
      </ViewerFrame>
    );
  return (
    <ViewerFrame
      onFind={() => setFind(find + 1)}
      toolbar={
        <>
          {isNote && !d.truncated ? (
            <>
              <ViewSwitch label="Text view" value={mode} onChange={setMode} options={[["page", "Page"], ["plain", "Plain"]]} />
              <Sep />
            </>
          ) : null}
          <TextMeta d={d} />
          <span className="flex-1" />
          <ToolbarToggle pressed={wrap} onClick={() => setWrap(!wrap)}>
            <WrapText size={14} aria-hidden /> Wrap lines
          </ToolbarToggle>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <TextNotices d={d} size={file.size} />
        <div className="min-h-0 flex-1">
          <CodeView text={d.text} language={lang} label={`Contents of ${file.name}`} wrap={wrap} find={find} />
        </div>
      </div>
    </ViewerFrame>
  );
}

/** A text file shown as a page: each line as written, "[ ]" and "[x]" as checkboxes, URLs as links. */
function NotePage({ text }: { text: string }) {
  const lines = useMemo(() => text.replace(/\r\n?/g, "\n").split("\n"), [text]);
  return (
    <div data-reader-text className="mx-auto max-w-[860px] px-6 pb-24 pt-5 text-[15px] leading-[1.75] text-ink">
      {lines.map((line, i) => {
        const m = /^(\s*(?:[-*]\s+)?)\[( |x|X)\]\s?(.*)$/.exec(line);
        if (m) {
          const done = m[2] !== " ";
          return (
            <p key={i} className={done ? "text-ink-3 line-through decoration-ink-3/50" : undefined} style={{ paddingLeft: `${m[1]!.length * 0.5}em` }}>
              <input type="checkbox" checked={done} readOnly disabled aria-label={done ? "Done" : "Not done"} className="cm-task-box" />
              <Linked text={m[3]!} />
            </p>
          );
        }
        if (!line.trim()) return <p key={i} className="h-[1.2em]" aria-hidden />;
        return (
          <p key={i} className="whitespace-pre-wrap break-words">
            <Linked text={line} />
          </p>
        );
      })}
    </div>
  );
}

function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline underline-offset-2">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

export const isRemote = (src: string) => /^(https?:)?\/\//i.test(src);

/** Links open in a new tab without a referrer; remote images are not loaded (they'd reveal that you opened the file). */
export const mdComponents: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  ),
  img: ({ src, alt }) => {
    const s = typeof src === "string" ? src : "";
    if (s.startsWith("data:image/") && !s.startsWith("data:image/svg")) return <img src={s} alt={alt ?? ""} />;
    return (
      <span className="inline-flex items-center gap-1 rounded-xs border border-dashed border-line-strong px-1.5 py-0.5 text-xs text-ink-2">
        {isRemote(s) ? "Remote image not loaded" : "Image not available"}
        {alt ? `: ${alt}` : ""}
      </span>
    );
  },
};

/** Markdown preview (raw HTML is not rendered) with a source view. */
export function MarkdownViewer({ file, blob }: ViewerProps) {
  const d = useDecoded(blob);
  const [mode, setMode] = useState<"preview" | "source">("preview");
  const [find, setFind] = useState(0);
  const [showOutline, setShowOutline] = useState(false);
  const text = d && !("error" in d) ? d.text : "";
  const heads = useMemo(() => outline(text), [text]);
  const count = useMemo(() => stats(text), [text]);
  const remote = useMemo(() => (d && !("error" in d) ? /!\[[^\]]*\]\(\s*(https?:)?\/\//i.test(d.text) : false), [d]);
  if (d === null) return <ViewerSkeleton label="Opening…" />;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  return (
    <ViewerFrame
      findable={mode === "preview"}
      onFind={mode === "source" ? () => setFind(find + 1) : undefined}
      toolbar={
        <>
          <ViewSwitch label="Markdown view" value={mode} onChange={setMode} options={[["preview", "Preview"], ["source", "Source"]]} />
          <Sep />
          <TextMeta d={d} />
          <Sep />
          <Meta>
            {count.words.toLocaleString()} {count.words === 1 ? "word" : "words"} · {count.minutes} min read
          </Meta>
          <span className="flex-1" />
          {mode === "preview" ? (
            <ToolbarToggle pressed={showOutline} onClick={() => setShowOutline(!showOutline)} label="Outline">
              <ListTree size={14} aria-hidden />
            </ToolbarToggle>
          ) : null}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <TextNotices d={d} size={file.size} />
        {mode === "preview" && remote ? <ViewerNotice>Remote images aren&apos;t loaded, so opening this file never contacts other websites.</ViewerNotice> : null}
        {mode === "preview" ? (
          <div className="flex min-h-0 flex-1">
            {showOutline ? <MarkdownOutline items={heads} onPick={(h) => document.getElementById(`md-${h.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" })} /> : null}
            <div data-reader-scroll="text" className="min-h-0 flex-1 overflow-auto outline-none" tabIndex={0} aria-label={`Preview of ${file.name}`} role="document">
              <article className="crate-md mx-auto max-w-[72ch] px-6 py-8">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={previewBase} skipHtml>
                  {d.text}
                </ReactMarkdown>
              </article>
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <CodeView text={d.text} language="markdown" label={`Source of ${file.name}`} wrap find={find} />
          </div>
        )}
      </div>
    </ViewerFrame>
  );
}

/** Plain text of a heading's children, for its id. */
function textOf(children: ReactNode): string {
  return Children.toArray(children)
    .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? textOf(c.props.children) : ""))
    .join("");
}

const heading = (Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6"): Components[typeof Tag] =>
  function H({ children }) {
    return <Tag id={`md-${slug(textOf(children))}`}>{children}</Tag>;
  };

/** Headings get ids for the outline; the rest is the viewer's safe rendering (no raw HTML, no remote images). */
export const previewBase: Components = { ...mdComponents, h1: heading("h1"), h2: heading("h2"), h3: heading("h3"), h4: heading("h4"), h5: heading("h5"), h6: heading("h6") };

/** The heading outline beside a Markdown file; picking one jumps to it. */
export function MarkdownOutline({ items, onPick }: { items: Head[]; onPick: (h: Head) => void }) {
  return (
    <nav aria-label="Outline" className="crate-slide-in w-56 shrink-0 overflow-auto border-r border-line-subtle bg-app px-2 py-3 text-sm max-md:hidden">
      <p className="px-2 pb-2 text-2xs font-medium uppercase tracking-wider text-ink-3">Outline</p>
      {items.length ? (
        <ul>
          {items.map((h) => (
            <li key={`${h.line}`}>
              <button
                type="button"
                onClick={() => onPick(h)}
                className="block w-full truncate rounded-sm px-2 py-1 text-left text-ink-2 hover:bg-hover hover:text-ink"
                style={{ paddingLeft: 8 + (h.level - 1) * 12 }}
              >
                {h.text}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 text-xs text-ink-3">Headings (lines starting with #) appear here.</p>
      )}
    </nav>
  );
}
