"use client";

import { splitName, uniqueName, type FileRecord } from "@crate/file-core";
import { Button, Dialog, useToast } from "@crate/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import type { Deck } from "@/lib/slides/outline";
import { PDF_COPY_LIMITS } from "@/lib/slides/to-pdf";

/** Makes the PDF copy next to the presentation and opens it. */
export function usePdfCopy(file: FileRecord) {
  const { createFile, snapshot } = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (deck: Deck, html: string[] | null) => {
    setBusy(true);
    try {
      const { presentationToPdf } = await import("@/lib/slides/to-pdf");
      const base = splitName(file.name).base;
      const r = await presentationToPdf(deck, html, base);
      const name = uniqueName(`${base}.pdf`, takenNames(snapshot, file.folderId));
      const created = await createFile(name, file.folderId, new Blob([r.pdf], { type: "application/pdf" }));
      toast.show({
        message: r.textOnly
          ? `Made “${name}”. ${r.textOnly === deck.slides.length ? "This browser can't draw slides into a PDF, so every page has the slide's text and tables" : `${r.textOnly} slides are text only`}. “${file.name}” is unchanged.`
          : `Made “${name}”, one page per slide. “${file.name}” is unchanged.`,
        duration: 9000,
      });
      router.push(fileHref(created.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a PDF copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** Explains what a PDF copy keeps, then makes it. */
export function PdfCopyDialog({ file, onClose, onConfirm, busy }: { file: FileRecord; onClose: () => void; onConfirm: () => void; busy: boolean }) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Make a PDF copy"
      description={`A new PDF next to “${file.name}”, one page per slide.`}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={onConfirm}>
            {busy ? "Making the PDF…" : "Make PDF copy"}
          </Button>
        </>
      }
    >
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
        {PDF_COPY_LIMITS.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </Dialog>
  );
}
