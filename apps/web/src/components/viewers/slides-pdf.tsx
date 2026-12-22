"use client";

import { splitName, uniqueName, type FileRecord } from "@crate/file-core";
import { Button, Dialog, useToast } from "@crate/ui";
import { FileText, Presentation } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import type { Deck } from "@/lib/slides/outline";
import { PDF_COPY_LIMITS } from "@/lib/slides/to-pdf";

const ASKED_KEY = "crate.pptx.asked.v1";
const NEVER_KEY = "crate.pptx.neverAsk.v1";

/** Whether to ask how to open this presentation: once per file, unless turned off. */
export function shouldAskHowToOpen(fileId: string): boolean {
  try {
    if (localStorage.getItem(NEVER_KEY) === "1") return false;
    const asked = JSON.parse(localStorage.getItem(ASKED_KEY) ?? "[]") as string[];
    return !asked.includes(fileId);
  } catch {
    return false;
  }
}

function rememberAsked(fileId: string, never: boolean) {
  try {
    const asked = JSON.parse(localStorage.getItem(ASKED_KEY) ?? "[]") as string[];
    localStorage.setItem(ASKED_KEY, JSON.stringify([fileId, ...asked.filter((x) => x !== fileId)].slice(0, 500)));
    if (never) localStorage.setItem(NEVER_KEY, "1");
  } catch {
    /* private mode */
  }
}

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

/** Asked the first time a presentation opens: keep working on the .pptx, or make a PDF copy. */
export function OpenChoiceDialog({ file, editable, ready, busy, onEditor, onPdf }: { file: FileRecord; editable: boolean; ready: boolean; busy: boolean; onEditor: () => void; onPdf: () => void }) {
  const [never, setNever] = useState(false);
  const choose = (pdf: boolean) => {
    rememberAsked(file.id, never);
    if (pdf) onPdf();
    else onEditor();
  };
  const option = "flex w-full items-start gap-3 rounded-lg border border-line-subtle bg-surface p-3 text-left outline-none transition-shadow hover:shadow-2 focus-visible:shadow-focus disabled:opacity-50";
  return (
    <Dialog open onOpenChange={(o) => !o && choose(false)} title={`How do you want to open “${file.name}”?`} width={520}>
      <div className="flex flex-col gap-2">
        <button type="button" className={option} onClick={() => choose(false)} autoFocus>
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#D2602A]/10 text-[#D2602A]">
            <Presentation size={18} aria-hidden />
          </span>
          <span>
            <span className="block text-sm font-medium text-ink">PowerPoint {editable ? "editor" : "viewer"}</span>
            <span className="block text-xs text-ink-2">{editable ? "View, present and edit text, speaker notes and slide order. Saved back into the .pptx." : "View, present and read the outline."}</span>
          </span>
        </button>
        <button type="button" className={option} disabled={!ready || busy} onClick={() => choose(true)}>
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#C7372D]/10 text-[#C7372D]">
            <FileText size={18} aria-hidden />
          </span>
          <span>
            <span className="block text-sm font-medium text-ink">{busy ? "Making the PDF…" : ready ? "PDF copy" : "PDF copy (getting slides ready…)"}</span>
            <span className="block text-xs text-ink-2">A separate PDF, one page per slide, to read, mark up and share. Animations and video aren&apos;t kept, and the look may differ a little. The original file stays as it is.</span>
          </span>
        </button>
        <label className="mt-1 flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Don&apos;t ask again; always open presentations in the {editable ? "editor" : "viewer"}
        </label>
      </div>
    </Dialog>
  );
}
