"use client";

import { splitName, validateName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, TextField, useToast } from "@crate/ui";
import { Loader2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { LocationField } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { ConvertError, convert, imagesToPdf, targetsFor, type Output, type Target, type TargetId } from "@/lib/convert/convert";
import { fileHref } from "@/lib/places";

/** Targets every selected file can be converted to. */
export function sharedTargets(files: FileRecord[]): Target[] {
  const [first, ...rest] = files.map((f) => targetsFor(f.formatId));
  if (!first) return [];
  return first.filter((t) => rest.every((list) => list.some((x) => x.id === t.id)));
}

type Phase = { step: "choose" } | { step: "working"; done: number; total: number; label: string } | { step: "done"; made: FileRecord[]; notes: string[] };

/** Converts files into new ones. The sources are only read. */
export default function ConvertDialog({ files, onClose }: { files: FileRecord[]; onClose: () => void }) {
  const lib = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const targets = useMemo(() => sharedTargets(files), [files]);
  const [target, setTarget] = useState<TargetId | null>(targets[0]?.id ?? null);
  const single = files.length === 1 ? files[0]! : null;
  const t = targets.find((x) => x.id === target) ?? null;
  const imagesToOne = files.length > 1 && t?.id === "pdf";
  const [combine, setCombine] = useState(true);
  const [name, setName] = useState(single ? splitName(single.name).base : "Images");
  const [location, setLocation] = useState<string | null>(files[0]?.folderId ?? null);
  const manyOutputs = !!t?.perPage || (files.length > 1 && !(imagesToOne && combine));
  const [inFolder, setInFolder] = useState(true);
  const [folderName, setFolderName] = useState(single ? `${splitName(single.name).base} (pages)` : "Converted");
  const [phase, setPhase] = useState<Phase>({ step: "choose" });
  const [error, setError] = useState<string | null>(null);
  const oneName = !manyOutputs;

  const run = async (e: FormEvent) => {
    e.preventDefault();
    if (!t) return;
    const base = name.trim().replace(new RegExp(`\\.${t.ext}$`, "i"), "");
    if (oneName) {
      const problem = validateName(base);
      if (problem) return setError(problem);
    }
    setError(null);
    const notes: string[] = [];
    let outputs: Output[] = [];
    try {
      const bytes = async (f: FileRecord) => {
        const b = await lib.getBytes(f);
        if (!b) throw new ConvertError(`“${f.name}” is missing from the library.`);
        return b;
      };
      if (imagesToOne && combine) {
        setPhase({ step: "working", done: 0, total: files.length, label: "Adding images" });
        const list = [];
        for (const f of files) list.push({ formatId: f.formatId, blob: await bytes(f) });
        outputs = [{ name: `${base}.pdf`, blob: await imagesToPdf(list, (done, total) => setPhase({ step: "working", done, total, label: "Adding images" })) }];
      } else {
        for (const [i, f] of files.entries()) {
          const label = files.length > 1 ? `Converting “${f.name}”` : t.perPage ? "Making page images" : "Converting";
          setPhase({ step: "working", done: files.length > 1 ? i : 0, total: files.length > 1 ? files.length : 1, label });
          const r = await convert(f, await bytes(f), t.id, files.length > 1 ? undefined : (done, total) => setPhase({ step: "working", done, total, label }));
          notes.push(...r.notes.map((n) => (files.length > 1 ? `${f.name}: ${n}` : n)));
          outputs.push(...r.outputs);
        }
        if (oneName && outputs.length === 1) outputs[0] = { ...outputs[0]!, name: `${base}.${t.ext}` };
      }
      setPhase({ step: "working", done: 0, total: outputs.length, label: "Saving" });
      let folderId = location;
      if (manyOutputs && inFolder) {
        const made = await lib.createFolder(folderName.trim() || "Converted", location);
        if ("error" in made) throw new ConvertError(made.error);
        folderId = made.id;
      }
      const made: FileRecord[] = [];
      for (const [i, o] of outputs.entries()) {
        made.push(await lib.createFile(o.name, folderId, o.blob));
        setPhase({ step: "working", done: i + 1, total: outputs.length, label: "Saving" });
      }
      if (notes.length) setPhase({ step: "done", made, notes });
      else {
        onClose();
        toast.show(
          made.length === 1
            ? { message: `Saved “${made[0]!.name}”. The original is unchanged.`, action: { label: "Open", onClick: () => navigate(fileHref(made[0]!.id)) } }
            : { message: `Saved ${made.length} files. The original${files.length > 1 ? "s are" : " is"} unchanged.` },
        );
      }
    } catch (err) {
      setError(err instanceof ConvertError ? err.message : `The conversion failed: ${err instanceof Error ? err.message : "unknown error"}. The original is unchanged.`);
      setPhase({ step: "choose" });
    }
  };

  const working = phase.step === "working";
  const title = single ? `Convert “${single.name}”` : `Convert ${files.length} files`;

  if (phase.step === "done") {
    return (
      <Dialog
        open
        onOpenChange={(o) => !o && onClose()}
        title={phase.made.length === 1 ? `Saved “${phase.made[0]!.name}”` : `Saved ${phase.made.length} files`}
        description="The original is unchanged. Some things couldn't be carried over:"
        width={520}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            {phase.made.length === 1 ? (
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  navigate(fileHref(phase.made[0]!.id));
                }}
              >
                Open
              </Button>
            ) : null}
          </>
        }
      >
        <ul className="max-h-[40vh] list-disc overflow-auto pl-5 text-ink-2">
          {phase.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !working && onClose()}
      title={title}
      description="Makes new files on this device. Nothing is uploaded, and the original stays as it is."
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={working}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="convert-form" disabled={!t || working} icon={working ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined}>
            Convert
          </Button>
        </>
      }
    >
      {!targets.length ? (
        <p className="text-ink-2">{files.length > 1 ? "These files can't all be converted to the same format. Select files of one kind." : "Crate can't convert this kind of file yet."}</p>
      ) : (
        <form id="convert-form" onSubmit={run} className="flex flex-col gap-3">
          <fieldset disabled={working}>
            <legend className="mb-1 text-xs font-medium text-ink-2">Convert to</legend>
            <div role="radiogroup" aria-label="Convert to" className="flex max-h-[36vh] flex-col gap-1 overflow-auto">
              {targets.map((x) => (
                <label key={x.id} className={cx("flex cursor-pointer gap-2.5 rounded-md border px-3 py-2", target === x.id ? "border-accent bg-accent/5" : "border-line-subtle hover:bg-hover")}>
                  <input type="radio" name="target" className="mt-1 accent-[var(--color-accent)]" checked={target === x.id} onChange={() => setTarget(x.id)} />
                  <span>
                    <span className="font-medium">{x.label}</span> <span className="font-mono text-xs text-ink-3">.{x.ext}</span>
                    <span className="block text-xs text-ink-2">{x.note}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {imagesToOne ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={combine} disabled={working} onChange={(e) => setCombine(e.target.checked)} />
              One PDF with all {files.length} images, in the order selected
            </label>
          ) : null}
          {oneName && t ? (
            <div className="flex items-end gap-1.5">
              <div className="min-w-0 flex-1">
                <TextField label="Name" value={name} disabled={working} onChange={(e) => setName(e.target.value)} />
              </div>
              <span className="pb-2 font-mono text-sm text-ink-3">.{t.ext}</span>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={inFolder} disabled={working} onChange={(e) => setInFolder(e.target.checked)} />
                Put the new files in a new folder
              </label>
              {inFolder ? <TextField label="Folder name" value={folderName} disabled={working} onChange={(e) => setFolderName(e.target.value)} /> : null}
            </div>
          )}
          <LocationField value={location} onChange={setLocation} />
          {working ? (
            <div aria-live="polite">
              <p className="text-xs text-ink-2">
                {phase.label}
                {phase.total > 1 ? ` · ${phase.done} of ${phase.total}` : "…"}
              </p>
              <div role="progressbar" aria-label={phase.label} aria-valuemin={0} aria-valuemax={phase.total} aria-valuenow={phase.done} className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken">
                <div className="h-full bg-accent transition-[width]" style={{ width: `${phase.total ? (phase.done / phase.total) * 100 : 0}%` }} />
              </div>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </Dialog>
  );
}
