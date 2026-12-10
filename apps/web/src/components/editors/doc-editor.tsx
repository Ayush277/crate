"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, TextField, useToast } from "@crate/ui";
import type { JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  ChevronDown,
  Code,
  Download,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Sep, ViewerError, ViewerFrame, type ViewerProps } from "@/components/viewers/frame";
import { docText, docExtensions, isSafeHref, parseDoc, serializeDoc } from "@/lib/docs/schema";
import { downloadBlob } from "@/lib/download";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession, type Session } from "./session";

const IMAGE_LIMIT = 5 * 1024 * 1024;

/** Crate documents: rich text, autosaved, exportable to Word, Markdown and plain text. */
export default function DocEditor({ file, blob, onReload, readOnly = false }: ViewerProps & { onReload: () => void; readOnly?: boolean }) {
  const [parsed, setParsed] = useState<ReturnType<typeof parseDoc> | null>(null);
  const session = useEditorSession<JSONContent>({ file, kind: "doc", serialize: serializeDoc });
  const [initial, setInitial] = useState<JSONContent | null>(null);

  useEffect(() => {
    let cancelled = false;
    blob.text().then(
      (t) => !cancelled && setParsed(parseDoc(t)),
      () => !cancelled && setParsed({ ok: false, message: "The file's contents couldn't be read from browser storage." }),
    );
    return () => {
      cancelled = true;
    };
  }, [blob]);

  useEffect(() => {
    if (parsed?.ok && (readOnly || session.recovery === null) && initial === null) setInitial(parsed.doc.content); // eslint-disable-line react-hooks/set-state-in-effect
  }, [parsed, session.recovery, initial, readOnly]);

  if (parsed === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if (!parsed.ok) return <ViewerError file={file} title="This document couldn't be opened">{parsed.message}</ViewerError>;
  if (session.recovery && !readOnly) {
    return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setInitial(v ?? parsed.doc.content))} />;
  }
  if (!initial) return null;
  return <DocWorkspace file={file} initial={initial} session={session} onReload={onReload} readOnly={readOnly} />;
}

function DocWorkspace({ file, initial, session, onReload, readOnly }: { file: FileRecord; initial: JSONContent; session: Session<JSONContent>; onReload: () => void; readOnly: boolean }) {
  const editor = useEditor({
    editable: !readOnly,
    extensions: [...docExtensions(), Placeholder.configure({ placeholder: "Start writing…" })],
    content: initial,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "crate-md crate-doc mx-auto min-h-full max-w-[72ch] px-6 py-8 outline-none", role: "textbox", "aria-multiline": "true", "aria-label": `Document ${file.name}` },
    },
    onUpdate: ({ editor: e }) => {
      if (!readOnly) session.change(e.getJSON());
    },
  });
  if (!editor) return <p className="p-6 text-sm text-ink-3" role="status">Starting editor…</p>;
  return (
    <ViewerFrame toolbar={<DocToolbar editor={editor} file={file} session={session} readOnly={readOnly} />}>
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        <div className="min-h-0 flex-1 overflow-auto" onClick={(e) => e.target === e.currentTarget && editor.commands.focus("end")}>
          <EditorContent editor={editor} className="min-h-full" />
        </div>
      </div>
    </ViewerFrame>
  );
}

function Tool({ label, on, disabled, onClick, children }: { label: string; on?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton
      label={label}
      size="sm"
      variant="ghost"
      aria-pressed={on}
      disabled={disabled}
      // Keeps focus and the selection in the document while clicking; keyboard users still reach it by Tab.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(on && "bg-selected text-ink")}
    >
      {children}
    </IconButton>
  );
}

function DocToolbar({ editor, file, session, readOnly }: { editor: Editor; file: FileRecord; session: Session<JSONContent>; readOnly: boolean }) {
  const toast = useToast();
  const [linkOpen, setLinkOpen] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 }) ? "h1" : e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3" : e.isActive("codeBlock") ? "code" : "p",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      table: e.isActive("table"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  const setBlock = (v: string) => {
    if (v === "p") chain().setParagraph().run();
    else if (v === "code") chain().toggleCodeBlock().run();
    else chain().toggleHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run();
  };

  const exportAs = async (kind: "docx" | "md" | "txt") => {
    const { base } = splitName(file.name);
    const json = editor.getJSON();
    let skipped: string[] = [];
    try {
      if (kind === "docx") {
        const { exportDocx } = await import("@/lib/docs/word");
        const r = await exportDocx(json, base);
        skipped = r.skipped;
        downloadBlob(`${base}.docx`, r.blob);
      } else if (kind === "md") {
        const { exportMarkdown } = await import("@/lib/docs/markdown");
        const r = exportMarkdown(json);
        skipped = r.skipped;
        downloadBlob(`${base}.md`, new Blob([r.text], { type: "text/markdown" }));
      } else {
        downloadBlob(`${base}.txt`, new Blob([docText(json)], { type: "text/plain" }));
      }
      toast.show(skipped.length ? { message: `Exported. Not included: ${skipped.join("; ")}.`, duration: 10_000 } : { message: "Exported." });
    } catch (e) {
      toast.show({ message: `Export failed. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    }
  };

  const addImage = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) return toast.show({ message: "Choose a PNG, JPEG, GIF or WebP image.", tone: "danger" });
    if (f.size > IMAGE_LIMIT) return toast.show({ message: "Images up to 5 MB can be added to a document.", tone: "danger" });
    const r = new FileReader();
    r.onload = () => chain().setImage({ src: String(r.result), alt: f.name.replace(/\.[^.]+$/, "") }).run();
    r.readAsDataURL(f);
  };

  return (
    <>
      {readOnly ? (
        <span className="text-ink-2">Read-only while in the Trash</span>
      ) : (
        <>
      <SaveStatus session={session} />
      <Sep />
      <Tool label="Undo" disabled={!s.undo} onClick={() => chain().undo().run()}>
        <Undo2 size={14} aria-hidden />
      </Tool>
      <Tool label="Redo" disabled={!s.redo} onClick={() => chain().redo().run()}>
        <Redo2 size={14} aria-hidden />
      </Tool>
      <Sep />
      <label className="sr-only" htmlFor="doc-block">
        Text style
      </label>
      <select
        id="doc-block"
        value={s.block}
        onChange={(e) => setBlock(e.target.value)}
        className="h-7 rounded-sm border border-line bg-surface px-1.5 text-xs text-ink outline-none focus-visible:shadow-focus"
      >
        <option value="p">Paragraph</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="code">Code block</option>
      </select>
      <Tool label="Bold" on={s.bold} onClick={() => chain().toggleBold().run()}>
        <Bold size={14} aria-hidden />
      </Tool>
      <Tool label="Italic" on={s.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic size={14} aria-hidden />
      </Tool>
      <Tool label="Underline" on={s.underline} onClick={() => chain().toggleUnderline().run()}>
        <Underline size={14} aria-hidden />
      </Tool>
      <Tool label="Strikethrough" on={s.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough size={14} aria-hidden />
      </Tool>
      <Tool label="Inline code" on={s.code} onClick={() => chain().toggleCode().run()}>
        <Code size={14} aria-hidden />
      </Tool>
      <Tool label={s.link ? "Edit link" : "Add link"} on={s.link} onClick={() => setLinkOpen(true)}>
        <Link2 size={14} aria-hidden />
      </Tool>
      <Sep />
      <Tool label="Bulleted list" on={s.bullet} onClick={() => chain().toggleBulletList().run()}>
        <List size={14} aria-hidden />
      </Tool>
      <Tool label="Numbered list" on={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered size={14} aria-hidden />
      </Tool>
      <Tool label="Quote" on={s.quote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote size={14} aria-hidden />
      </Tool>
      <Tool label="Divider" onClick={() => chain().setHorizontalRule().run()}>
        <Minus size={14} aria-hidden />
      </Tool>
      <Tool label="Add image" onClick={() => imageInput.current?.click()}>
        <ImagePlus size={14} aria-hidden />
      </Tool>
      <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => (addImage(e.target.files?.[0]), (e.target.value = ""))} />
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" icon={<Table2 size={14} aria-hidden />}>
            Table <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label="Table">
          <MenuItem onSelect={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Insert table</MenuItem>
          <MenuSeparator />
          <MenuItem disabled={!s.table} onSelect={() => chain().addRowAfter().run()}>
            Add row below
          </MenuItem>
          <MenuItem disabled={!s.table} onSelect={() => chain().addColumnAfter().run()}>
            Add column right
          </MenuItem>
          <MenuItem disabled={!s.table} onSelect={() => chain().toggleHeaderRow().run()}>
            Toggle header row
          </MenuItem>
          <MenuItem danger disabled={!s.table} onSelect={() => chain().deleteRow().run()}>
            Delete row
          </MenuItem>
          <MenuItem danger disabled={!s.table} onSelect={() => chain().deleteColumn().run()}>
            Delete column
          </MenuItem>
          <MenuItem danger disabled={!s.table} onSelect={() => chain().deleteTable().run()}>
            Delete table
          </MenuItem>
        </MenuContent>
      </Menu>
        </>
      )}
      <span className="flex-1" />
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />}>
            Export <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label="Export" align="end">
          <MenuItem onSelect={() => void exportAs("docx")}>Word document (.docx)</MenuItem>
          <MenuItem onSelect={() => void exportAs("md")}>Markdown (.md)</MenuItem>
          <MenuItem onSelect={() => void exportAs("txt")}>Plain text (.txt)</MenuItem>
        </MenuContent>
      </Menu>
      <LinkDialog open={linkOpen} onOpenChange={setLinkOpen} editor={editor} />
    </>
  );
}

function LinkDialog({ open, onOpenChange, editor }: { open: boolean; onOpenChange: (v: boolean) => void; editor: Editor }) {
  const current = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [href, setHref] = useState(current);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setHref(current); // eslint-disable-line react-hooks/set-state-in-effect
      setError(null);
    }
  }, [open, current]);
  const apply = () => {
    const v = href.trim();
    if (!v) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return onOpenChange(false);
    }
    const url = /^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith("#") ? v : `https://${v}`;
    if (!isSafeHref(url)) return setError("Use a web address (https://…), an email link (mailto:…) or #anchor.");
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={current ? "Edit link" : "Add link"}
      description="Links open in a new tab. Leave the address empty to remove the link."
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" onClick={apply}>
            {href.trim() ? "Apply" : "Remove link"}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <TextField label="Address" value={href} autoFocus placeholder="https://example.com" onChange={(e) => setHref(e.target.value)} error={error} />
      </form>
    </Dialog>
  );
}
