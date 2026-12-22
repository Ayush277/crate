"use client";

import { splitName, uniqueName } from "@crate/file-core";
import { Button, Dialog, useToast } from "@crate/ui";
import { EditorContent, useEditor } from "@tiptap/react";
import { FilePen, Pencil } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { Meta, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { ViewerSkeleton } from "@/components/viewers/skeleton";
import { DOC_EXT, docExtensions, serializeDoc } from "@/lib/docs/schema";
import { importDocx, type WordImport } from "@/lib/docs/word";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";

const DocEditor = dynamic(() => import("./doc-editor"), { ssr: false });


/**
 * Word documents are shown by converting them (Mammoth) and loading the result into the document
 * schema, which drops anything it doesn't know, scripts included. The file changes only after the
 * person chooses Edit and agrees to what rebuilding it loses.
 */
export default function DocxViewer({ file, blob, onReload, editable = false }: ViewerProps & { onReload?: () => void; editable?: boolean }) {
  const [result, setResult] = useState<WordImport | { error: string } | null>(null);
  const [mode, setMode] = useState<"preview" | "ask" | "edit">("preview");
  const { createFile, snapshot } = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const editCopy = async () => {
    try {
      const name = uniqueName(`${splitName(file.name).base} (edited).docx`, takenNames(snapshot, file.folderId));
      const copy = await createFile(name, file.folderId, blob);
      toast.show({ message: `Made “${name}”. Choose Edit there to change it.` });
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };
  /** Shown here but not saved back here: OpenDocument text and Word files from before 2007. */
  const old = file.formatId === "doc";
  const odt = file.formatId === "odt" || old;
  useEffect(() => {
    let cancelled = false;
    blob
      .arrayBuffer()
      .then(async (b) => (old ? (await import("@/lib/legacy/doc")).readDoc(new Uint8Array(b)) : odt ? (await import("@/lib/odf/text")).readOdt(new Uint8Array(b)) : importDocx(new Uint8Array(b))))
      .then(
        (r) => !cancelled && setResult(r),
        (e) => !cancelled && setResult({ error: e instanceof Error ? e.message : "Unknown error" }),
      );
    return () => {
      cancelled = true;
    };
  }, [blob, odt, old]);

  if (result === null) return <ViewerSkeleton label="Converting for preview…" />;
  if ("error" in result) {
    return (
      <ViewerError file={file} title={old ? "This old Word document couldn't be read" : odt ? "This OpenDocument text couldn't be read" : "This Word document couldn't be read"}>
        {odt ? result.error : <>It may be damaged, password-protected, or an older .doc file renamed to .docx. ({result.error})</>}
      </ViewerError>
    );
  }
  if (mode === "edit") return <DocEditor file={file} blob={blob} onReload={onReload ?? (() => undefined)} format="docx" />;
  return (
    <>
      <Preview file={file} result={result} onEdit={editable && !odt ? () => setMode("ask") : undefined} />
      <Dialog
        open={mode === "ask"}
        onOpenChange={(o) => !o && setMode("preview")}
        title={`Edit “${file.name}” here?`}
        description="Crate saves your changes back into this Word file and keeps everything you don't change exactly as Word wrote it."
        footer={
          <>
            <Button variant="ghost" onClick={() => setMode("preview")}>
              Cancel
            </Button>
            <Button onClick={() => void editCopy()}>Edit a copy</Button>
            <Button variant="primary" onClick={() => setMode("edit")}>
              Edit this file
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">
          Styles, page setup, headers and footers, footnotes, comments, tracked changes, pictures, text boxes, charts and fields all stay. You can edit headers, footers
          and footnotes, resize and move pictures, and accept or reject tracked changes. Fields, text boxes and charts show as locked pieces: you can type around
          them, move or delete them, but not change what&apos;s inside. A
          paragraph you edit keeps its style and its text formatting. Earlier versions are in Details → Version history.
        </p>
      </Dialog>
    </>
  );
}

function Preview({ file, result, onEdit }: { file: ViewerProps["file"]; result: WordImport; onEdit?: () => void }) {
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

  const old = file.formatId === "doc";
  const odt = file.formatId === "odt" || old;
  /** An .odt or .doc can't be saved back here, so it's edited as a Word file made next to it. */
  const wordCopy = async () => {
    if (!editor) return;
    setBusy(true);
    try {
      const base = splitName(file.name).base;
      const { exportDocx } = await import("@/lib/docs/word");
      const content = editor.getJSON();
      const { blob } = await exportDocx(result.page ? { ...content, attrs: { ...content.attrs, page: result.page } } : content, base);
      const copy = await createFile(uniqueName(`${base}.docx`, takenNames(snapshot, file.folderId)), file.folderId, blob);
      toast.show({ message: `Made “${copy.name}”, a Word copy. Choose Edit there to change it. “${file.name}” is unchanged.` });
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
      setBusy(false);
    }
  };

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
      findable
      toolbar={
        <>
          <Meta>Preview · converted from {old ? "Word 97–2003" : odt ? "OpenDocument" : "Word"}</Meta>
          <span className="flex-1" />
          {onEdit ? (
            <Button size="sm" variant="primary" icon={<Pencil size={14} aria-hidden />} onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          {odt ? (
            <Button size="sm" variant="primary" icon={<Pencil size={14} aria-hidden />} disabled={busy || !editor} onClick={() => void wordCopy()}>
              Edit a Word copy
            </Button>
          ) : null}
          <Button size="sm" variant={onEdit || odt ? "ghost" : "primary"} icon={<FilePen size={14} aria-hidden />} disabled={busy || !editor} onClick={() => void convert()}>
            Convert to Crate document
          </Button>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <div data-reader-hide className="shrink-0">
        <ViewerNotice tone={result.notKept.length ? "warn" : "info"}>
          A simplified view. Converting keeps headings, text styles, lists, links, tables and images; the original file isn&apos;t changed.
          {result.notKept.length ? ` Not kept from this file: ${result.notKept.join("; ")}.` : ""}
        </ViewerNotice>
        {result.warnings.length ? (
          <details data-find-skip className="shrink-0 border-b border-line-subtle bg-sunken px-3 py-2 text-xs text-ink-2">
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
        </div>
        <div data-reader-scroll="text" className="min-h-0 flex-1 overflow-auto outline-none" role="document" aria-label={`Contents of ${file.name}`} tabIndex={0}>
          {editor ? <EditorContent editor={editor} /> : null}
        </div>
      </div>
    </ViewerFrame>
  );
}
