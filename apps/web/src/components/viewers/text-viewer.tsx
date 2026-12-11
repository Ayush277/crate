"use client";

import { countLines, decodeText, encodingLabels, splitName, type DecodedText } from "@crate/file-core";
import { WrapText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeView, languageFor } from "./code-view";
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
  const lang = languageFor(splitName(file.name).ext);
  if (d === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  return (
    <ViewerFrame
      toolbar={
        <>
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
          <CodeView text={d.text} language={lang} label={`Contents of ${file.name}`} wrap={wrap} />
        </div>
      </div>
    </ViewerFrame>
  );
}

const isRemote = (src: string) => /^(https?:)?\/\//i.test(src);

/** Links open in a new tab without a referrer; remote images are not loaded (they'd reveal that you opened the file). */
const mdComponents: Components = {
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
  const remote = useMemo(() => (d && !("error" in d) ? /!\[[^\]]*\]\(\s*(https?:)?\/\//i.test(d.text) : false), [d]);
  if (d === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  return (
    <ViewerFrame
      toolbar={
        <>
          <ViewSwitch label="Markdown view" value={mode} onChange={setMode} options={[["preview", "Preview"], ["source", "Source"]]} />
          <Sep />
          <TextMeta d={d} />
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <TextNotices d={d} size={file.size} />
        {mode === "preview" && remote ? <ViewerNotice>Remote images aren&apos;t loaded, so opening this file never contacts other websites.</ViewerNotice> : null}
        {mode === "preview" ? (
          <div className="min-h-0 flex-1 overflow-auto" tabIndex={0} aria-label={`Preview of ${file.name}`} role="document">
            <article className="crate-md mx-auto max-w-[72ch] px-6 py-8">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents} skipHtml>
                {d.text}
              </ReactMarkdown>
            </article>
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <CodeView text={d.text} language="markdown" label={`Source of ${file.name}`} wrap />
          </div>
        )}
      </div>
    </ViewerFrame>
  );
}
