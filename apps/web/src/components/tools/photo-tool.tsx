"use client";

import { formatBytes, splitName } from "@crate/file-core";
import { cx, Segmented, useToast } from "@crate/ui";
import { useEffect, useMemo, useState } from "react";
import { describeError } from "@/lib/library/import";
import { drawAt, fitJpeg, openPicture, type Fitted, type Picture } from "@/lib/tools/picture";
import { Field, panel, PickPicture, SaveResult, useBlobUrl } from "./common";

const LIMITS = [20, 50, 100, 200, 500];

/** A photo below a size limit, for forms that refuse anything larger. */
export default function PhotoTool() {
  const toast = useToast();
  const [src, setSrc] = useState<{ name: string; size: number; picture: Picture } | null>(null);
  const [kb, setKb] = useState("50");
  const [mode, setMode] = useState<"auto" | "exact">("auto");
  const [w, setW] = useState("");
  const [h, setH] = useState("");
  const [out, setOut] = useState<Fitted | null>(null);
  const url = useBlobUrl(out?.blob ?? null);
  const limit = Number(kb);
  const okLimit = Number.isFinite(limit) && limit >= 5 && limit <= 20_000;
  const size = useMemo(() => {
    const [a, b] = [Math.round(Number(w)), Math.round(Number(h))];
    return mode === "exact" ? (a >= 10 && b >= 10 && a <= 8000 && b <= 8000 ? { w: a, h: b } : null) : src ? { w: src.picture.width, h: src.picture.height } : null;
  }, [mode, w, h, src]);

  useEffect(() => {
    if (!src || !size || !okLimit) return;
    let gone = false;
    const timer = setTimeout(() => {
      // Sites count a KB as 1,000 or 1,024 bytes; staying under the smaller one passes both.
      const max = Math.floor(limit * 1000);
      const p = src.picture;
      const exact = mode === "exact";
      // With exact pixels the photo is cropped from the middle, never stretched.
      const k = Math.min(p.width / size.w, p.height / size.h);
      const crop = exact ? { x: (p.width - size.w * k) / 2, y: (p.height - size.h * k) / 2, w: size.w * k, h: size.h * k } : undefined;
      const start = exact ? 1 : Math.min(1, 3000 / Math.max(size.w, size.h));
      fitJpeg((a, b) => drawAt(p, a, b, crop), size.w * start, size.h * start, max, exact).then(
        (r) => !gone && setOut(r),
        (e) => !gone && toast.show({ message: describeError(e), tone: "danger" }),
      );
    }, 250);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [src, size, limit, okLimit, mode, toast]);

  const pick = async ([f]: { name: string; blob: Blob }[]) => {
    if (!f) return;
    try {
      setOut(null);
      setSrc({ name: splitName(f.name).base, size: f.blob.size, picture: await openPicture(f.blob) });
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PickPicture onPick={(f) => void pick(f)} label={src ? "Choose another" : "Choose a photo"} />
      {src ? (
        <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
          <div className={cx(panel, "flex flex-col gap-4 self-start")}>
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">No larger than</p>
              <div className="flex flex-wrap gap-1.5">
                {LIMITS.map((l) => (
                  <button key={l} type="button" aria-pressed={kb === String(l)} onClick={() => setKb(String(l))} className={cx("rounded-full border px-3 py-1 text-xs font-medium outline-none focus-visible:shadow-focus", kb === String(l) ? "border-accent bg-accent text-accent-ink" : "border-line-subtle text-ink-2 hover:bg-hover")}>
                    {l} KB
                  </button>
                ))}
              </div>
              <Field label="Or type a limit in KB" className="mt-3" inputMode="numeric" value={kb} aria-invalid={!okLimit || undefined} onChange={(e) => setKb(e.target.value)} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">Width and height</p>
              <Segmented label="Width and height" value={mode} onValueChange={setMode} options={[{ value: "auto", label: "Keep shape" }, { value: "exact", label: "Exact pixels" }]} />
              {mode === "exact" ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Field label="Width" inputMode="numeric" placeholder="200" value={w} onChange={(e) => setW(e.target.value)} />
                  <Field label="Height" inputMode="numeric" placeholder="230" value={h} onChange={(e) => setH(e.target.value)} />
                  <p className="col-span-2 text-xs text-ink-3">The edges are cut to fit; the photo isn&apos;t stretched.</p>
                </div>
              ) : null}
            </div>
          </div>
          <div className={cx(panel, "flex flex-col gap-3")}>
            {out && url ? (
              <>
                <img src={url} alt="Result" className="max-h-[380px] max-w-full self-start rounded-sm border border-line-subtle object-contain" />
                <p className="text-sm">
                  <strong>{formatBytes(out.blob.size)}</strong> · {out.width} × {out.height} px <span className="text-ink-3">(was {formatBytes(src.size)})</span>
                </p>
                {out.over ? (
                  <p role="alert" className="text-xs text-danger">
                    This is as small as it gets at these pixels, and it&apos;s still over {kb} KB. Use fewer pixels or a higher limit.
                  </p>
                ) : null}
                <SaveResult name={`${src.name} ${kb}KB.jpg`} blob={out.blob} />
              </>
            ) : (
              <p className="text-sm text-ink-2">{size && okLimit ? "Working…" : "Fill in the sizes to see the result."}</p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-3">The result is a JPG. The original stays as it is, and nothing is uploaded.</p>
      )}
    </div>
  );
}
