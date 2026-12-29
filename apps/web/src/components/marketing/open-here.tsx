"use client";

import { FolderHeart, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@crate/ui";
import { handToCrate } from "@/lib/share-target";

/**
 * "Drop your file here" on the website. The file goes straight into Crate, in this browser, and opens
 * in its own tab: nothing is uploaded and nobody has to sign in first. Dropping anywhere on the page works.
 * `children` makes it one row of buttons instead of a box: the file button first, then those.
 */
export function OpenHere({ what = "file", accept, sample = false, className, children }: { what?: string; accept?: string | undefined; sample?: boolean; className?: string; children?: ReactNode }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = () => router.prefetch("/app/");
  const open = useRef<(files: File[]) => void>(() => undefined);
  useEffect(() => {
    open.current = (files) => {
      if (!files.length || busy) return;
      setError(null);
      setBusy(files.length === 1 ? files[0]!.name : `${files.length} files`);
      handToCrate(files).then(
        () => router.push("/app/?shared=1"),
        () => {
          setBusy(null);
          setError("That file couldn't be read. Try choosing it again.");
        },
      );
    };
  });

  useEffect(() => {
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      depth++;
      setOver(true);
      router.prefetch("/app/");
    };
    const move = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!has(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const folder = [...(e.dataTransfer?.items ?? [])].some((i) => i.webkitGetAsEntry?.()?.isDirectory);
      if (folder) return setError("Folders can't be dropped here yet. Drop the files, or open Crate and add the folder there.");
      open.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", move);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", move);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [router]);

  const field = (
    <input
      ref={input}
      type="file"
      multiple
      accept={accept}
      tabIndex={-1}
      aria-label={`Choose your ${what}`}
      className="sr-only"
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        open.current(files);
      }}
    />
  );
  const tryIt = (
    <Link href="/app/?sample" className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-white underline underline-offset-2 outline-none focus-visible:shadow-focus">
      <FolderHeart size={13} aria-hidden /> Try sample files
    </Link>
  );

  if (children)
    return (
      <div className={className}>
        <div className="flex flex-wrap items-center justify-center gap-3.5">
          <button type="button" onClick={() => input.current?.click()} onPointerEnter={ready} onFocus={ready} disabled={!!busy} aria-busy={!!busy} className="site-btn site-btn-white max-w-full">
            <Upload size={17} aria-hidden className="shrink-0" />
            <span className="truncate">{busy ? `Opening ${busy}…` : `Open my ${what} now`}</span>
          </button>
          {children}
        </div>
        {error ? (
          <p role="alert" className="mt-4 text-[14px] text-[#FFC9C9]">
            {error}
          </p>
        ) : null}
        <p className="mt-5 text-[13.5px] text-white/85">
          Can&apos;t open the file they sent you? <span className="pointer-coarse:hidden">Drop it anywhere on this page, free. </span>
          <span className="hidden pointer-coarse:inline">Open it here, free. </span>
          {sample ? tryIt : null}
        </p>
        {over ? (
          <div aria-hidden className="pointer-events-none fixed inset-3 z-[var(--z-toast)] grid place-items-center rounded-[28px] border-2 border-dashed border-white/80 bg-[#0B1FC4]/80">
            <p className="text-[clamp(22px,3vw,36px)] font-medium tracking-[-0.03em] text-white">Let go to open it in Crate</p>
          </div>
        ) : null}
        {field}
      </div>
    );

  return (
    <div className={cx("site-lens w-full rounded-[24px] border p-2", className)}>
      <div data-over={over || undefined} className="site-drop flex flex-col items-center gap-4 rounded-[17px] px-5 py-7 text-center sm:py-8">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onPointerEnter={ready}
          onFocus={ready}
          disabled={!!busy}
          aria-busy={!!busy}
          className="inline-flex h-12 max-w-full items-center gap-2.5 rounded-[14px] bg-white px-6 text-[15px] font-semibold text-[#0A0A0A] outline-none transition-[background-color,scale] hover:bg-white/85 focus-visible:shadow-focus active:scale-[0.97] disabled:opacity-85"
        >
          <Upload size={17} aria-hidden className="shrink-0" />
          <span className="truncate">{busy ? `Opening ${busy}…` : `Choose your ${what}`}</span>
        </button>
        <p className="text-[15px] text-white/80">
          <span className="pointer-coarse:hidden">{over ? "Let go to open it in Crate" : "or drop it anywhere on this page"}</span>
          <span className="hidden pointer-coarse:inline">It opens right here, on your phone or tablet</span>
        </p>
        {error ? (
          <p role="alert" className="text-[14px] text-[#FFB4B4]">
            {error}
          </p>
        ) : null}
        <p className="text-[13px] text-white/65">
          Read your first three files with no account. Nothing is uploaded.
          {sample ? (
            <>
              {" "}
              {tryIt}
            </>
          ) : null}
        </p>
      </div>
      {field}
    </div>
  );
}
