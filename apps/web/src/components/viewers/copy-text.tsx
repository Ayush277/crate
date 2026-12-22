"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button, Dialog, inputClass, useToast } from "@crate/ui";
import { Copy, FilePlus2, Loader2, ScanText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { fileHref } from "@/lib/places";
import { openPicture } from "@/lib/tools/picture";

/** "Copy text" on a picture: reads the words in it on this device, to copy or keep as a note. */
export function CopyText({ file, blob }: { file: FileRecord; blob: Blob }) {
  const { createFile, snapshot } = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = async () => {
    setBusy(true);
    try {
      const { ocrImage } = await import("@/lib/search/ocr");
      setText(await ocrImage(await openPicture(blob)));
    } catch (e) {
      toast.show({ message: `The text couldn't be read. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text ?? "");
      toast.show({ message: "Copied the text." });
      setText(null);
    } catch {
      toast.show({ message: "This browser didn't allow copying. Select the text and copy it instead.", tone: "danger" });
    }
  };
  const keep = async () => {
    try {
      // From a share link or a locked folder there's no folder to go beside.
      const here = snapshot.files.some((f) => f.id === file.id) ? file.folderId : null;
      const made = await createFile(`${splitName(file.name).base} text.txt`, here, new Blob([`${text}\n`], { type: "text/plain" }));
      router.push(fileHref(made.id));
    } catch (e) {
      toast.show({ message: `The note couldn't be saved. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };
  return (
    <>
      <Button size="sm" variant="ghost" disabled={busy} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <ScanText size={14} aria-hidden />} onClick={() => void read()}>
        {busy ? "Reading…" : "Copy text"}
      </Button>
      {text !== null ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setText(null)}
          title={text ? "Text in this picture" : "No text found"}
          description={text ? "Read on this device. Check names and numbers before you use them." : "Crate reads printed English text. Handwriting, other scripts and blurred pictures often can't be read."}
          width={560}
          {...(text
            ? {
                footer: (
                  <>
                    <Button variant="ghost" icon={<FilePlus2 size={14} aria-hidden />} onClick={() => void keep()}>
                      Save as a file
                    </Button>
                    <Button variant="primary" icon={<Copy size={14} aria-hidden />} onClick={() => void copy()}>
                      Copy all
                    </Button>
                  </>
                ),
              }
            : {})}
        >
          {text ? <textarea aria-label="Text" value={text} onChange={(e) => setText(e.target.value || " ")} rows={12} className={`${inputClass} h-auto py-2 leading-relaxed`} /> : null}
        </Dialog>
      ) : null}
    </>
  );
}
