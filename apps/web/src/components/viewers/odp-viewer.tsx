"use client";

import { splitName, uniqueName } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { takenNames } from "@/lib/library/ops";
import type { DeckFromOdp } from "@/lib/odf/slides";
import { fileHref } from "@/lib/places";
import { ViewerError, type ViewerProps } from "./frame";
import SlidesViewer from "./slides-viewer";

/** OpenDocument presentations and old PowerPoint files (.ppt) are turned into a PowerPoint deck in memory, then shown like any other deck. */
export default function OdpViewer({ file, blob }: ViewerProps) {
  const [deck, setDeck] = useState<DeckFromOdp | { error: string } | null>(null);
  const { createFile, snapshot } = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const ppt = file.formatId === "ppt";
  useEffect(() => {
    let cancelled = false;
    blob
      .arrayBuffer()
      .then(async (b) => (ppt ? (await import("@/lib/legacy/ppt")).pptToPptx : (await import("@/lib/odf/slides")).odpToPptx)(new Uint8Array(b), splitName(file.name).base))
      .then(
        (d) => !cancelled && setDeck(d),
        (e) => !cancelled && setDeck({ error: e instanceof Error ? e.message : "Unknown error" }),
      );
    return () => {
      cancelled = true;
    };
  }, [blob, file.name, ppt]);

  if (deck === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading the slides…</p>;
  if ("error" in deck) return <ViewerError file={file} title={ppt ? "This old PowerPoint file couldn't be read" : "This OpenDocument presentation couldn't be read"}>{deck.error}</ViewerError>;

  const editCopy = async () => {
    try {
      const copy = await createFile(uniqueName(`${splitName(file.name).base}.pptx`, takenNames(snapshot, file.folderId)), file.folderId, deck.blob);
      toast.show({ message: `Made “${copy.name}”, a PowerPoint copy. “${file.name}” is unchanged.` });
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };
  return <SlidesViewer file={file} blob={deck.blob} onEditCopy={() => void editCopy()} note={deck.notKept.length ? `Not shown exactly as in this file: ${deck.notKept.join("; ")}.` : undefined} />;
}
