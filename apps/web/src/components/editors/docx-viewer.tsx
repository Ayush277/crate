"use client";

import { splitName, uniqueName } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, useToast } from "@crate/ui";
import { generateJSON, type JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { ChevronDown, Copy, FilePen, ListTree, Minus, Pencil, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { Meta, Sep, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { ViewerSkeleton } from "@/components/viewers/skeleton";
import { DEFAULT_PAGE, pageDims, readPage } from "@/lib/docs/page";
import { DOC_EXT, docExtensions, serializeDoc } from "@/lib/docs/schema";
import { importDocx, type WordImport } from "@/lib/docs/word";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { readLeft, saveLeft } from "@/lib/left-at";

const DocEditor = dynamic(() => import("./doc-editor"), { ssr: false });


/** What's shown: the file read piece by piece with its own look, or, if that fails, a plain conversion. */
interface Shown {
  content: JSONContent | string;
  /** The file's fonts, sizes and spacing, as CSS. */
  look: string;
  /** Read piece by piece, so editing keeps everything that isn't changed. */
  exact: boolean;
  /** The plain conversion, when that's what is shown. */
  plain: WordImport | null;
}

async function openWord(bytes: Uint8Array, kind: "docx" | "odt" | "doc"): Promise<Shown> {
  if (kind === "docx") {
    try {
      const [{ openDocxForEditing }, { wordLook }] = await Promise.all([import("@/lib/docs/word-keep"), import("@/lib/docs/word-look")]);
      const [{ content, base }, look] = await Promise.all([openDocxForEditing(bytes), wordLook(bytes).catch(() => "")]);
      return { content: base.page && !content.attrs?.page ? { ...content, attrs: { ...content.attrs, page: base.page } } : content, look, exact: true, plain: null };
    } catch {
      /* shown as a plain conversion instead */
    }
  }
  const plain = kind === "doc" ? (await import("@/lib/legacy/doc")).readDoc(bytes) : kind === "odt" ? (await import("@/lib/odf/text")).readOdt(bytes) : await importDocx(bytes);
  return { content: plain.html, look: "", exact: false, plain };
}

/**
 * A Word document on a sheet of its own paper size, in its own fonts. It's loaded into the document
 * schema, which drops anything it doesn't know, scripts included. Editing starts straight away when
 * everything in the file can be kept, and asks first when it can't.
 */
export default function DocxViewer({ file, blob, onReload, editable = false }: ViewerProps & { onReload?: () => void; editable?: boolean }) {
  const [result, setResult] = useState<Shown | { error: string } | null>(null);
  const [mode, setModeNow] = useState<"preview" | "ask" | "edit">("preview");
  const setMode = (m: typeof mode) => {
    setModeNow(m);
    if (m !== "ask") saveLeft(file.id, { editor: m === "edit" });
  };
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
      .then((b) => openWord(new Uint8Array(b), old ? "doc" : odt ? "odt" : "docx"))
      .then(
        (r) => {
          if (cancelled) return;
          setResult(r);
          // Left while typing in it: back to the same word, when nothing in the file can be lost.
          if (editable && !odt && r.exact && readLeft(file.id).editor) setModeNow("edit");
        },
        (e) => !cancelled && setResult({ error: e instanceof Error ? e.message : "Unknown error" }),
      );
    return () => {
      cancelled = true;
    };
  }, [blob, odt, old, editable, file.id]);

  if (result === null) return <ViewerSkeleton label="Opening document…" />;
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
      <Preview file={file} blob={blob} result={result} onEdit={editable && !odt ? () => setMode(result.exact ? "edit" : "ask") : undefined} onEditCopy={editable && !odt ? () => void editCopy() : undefined} />
      <Dialog
        open={mode === "ask"}
        onOpenChange={(o) => !o && setMode("preview")}
        title={`Edit “${file.name}” here?`}
        description="Crate couldn't read every part of this Word file, so saving here rebuilds it."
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
          The text, headings, lists, links, tables and pictures are kept.{result.plain?.notKept.length ? ` Not kept: ${result.plain.notKept.join("; ")}.` : ""} Editing a copy leaves the original as it is.
          Earlier versions are in Details → Version history.
        </p>
      </Dialog>
    </>
  );
}

const ZOOMS = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2];
const PX = 96 / 25.4;

function Preview({ file, blob, result, onEdit, onEditCopy }: { file: ViewerProps["file"]; blob: Blob; result: Shown; onEdit?: (() => void) | undefined; onEditCopy?: (() => void) | undefined }) {
  const { createFile, snapshot } = useLibrary();
  const { reading } = useShell();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [outline, setOutline] = useState(false);
  const [converting, setConverting] = useState<WordImport | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState(0);
  const editor = useEditor({
    extensions: docExtensions(),
    content: result.content,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: "crate-md crate-doc mx-auto", "aria-label": `Preview of ${file.name}` } },
  });
  // Nothing changes while it's only being read, so this is counted once.
  const facts = useMemo(() => {
    const heads: { pos: number; level: number; text: string }[] = [];
    if (!editor) return { heads, words: 0 };
    const { doc } = editor.state;
    doc.descendants((n, pos) => {
      if (n.type.name === "heading" && n.textContent.trim()) heads.push({ pos, level: Number(n.attrs.level) || 1, text: n.textContent });
      return n.type.name !== "heading";
    });
    return { heads, words: doc.textBetween(0, doc.content.size, " ", " ").match(/\S+/g)?.length ?? 0 };
  }, [editor]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSpace(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
      const page = result.plain?.page;
      const { blob: made } = await exportDocx(page ? { ...content, attrs: { ...content.attrs, page } } : content, base);
      const copy = await createFile(uniqueName(`${base}.docx`, takenNames(snapshot, file.folderId)), file.folderId, made);
      toast.show({ message: `Made “${copy.name}”, a Word copy. Choose Edit there to change it. “${file.name}” is unchanged.` });
      router.push(fileHref(copy.id));
    } catch (e) {
      toast.show({ message: `Couldn't make a copy. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
      setBusy(false);
    }
  };

  const askConvert = async () => {
    setBusy(true);
    try {
      setConverting(result.plain ?? (await importDocx(new Uint8Array(await blob.arrayBuffer()))));
    } catch (e) {
      toast.show({ message: `Couldn't convert. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setBusy(false);
    }
  };
  const convert = async () => {
    if (!converting) return;
    setBusy(true);
    try {
      const name = uniqueName(`${splitName(file.name).base}.${DOC_EXT}`, takenNames(snapshot, file.folderId));
      const content = generateJSON(converting.html, docExtensions());
      if (converting.page) content.attrs = { ...content.attrs, page: converting.page };
      const doc = await createFile(name, file.folderId, serializeDoc(content));
      router.push(fileHref(doc.id));
    } catch (e) {
      toast.show({ message: `Couldn't convert. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
      setBusy(false);
    }
  };

  const { w, h, m } = pageDims(readPage(editor?.state.doc.attrs.page ?? result.plain?.page) ?? DEFAULT_PAGE);
  // A sheet of paper where there's room for one; on a phone the text takes the whole width.
  const sheet = space === 0 || space >= w * PX + 24;
  const step = (dir: 1 | -1) => setZoom((z) => (dir === 1 ? ZOOMS.find((x) => x > z) : [...ZOOMS].reverse().find((x) => x < z)) ?? z);
  const jump = (pos: number) => {
    const dom = editor?.view.nodeDOM(pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  const minutes = Math.max(1, Math.round((facts.words) / 230));

  return (
    <ViewerFrame
      findable
      toolbar={
        <>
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
          <Sep />
          {facts.heads.length > 1 ? (
            <IconButton label={outline ? "Hide contents" : "Contents"} size="sm" aria-pressed={outline} onClick={() => setOutline(!outline)}>
              <ListTree size={14} aria-hidden />
            </IconButton>
          ) : null}
          <IconButton label="Zoom out" size="sm" disabled={zoom <= ZOOMS[0]!} onClick={() => step(-1)}>
            <Minus size={14} aria-hidden />
          </IconButton>
          <button type="button" title="Back to 100%" onClick={() => setZoom(1)} className="h-7 w-12 rounded-[7px] text-center text-xs tabular-nums text-ink-2 outline-none hover:bg-hover focus-visible:shadow-focus">
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label="Zoom in" size="sm" disabled={zoom >= ZOOMS.at(-1)!} onClick={() => step(1)}>
            <Plus size={14} aria-hidden />
          </IconButton>
          {facts.words ? (
            <span className="ml-2 max-md:hidden">
              <Meta>
                {facts.words.toLocaleString()} words · {minutes} min read
              </Meta>
            </span>
          ) : null}
          <span className="flex-1" />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Copy size={14} aria-hidden />} disabled={busy || !editor}>
                <span className="max-md:sr-only">Copy or convert</span> <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              {onEditCopy ? (
                <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={onEditCopy}>
                  Edit a copy
                </MenuItem>
              ) : null}
              <MenuItem icon={<FilePen size={14} aria-hidden />} onSelect={() => void askConvert()}>
                Convert to Crate document…
              </MenuItem>
            </MenuContent>
          </Menu>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col" data-word-look>
        {result.look && !reading ? <style>{result.look}</style> : null}
        {result.exact ? (
          <ViewerNotice>Shown in the file&apos;s own fonts and spacing, as one long page. Lines and pages can break in other places than in Word, and shapes, charts and text boxes appear as labels.</ViewerNotice>
        ) : (
          <ViewerNotice>A simplified view: headings, text, lists, links, tables and pictures. The file itself isn&apos;t changed.{result.plain?.notKept.length ? ` Not shown: ${result.plain.notKept.join("; ")}.` : ""}</ViewerNotice>
        )}
        <Dialog
          open={converting !== null}
          onOpenChange={(o) => !o && setConverting(null)}
          title="Convert to a Crate document?"
          description={`Makes a new document next to “${file.name}”, which isn't changed.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConverting(null)}>
                Cancel
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => void convert()}>
                Convert
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">
            Headings, text styles, lists, links, tables and pictures are kept.{converting?.notKept.length ? ` Not kept: ${converting.notKept.join("; ")}.` : ""}
          </p>
          {converting?.warnings.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-2">
              {converting.warnings.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : null}
        </Dialog>
        <div className="flex min-h-0 flex-1">
          {outline && !reading ? (
            <nav aria-label="Contents" data-find-skip className="w-56 shrink-0 overflow-auto border-r border-line-subtle bg-app px-2 py-3 text-[13px] max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:mt-11 max-md:w-64 max-md:shadow-2">
              <p className="px-2 pb-1.5 text-2xs font-medium uppercase tracking-wider text-ink-3">Contents</p>
              {facts.heads.map((x) => (
                <button
                  key={x.pos}
                  type="button"
                  onClick={() => jump(x.pos)}
                  className={cx("block w-full truncate rounded-[7px] py-1.5 pr-2 text-left outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus", x.level === 1 ? "font-medium text-ink" : "text-ink-2")}
                  style={{ paddingLeft: 8 + (x.level - 1) * 12 }}
                >
                  {x.text}
                </button>
              ))}
            </nav>
          ) : null}
          <div
            ref={scroller}
            data-reader-scroll="text"
            className={cx("min-h-0 min-w-0 flex-1 overflow-auto outline-none", sheet ? "crate-pdf-canvas" : "bg-surface")}
            role="document"
            aria-label={`Contents of ${file.name}`}
            tabIndex={0}
          >
            {reading ? (
              editor ? <EditorContent editor={editor} className="px-6" /> : null
            ) : (
              <div
                className={cx("bg-surface", sheet && "crate-paper mx-auto my-5 rounded-[3px]")}
                style={sheet ? { width: `${w}mm`, minHeight: `${h}mm`, padding: `${m}mm`, zoom } : { padding: "24px 20px 48px", zoom }}
              >
                {editor ? <EditorContent editor={editor} /> : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </ViewerFrame>
  );
}
