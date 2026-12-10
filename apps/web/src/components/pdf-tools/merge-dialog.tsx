"use client";

import { validateName, type FileRecord } from "@crate/file-core";
import { Button, Dialog, IconButton, TextField, useToast } from "@crate/ui";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { LocationField } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { fileHref } from "@/lib/places";
import { merge, PdfToolError } from "@/lib/pdf/tools";

/** Joins whole PDFs, in the order shown, into one new PDF. The originals stay as they are. */
export default function MergeDialog({ files, onClose }: { files: FileRecord[]; onClose: () => void }) {
  const { getBytes, createFile } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [order, setOrder] = useState(files);
  const [name, setName] = useState("Merged");
  const [target, setTarget] = useState<string | null>(files[0]?.folderId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const move = (i: number, to: number) => {
    const next = [...order];
    const [f] = next.splice(i, 1);
    next.splice(to, 0, f!);
    setOrder(next);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const base = name.trim().replace(/\.pdf$/i, "");
    const problem = validateName(base);
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      const inputs = [];
      for (const f of order) {
        const blob = await getBytes(f);
        if (!blob) throw new PdfToolError(`“${f.name}” is missing from the library.`);
        inputs.push({ name: f.name, bytes: new Uint8Array(await blob.arrayBuffer()) });
      }
      const bytes = await merge(inputs);
      const made = await createFile(`${base}.pdf`, target, new Blob([bytes as BlobPart], { type: "application/pdf" }));
      onClose();
      toast.show({ message: `Saved “${made.name}”. The ${order.length} originals are unchanged.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
    } catch (err) {
      setError(err instanceof PdfToolError ? err.message : `Couldn't merge: ${err instanceof Error ? err.message : "unknown error"}.`);
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={`Merge ${files.length} PDFs`}
      description="Makes one new PDF with every page, in this order. Bookmarks aren't kept."
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="merge-form" disabled={busy} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined}>
            Merge
          </Button>
        </>
      }
    >
      <form id="merge-form" onSubmit={submit} className="flex flex-col gap-3">
        <ol aria-label="Order" className="max-h-[40vh] divide-y divide-line-subtle overflow-auto rounded-md border border-line-subtle">
          {order.map((f, i) => (
            <li key={f.id} className="flex items-center gap-2 px-3 py-1.5">
              <span className="w-5 text-right text-xs text-ink-3">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <IconButton label={`Move ${f.name} earlier`} size="sm" disabled={i === 0} onClick={() => move(i, i - 1)}>
                <ArrowUp size={14} aria-hidden />
              </IconButton>
              <IconButton label={`Move ${f.name} later`} size="sm" disabled={i === order.length - 1} onClick={() => move(i, i + 1)}>
                <ArrowDown size={14} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ol>
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1">
            <TextField label="Name" value={name} error={error} onChange={(e) => setName(e.target.value)} />
          </div>
          <span className="pb-2 font-mono text-sm text-ink-3">.pdf</span>
        </div>
        <LocationField value={target} onChange={setTarget} />
      </form>
    </Dialog>
  );
}
