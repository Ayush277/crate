"use client";

import { Button, cx, inputClass, Segmented } from "@crate/ui";
import { Loader2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useId, useState } from "react";
import { fillForm, formatBytes, picturesToPdf, readForm, tidy, type FormField, type FormValues } from "@/lib/pdf/forms";
import { PdfToolError } from "@/lib/pdf/tools";

type Save = (outputs: { name: string; bytes: Uint8Array }[]) => Promise<void>;
const message = (e: unknown) => (e instanceof PdfToolError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : "unknown error"}.`);

/** Field names in PDFs are often paths like "form1[0].page1[0].Name[0]": show the last readable part. */
function label(name: string): string {
  const last = name.split(".").pop() ?? name;
  const text = last.replace(/\[\d+\]$/, "").replace(/[_-]+/g, " ").trim() || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function FormPanel({ bytes, name, save, onClose }: { bytes: Uint8Array; name: string; save: Save; onClose: () => void }) {
  const id = useId();
  const [form, setForm] = useState<{ fields: FormField[]; xfa: boolean } | { error: string } | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readForm(bytes).then(
      (f) => !cancelled && setForm(f),
      (e: unknown) => !cancelled && setForm({ error: message(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [bytes]);

  if (!form)
    return (
      <p className="flex items-center gap-2 text-sm text-ink-2">
        <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Looking for form fields…
      </p>
    );
  if ("error" in form)
    return (
      <p role="alert" className="text-sm text-danger">
        {form.error}
      </p>
    );
  if (!form.fields.length)
    return (
      <p className="text-sm text-ink-2">
        {form.xfa
          ? "This form is an XFA form (made with Adobe LiveCycle), which Crate can't fill. Adobe Acrobat Reader can."
          : "This PDF has no fillable fields. To write on a flat form, open the PDF and use Annotate to add text."}
      </p>
    );

  const value = (f: FormField) => (f.name in values ? values[f.name]! : f.value);
  const set = (f: FormField, v: string | boolean) => setValues((s) => ({ ...s, [f.name]: v }));
  const changed = Object.keys(values).length > 0;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await save([{ name: `${name} (filled).pdf`, bytes: await fillForm(bytes, values, flatten) }]);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-2">
        {form.fields.length} {form.fields.length === 1 ? "field" : "fields"}
        {form.xfa ? ". This PDF also has an XFA form; the filled copy drops it so every viewer shows your answers." : "."}
      </p>
      <div className="grid max-h-[46vh] grid-cols-1 gap-x-4 gap-y-3 overflow-auto p-1 sm:grid-cols-2">
        {form.fields.map((f, i) => {
          const fid = `${id}-${i}`;
          const text = label(f.name);
          if (f.kind === "checkbox")
            return (
              <label key={f.name} className={cx("flex items-center gap-2 text-sm text-ink", f.readOnly && "opacity-60")} title={f.name}>
                <input type="checkbox" checked={value(f) === true} disabled={f.readOnly} onChange={(e) => set(f, e.target.checked)} className="size-4 accent-[var(--accent)]" />
                {text}
              </label>
            );
          return (
            <div key={f.name} className={cx("flex flex-col gap-1", f.kind === "text" && f.multiline && "sm:col-span-2")}>
              <label htmlFor={fid} className="text-xs font-medium text-ink-2" title={f.name}>
                {text}
                {f.readOnly ? <span className="font-normal text-ink-3"> · locked</span> : null}
              </label>
              {f.kind === "text" ? (
                f.multiline ? (
                  <textarea id={fid} rows={3} value={String(value(f))} disabled={f.readOnly} maxLength={f.maxLength ?? undefined} onChange={(e) => set(f, e.target.value)} className={cx(inputClass, "h-auto py-1.5")} />
                ) : (
                  <input id={fid} value={String(value(f))} disabled={f.readOnly} maxLength={f.maxLength ?? undefined} onChange={(e) => set(f, e.target.value)} className={inputClass} />
                )
              ) : (
                <select id={fid} value={String(value(f))} disabled={f.readOnly} onChange={(e) => set(f, e.target.value)} className={inputClass}>
                  <option value="">—</option>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        <span>
          Lock the answers
          <span className="block text-xs text-ink-2">Makes them part of the page so they can&apos;t be changed. Some offices ask for this.</span>
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => void run()} disabled={busy || (!changed && !flatten)} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined}>
          Save filled copy
        </Button>
      </div>
    </div>
  );
}

type How = "tidy" | "screen" | "print";
const HOW: Record<How, { label: string; hint: string }> = {
  tidy: { label: "Tidy", hint: "Packs the file's structure tighter. Text, links and forms stay as they are. Helps most with PDFs made by older software; pictures aren't touched." },
  print: { label: "Smaller", hint: "Redraws every page as a picture at 150 dpi, which still prints well. Text can no longer be selected or searched, and forms and links are lost." },
  screen: { label: "Smallest", hint: "Redraws every page as a picture at 96 dpi, for reading on screen and email. Text can no longer be selected or searched, and forms and links are lost." },
};
const MAX_PICTURE_PAGES = 300;

async function pagesAsPictures(doc: PDFDocumentProxy, dpi: number, onPage: (n: number) => void): Promise<Uint8Array> {
  const pages: { jpeg: Uint8Array; width: number; height: number }[] = [];
  const canvas = document.createElement("canvas");
  for (let i = 1; i <= doc.numPages; i++) {
    onPage(i);
    const page = await doc.getPage(i);
    const size = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: dpi / 72 });
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport: vp }).promise;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.72));
    if (!blob) throw new PdfToolError(`Page ${i} couldn't be drawn.`);
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: size.width, height: size.height });
    page.cleanup();
  }
  canvas.width = canvas.height = 0;
  return picturesToPdf(pages);
}

export function SmallerPanel({ bytes, doc, name, save, onClose }: { bytes: Uint8Array; doc: PDFDocumentProxy; name: string; save: Save; onClose: () => void }) {
  const [how, setHow] = useState<How>("tidy");
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ how: How; bytes: Uint8Array } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tooMany = how !== "tidy" && doc.numPages > MAX_PICTURE_PAGES;

  const make = async () => {
    setError(null);
    setResult(null);
    setBusy("Working…");
    try {
      const out = how === "tidy" ? await tidy(bytes) : await pagesAsPictures(doc, how === "print" ? 150 : 96, (n) => setBusy(`Drawing page ${n} of ${doc.numPages}…`));
      setResult({ how, bytes: out });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const saved = result ? 1 - result.bytes.length / bytes.length : 0;
  return (
    <div className="flex flex-col gap-3">
      <Segmented<How>
        label="How"
        value={how}
        onValueChange={(v) => {
          setHow(v);
          setResult(null);
        }}
        options={(Object.keys(HOW) as How[]).map((k) => ({ value: k, label: HOW[k].label }))}
      />
      <p className="text-xs text-ink-2">{HOW[how].hint}</p>
      {tooMany ? <p className="text-xs text-danger">This PDF has {doc.numPages} pages; Crate redraws at most {MAX_PICTURE_PAGES}. Split it first, or use Tidy.</p> : null}
      <p className="text-sm text-ink" role="status">
        Now {formatBytes(bytes.length)}
        {result ? (
          saved > 0.02 ? (
            <>
              {" "}
              → <strong>{formatBytes(result.bytes.length)}</strong> ({Math.round(saved * 100)}% smaller)
            </>
          ) : (
            <span className="text-ink-2"> · {HOW[result.how].label} didn&apos;t make it smaller{result.how === "tidy" ? ". Try Smaller, which redraws the pages." : ", so there's nothing to save."}</span>
          )
        ) : null}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="ghost" onClick={onClose} disabled={!!busy}>
          Cancel
        </Button>
        {result && saved > 0.02 ? (
          <Button variant="primary" onClick={() => void save([{ name: `${name} (smaller).pdf`, bytes: result.bytes }])}>
            Save smaller copy
          </Button>
        ) : (
          <Button variant="primary" onClick={() => void make()} disabled={!!busy || tooMany} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined}>
            {busy ?? "Make smaller"}
          </Button>
        )}
      </div>
    </div>
  );
}
