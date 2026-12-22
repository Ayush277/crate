"use client";

import { useEffect, useRef, useState } from "react";
import type { Book } from "@/lib/epub/epub";
import { Meta, Sep, ViewerError, ViewerFrame, type ViewerProps } from "./frame";
import { ViewerSkeleton } from "./skeleton";

/** An EPUB book as one long page: Read mode's page colours, text settings, read aloud and place-keeping all work on it. */
export default function EpubViewer({ file, blob }: ViewerProps) {
  const [book, setBook] = useState<Book | { error: string } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let urls: string[] = [];
    Promise.all([blob.arrayBuffer(), import("@/lib/epub/epub")])
      .then(([b, m]) => m.readEpub(new Uint8Array(b)))
      .then(
        (b) => {
          urls = b.urls;
          if (cancelled) urls.forEach((u) => URL.revokeObjectURL(u));
          else setBook(b);
        },
        (e) => !cancelled && setBook({ error: e instanceof Error ? e.message : "Unknown error" }),
      );
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [blob]);

  if (book === null) return <ViewerSkeleton label="Opening the book…" />;
  if ("error" in book) return <ViewerError file={file} title="This book couldn't be opened">{book.error}</ViewerError>;
  const go = (id: string) => page.current?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: "start" });
  return (
    <ViewerFrame
      findable
      toolbar={
        <>
          <Meta>{[book.title, book.author].filter(Boolean).join(" · ") || "EPUB book"}</Meta>
          <Sep />
          <select aria-label="Go to a chapter" value="" onChange={(e) => go(e.target.value)} className="h-7 max-w-[220px] rounded-sm border border-line bg-surface px-1 text-xs">
            <option value="" disabled>
              Contents
            </option>
            {book.contents.map((c, i) => (
              <option key={i} value={c.id}>
                {"\u2003".repeat(Math.min(c.depth, 4)) + c.title}
              </option>
            ))}
          </select>
        </>
      }
    >
      <div data-reader-scroll="text" className="h-full overflow-auto outline-none" role="document" aria-label={`Contents of ${file.name}`} tabIndex={0}>
        <div
          ref={page}
          className="crate-md crate-doc crate-book mx-auto max-w-[68ch] px-6 py-8"
          onClick={(e) => {
            const to = (e.target as Element).closest('a[href^="#"]')?.getAttribute("href");
            if (!to) return;
            e.preventDefault();
            go(to.slice(1));
          }}
          // Built from a short list of allowed tags in lib/epub; nothing from the book is used as it came.
          dangerouslySetInnerHTML={{ __html: book.html }}
        />
      </div>
    </ViewerFrame>
  );
}
