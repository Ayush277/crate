"use client";

import { splitName, uniqueName } from "@crate/file-core";
import { Button, useToast } from "@crate/ui";
import { EditorContent, useEditor } from "@tiptap/react";
import { FilePen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { Meta, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { DOC_EXT, docExtensions, serializeDoc } from "@/lib/docs/schema";
import { importDocx, type WordImport } from "@/lib/docs/word";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";

/**
 * Word documents are shown by converting them (Mammoth) and loading the result into the document
 * schema, which drops anything it doesn't know, scripts included. The file itself is never changed.
 */
export default function DocxViewer({ file, blob }: ViewerProps) {
  const [result, setResult] = useState<WordImport | { error: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    blob
      .arrayBuffer()
      .then((b) => importDocx(new Uint8Array(b)))
      .then(
        (r) => !cancelled && setResult(r),
        (e) => !cancelled && setResult({ error: e instanceof Error ? e.message : "Unknown error" }),
      );
    return () => {
      cancelled = true;
    };
  }, [blob]);

  if (result === null) return <p className="p-6 text-sm text-ink-3" role="status">Converting for preview…</p>;
  if ("error" in result) {
    return (
      <ViewerError file={file} title="This Word document couldn't be read">
        It may be damaged, password-protected, or an older .doc file renamed to .docx. ({result.error})
      </ViewerError>
    );
  }
  return <Preview file={file} result={result} />;
}

function Preview({ file, result }: { file: ViewerProps["file"]; result: WordImport }) {
  const { createFile, snapshot } = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const editor = useEditor({
    extensions: docExtensions(),
    content: result.html,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: "crate-md crate-doc mx-auto max-w-[72ch] px-6 py-8", "aria-label": `Preview of ${file.name}` } },
  });

  const convert = async () => {
    if (!editor) return;
    setBusy(true);
    try {
      const name = uniqueName(`${splitName(file.name).base}.${DOC_EXT}`, takenNames(snapshot, file.folderId));
      const doc = await createFile(name, file.folderId, serializeDoc(editor.getJSON()));
      router.push(fileHref(doc.id));
    } catch (e) {
      toast.show({ message: `Couldn't convert. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
      setBusy(false);
    }
  };

  return (
    <ViewerFrame
      toolbar={
        <>
          <Meta>Preview · converted from Word</Meta>
          <span className="flex-1" />
          <Button size="sm" variant="primary" icon={<FilePen size={14} aria-hidden />} disabled={busy || !editor} onClick={() => void convert()}>
            Convert to Crate document
          </Button>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ViewerNotice>
          A simplified view. Converting keeps headings, text styles, lists, links, tables and images; the original file isn&apos;t changed.
          {result.notKept.length ? ` Not kept from this file: ${result.notKept.join("; ")}.` : ""}
        </ViewerNotice>
        {result.warnings.length ? (
          <details className="shrink-0 border-b border-line-subtle bg-sunken px-3 py-2 text-xs text-ink-2">
            <summary className="cursor-pointer font-medium text-ink">
              {result.warnings.length} conversion {result.warnings.length === 1 ? "note" : "notes"}
            </summary>
            <ul className="mt-1 list-disc pl-5">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="min-h-0 flex-1 overflow-auto" role="document" aria-label={`Contents of ${file.name}`} tabIndex={0}>
          {editor ? <EditorContent editor={editor} /> : null}
        </div>
      </div>
    </ViewerFrame>
  );
}
