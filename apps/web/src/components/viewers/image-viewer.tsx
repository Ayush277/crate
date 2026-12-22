"use client";

import { cx, IconButton } from "@crate/ui";
import { CopyText } from "./copy-text";
import { openPicture, toBlob, drawAt } from "@/lib/tools/picture";
import { FlipHorizontal2, FlipVertical2, Maximize2, RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CodeView } from "./code-view";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, ViewSwitch, type ViewerProps } from "./frame";
import { useDecoded } from "./text-viewer";

const mimeFor: Record<string, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/**
 * Images, including SVG, are shown through <img>. In that context browsers never run SVG scripts
 * or fetch external resources, so a hostile SVG can't do anything.
 */
export default function ImageViewer({ file, blob }: ViewerProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [fit, setFit] = useState(true);
  /** View only: rotating or flipping here never changes the file. */
  const [turn, setTurn] = useState({ deg: 0, fx: false, fy: false });
  const stage = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"image" | "source">("image");
  const svg = file.formatId === "svg";

  useEffect(() => {
    // An object URL is an external resource: create it here and revoke it on cleanup.
    let cancelled = false;
    if (file.formatId === "heic") {
      let made = "";
      openPicture(blob)
        .then(async (p) => {
          const jpeg = await toBlob(drawAt(p, p.width, p.height), "image/jpeg", 0.92);
          if (cancelled) return;
          made = URL.createObjectURL(jpeg);
          setSize({ w: p.width, h: p.height });
          setUrl(made);
        })
        .catch(() => !cancelled && setFailed(true));
      return () => {
        cancelled = true;
        URL.revokeObjectURL(made);
      };
    }
    const u = URL.createObjectURL(new Blob([blob], { type: mimeFor[file.formatId] ?? "application/octet-stream" }));
    setUrl(u); // eslint-disable-line react-hooks/set-state-in-effect
    // <img> reports success for a truncated raster once its header is read and draws nothing.
    // createImageBitmap decodes every pixel, so it rejects those. (SVG isn't accepted by it, so SVG relies on <img>.)
    if (file.formatId !== "svg") {
      createImageBitmap(blob).then(
        (bm) => {
          if (!cancelled) setSize({ w: bm.width, h: bm.height });
          bm.close();
        },
        () => !cancelled && setFailed(true),
      );
    }
    return () => {
      cancelled = true;
      URL.revokeObjectURL(u);
    };
  }, [blob, file.formatId]);

  if (failed && mode === "image") {
    return (
      <ViewerError file={file} title="This image couldn't be decoded">
        It may be damaged, incomplete, or use a variant your browser doesn&apos;t support.
        {svg ? " You can still read its source." : ""}
        {svg ? (
          <span className="mt-3 block">
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => setMode("source")}>
              Show SVG source
            </button>
          </span>
        ) : null}
      </ViewerError>
    );
  }

  return (
    <ViewerFrame
      toolbar={
        <>
          {svg ? (
            <>
              <ViewSwitch label="SVG view" value={mode} onChange={setMode} options={[["image", "Image"], ["source", "Source"]]} />
              <Sep />
            </>
          ) : null}
          {!size && file.formatId === "heic" ? <Meta>Opening the iPhone photo…</Meta> : null}
          {size ? <Meta>{`${size.w.toLocaleString()} × ${size.h.toLocaleString()} px`}</Meta> : null}
          <span className="flex-1" />
          {mode === "image" ? (
            <>
              {svg ? null : <CopyText file={file} blob={blob} />}
              <IconButton label="Rotate left" size="sm" onClick={() => setTurn((t) => ({ ...t, deg: t.deg - 90 }))}>
                <RotateCcw size={14} aria-hidden />
              </IconButton>
              <IconButton label="Rotate right" size="sm" onClick={() => setTurn((t) => ({ ...t, deg: t.deg + 90 }))}>
                <RotateCw size={14} aria-hidden />
              </IconButton>
              <IconButton label="Flip horizontally" size="sm" aria-pressed={turn.fx} onClick={() => setTurn((t) => ({ ...t, fx: !t.fx }))}>
                <FlipHorizontal2 size={14} aria-hidden />
              </IconButton>
              <IconButton label="Flip vertically" size="sm" aria-pressed={turn.fy} onClick={() => setTurn((t) => ({ ...t, fy: !t.fy }))}>
                <FlipVertical2 size={14} aria-hidden />
              </IconButton>
              <IconButton label="Full screen" size="sm" onClick={() => void stage.current?.requestFullscreen?.().catch(() => undefined)}>
                <Maximize2 size={14} aria-hidden />
              </IconButton>
              <Sep />
            </>
          ) : null}
          {mode === "image" ? (
            <ToolbarToggle pressed={fit} onClick={() => setFit(!fit)}>
              {fit ? "Fit to window" : "Actual size"}
            </ToolbarToggle>
          ) : null}
        </>
      }
    >
      {mode === "source" ? <SvgSource {...{ file, blob }} /> : (
        <div
          ref={stage}
          tabIndex={0}
          role="region"
          aria-label={`Image ${file.name}`}
          className={cx("crate-checker h-full overflow-auto outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]", fit && "grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center p-4")}
        >
          {url ? (
            <img
              src={url}
              alt={file.name}
              draggable={false}
              onLoad={(e) => svg && setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => setFailed(true)}
              className={cx("block select-none", fit ? "max-h-full max-w-full object-contain" : "max-w-none")}
              style={{ ...(fit ? {} : { imageRendering: "auto" as const }), transform: `rotate(${turn.deg}deg) scale(${turn.fx ? -1 : 1}, ${turn.fy ? -1 : 1})`, transition: "transform 180ms ease" }}
            />
          ) : null}
        </div>
      )}
    </ViewerFrame>
  );
}

function SvgSource({ file, blob }: { file: ViewerProps["file"]; blob: Blob }) {
  const d = useDecoded(blob);
  if (d === null) return <p className="p-6 text-sm text-ink-3">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/<script|\bon[a-z]+\s*=/i.test(d.text) ? <ViewerNotice tone="warn">This SVG contains scripts or event handlers. Crate never runs them.</ViewerNotice> : null}
      <div className="min-h-0 flex-1">
        <CodeView text={d.text} language="xml" label={`Source of ${file.name}`} />
      </div>
    </div>
  );
}
