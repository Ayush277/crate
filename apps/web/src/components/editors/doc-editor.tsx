"use client";

import { DocCover } from "./doc-cover";
import { DocPhoneBar } from "./doc-phone-bar";
import { usePhone } from "./phone-bar";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import { leftSaver, mayFocus, readLeft } from "@/lib/left-at";
import { readPlaces, worthReturning } from "@/lib/reading";
import { PresentDocument } from "./doc-present";
import { DEFAULT_PAGE, MARGINS, PAGE_SIZES, pageCss, pageDims, readPage, type PageSetup } from "@/lib/docs/page";
import { DoodlePad } from "@/components/planner/doodle-pad";
import { splitName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Segmented, TextField, useToast } from "@crate/ui";
import type { JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { Placeholder } from "@tiptap/extensions";
import { createPortal } from "react-dom";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  ChevronDown,
  Copy as CopyIcon,
  Highlighter,
  Replace,
  Scissors,
  StickyNote,
  ClipboardPaste,
  Code,
  Download,
  ImagePlus,
  Presentation,
  FileText,
  Ruler,
  PenLine,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListChecks,
  ListTree,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Printer,
  RemoveFormatting,
  CaseSensitive,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  Superscript as SuperIcon,
  Subscript as SubIcon,
  UnfoldVertical,
  PanelTop,
  MessagesSquare,
  Sparkles,
  Shapes,
  LayoutDashboard,
  ChevronsDownUp,
  ChevronsUpDown,
  Mic,
} from "lucide-react";
import { DocTabs } from "./doc-tabs";
import { commentAttrs, CommentsPanel } from "./doc-comments";
import { useLibrary } from "@/components/library/library-context";
import { acceptAiText, insertAiText, SkillMentions } from "./doc-skills";
import { SkillRunDialog, SkillsManager } from "@/components/skills/skills-ui";
import { useSkills } from "@/components/skills/skills-store";
import type { Skill } from "@/lib/ai/skills";

/** The toolbar's Skills menu: run a saved skill on the selection or document, manage skills, accept AI text. */
function DocSkillsMenu({ readOnly, onSkill, onManage, onAccept }: { readOnly: boolean; onSkill: (s: Skill) => void; onManage: () => void; onAccept: () => void }) {
  const skills = useSkills();
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button size="sm" variant="ghost" icon={<Sparkles size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()} aria-label="Skills" title="Skills: run saved AI instructions (or type @ in the document)">
          <ChevronDown size={12} aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent label="Skills">
        {skills.slice(0, 12).map((s) => (
          <MenuItem key={s.id} disabled={readOnly} onSelect={() => onSkill(s)}>
            {s.title} <span className="ml-auto pl-3 font-mono text-xs text-ink-3">@{s.name}</span>
          </MenuItem>
        ))}
        {skills.length ? <MenuSeparator /> : null}
        <MenuItem onSelect={onManage}>Manage skills…</MenuItem>
        <MenuItem disabled={readOnly} onSelect={onAccept}>
          Accept AI text
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
import { AppBlockPicker, AppBlockView } from "./app-block-view";
import { AppBlock } from "@/lib/docs/app-block";
import { ReactNodeViewRenderer } from "@tiptap/react";
import type { Extensions } from "@tiptap/core";

/** The editor's extensions with live views for blocks that have them (interactive blocks). */
function withBlockViews(list: Extensions): Extensions {
  return list.map((e) => (e.name === "appBlock" ? AppBlock.extend({ addNodeView: () => ReactNodeViewRenderer(AppBlockView) }) : e));
}
import { DocSummary, SummaryDialog } from "./doc-summary";
import { foldAll } from "@/lib/docs/fold";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Meta, Sep, ViewerError, ViewerFrame, type ViewerProps } from "@/components/viewers/frame";
import { docText, docExtensions, isSafeHref, LINE_SPACINGS, parseDoc, serializeDoc } from "@/lib/docs/schema";
import { downloadBlob } from "@/lib/download";
import { printHtml } from "@/lib/print";
import { flushFile } from "@/lib/editing/bus";
import { cameIn, setCameIn } from "@/lib/live/edit-socket";
import { useAccount } from "@/components/account/account-context";
import { useShell } from "@/components/shell/shell-context";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { displayName } from "@/components/live/use-room";
import type { LiveProvider } from "@/lib/live/provider";
import { FIELD } from "@/lib/live/rooms";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession, type Session } from "./session";
import type { WordBase } from "@/lib/docs/word-keep";
import { TrackedChanges } from "./doc-tracked";
import { FootnoteDialog, HeaderFooterDialog } from "./doc-word-parts";
import { MailMergeDialog } from "./doc-merge";
import type { HeaderLine } from "@/lib/docs/word-parts";
import { DictateDialog } from "@/components/voice/dictate-dialog";
import { FindBar as SharedFindBar, useDomFind, useFindShortcut } from "@/components/find/find-bar";
import { NO_OPTIONS, type FindOptions } from "@/lib/find";

const IMAGE_LIMIT = 5 * 1024 * 1024;

/** Crate documents: rich text, autosaved, exportable to Word, Markdown and plain text. */
export default function DocEditor({ file, blob: latest, onReload, readOnly = false, format = "cratedoc", room = null }: ViewerProps & { onReload: () => void; readOnly?: boolean; format?: "cratedoc" | "docx"; room?: LiveProvider | null }) {
  // Read once and kept: after a save the viewer hands over the new bytes, but the open document and what it was
  // read from (wordBase) must stay a pair, or pictures and footnotes would no longer be found when saving again.
  const [first] = useState(latest);
  const blob = room ? latest : first;
  const [parsed, setParsed] = useState<ReturnType<typeof parseDoc> | null>(null);
  // A Word file is saved back into itself: untouched parts stay exactly as Word wrote them (lib/docs/word-keep.ts).
  // If the file couldn't be read that way, it's rebuilt from the document instead.
  const wordBase = useRef<WordBase | null>(null);
  const serialize = format === "docx" ? (c: JSONContent) => saveWord(c, wordBase.current, file.name) : serializeDoc;
  const session = useEditorSession<JSONContent>({ file, kind: "doc", serialize });
  const [initial, setInitial] = useState<JSONContent | null>(null);
  // The header and footer lines of a Word file that's edited in place.
  const [headers, setHeaders] = useState<HeaderLine[] | null>(null);
  // Its own fonts and spacing too, so the page looks the same as when it's only being read.
  const [look, setLook] = useState("");

  useEffect(() => {
    let cancelled = false;
    const read =
      format === "docx"
        ? blob.arrayBuffer().then(async (b) => {
            try {
              const { openDocxForEditing } = await import("@/lib/docs/word-keep");
              const [opened, css] = await Promise.all([openDocxForEditing(new Uint8Array(b)), import("@/lib/docs/word-look").then((m) => m.wordLook(new Uint8Array(b))).catch(() => "")]);
              if (!cancelled) setLook(css);
              wordBase.current = opened.base;
              if (!cancelled) setHeaders(opened.base.headers);
              return { ok: true as const, doc: { format: "crate-doc" as const, version: 1 as const, content: opened.content } };
            } catch {
              wordBase.current = null;
            }
            const [{ importDocx }, { generateJSON }] = await Promise.all([import("@/lib/docs/word"), import("@tiptap/core")]);
            const r = await importDocx(new Uint8Array(b));
            const content = generateJSON(r.html, docExtensions());
            if (r.page) content.attrs = { ...content.attrs, page: r.page };
            return { ok: true as const, doc: { format: "crate-doc" as const, version: 1 as const, content } };
          })
        : blob.text().then((t) => parseDoc(t));
    read.then(
      (p) => !cancelled && setParsed(p),
      (e) => !cancelled && setParsed({ ok: false, message: format === "docx" ? `This Word document couldn't be read. ${e instanceof Error ? e.message : ""}` : "The file's contents couldn't be read from browser storage." }),
    );
    return () => {
      cancelled = true;
    };
  }, [blob, format]);

  useEffect(() => {
    if (parsed?.ok && (readOnly || session.recovery === null) && initial === null) setInitial(parsed.doc.content); // eslint-disable-line react-hooks/set-state-in-effect
  }, [parsed, session.recovery, initial, readOnly]);

  // What others changed while it was closed goes into this person's own file too. Not before the file
  // is read: a Word file is saved into the original.
  const { change } = session;
  useEffect(() => {
    if (!room || !parsed || !cameIn(room.room)) return;
    const shared = room.doc.getXmlFragment(FIELD.doc);
    if (shared.length === 0) return;
    void import("@tiptap/y-tiptap").then(async ({ yXmlFragmentToProsemirrorJSON }) => {
      change(yXmlFragmentToProsemirrorJSON(shared) as JSONContent);
      await flushFile(file.id);
      setCameIn(room.room, false);
    }).catch(() => undefined); // still marked, so it's tried again
  }, [room, parsed, change, file.id]);

  // Live: the shared document is the source; the file here is this person's copy of it, kept up to date.
  if (room) return <DocWorkspace file={file} initial={EMPTY_DOC} session={session} onReload={onReload} readOnly={readOnly || !room.canEdit} room={room} toFile={serialize} />;
  if (parsed === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if (!parsed.ok) return <ViewerError file={file} title="This document couldn't be opened">{parsed.message}</ViewerError>;
  if (session.recovery && !readOnly) {
    return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setInitial(v ?? parsed.doc.content))} />;
  }
  if (!initial) return null;
  return (
    <div data-word-look={look ? "" : undefined} className="contents">
      {look ? <style>{look}</style> : null}
      <DocWorkspace file={file} initial={initial} session={session} onReload={onReload} readOnly={readOnly} toFile={serialize} headers={headers} />
    </div>
  );
}

/** Saves a Word file: into the original when it was opened that way, else rebuilt from the document. */
async function saveWord(c: JSONContent, base: WordBase | null, name: string): Promise<Blob> {
  if (base) return (await import("@/lib/docs/word-keep")).saveDocxKeeping(base, c);
  return (await (await import("@/lib/docs/word")).exportDocx(c, splitName(name).base)).blob;
}

const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

function DocWorkspace({ file, initial, session, onReload, readOnly, room = null, toFile = serializeDoc, headers = null }: { file: FileRecord; initial: JSONContent; session: Session<JSONContent>; onReload: () => void; readOnly: boolean; room?: LiveProvider | null; toFile?: (c: JSONContent) => Blob | Promise<Blob>; headers?: HeaderLine[] | null }) {
  const { prefs } = useShell();
  const { profile } = useAccount();
  const [footnote, setFootnote] = useState<{ at: number | null } | null>(null);
  const editor = useEditor({
    editable: !readOnly,
    extensions: room
      ? [
          ...withBlockViews(docExtensions({ history: false })),
          Placeholder.configure({ placeholder: readOnly ? "" : "Start writing…" }),
          Collaboration.configure({ document: room.doc, field: FIELD.doc }),
          CollaborationCaret.configure({ provider: room, user: { name: displayName(prefs.liveName || profile?.display_name || ""), color: prefs.liveColor } }),
        ]
      : [...withBlockViews(docExtensions()), Placeholder.configure({ placeholder: "Start writing…" })],
    ...(room ? {} : { content: initial }),
    immediatelyRender: false,
    editorProps: {
      handleClickOn: (_view, _pos, node, at) => {
        if (node.type.name !== "wordInline" || node.attrs.kind !== "note") return false;
        setFootnote({ at });
        return true;
      },
      attributes: { class: "crate-md crate-doc mx-auto min-h-full max-w-[72ch] px-6 py-8 outline-none", role: "textbox", "aria-multiline": "true", "aria-label": `Document ${file.name}`, spellcheck: prefs.spellcheck ? "true" : "false" },
    },
    onUpdate: ({ editor: e }) => {
      // Live, everyone's copy follows the shared document, viewers' too; but never save the blank
      // document shown before this browser's copy or the relay's has arrived.
      if (room) {
        if (room.synced || room.doc.getXmlFragment(FIELD.doc).length > 0) session.change(e.getJSON());
      } else if (!readOnly) session.change(e.getJSON());
    },
  });
  const [finding, setFinding] = useState(false);
  const { checkpoint } = useLibrary();
  const toast = useToast();
  const [skillRun, setSkillRun] = useState<{ skill: Skill; at: number | null; selection: string; document: string } | null>(null);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const openSkill = (skill: Skill, at: number | null) => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    setSkillRun({ skill, at, selection: at === null ? editor.state.doc.textBetween(from, to, "\n\n", " ") : "", document: docText(editor.getJSON()) });
  };
  const applySkillResult = async (text: string, mode: "insert" | "replace") => {
    if (!editor || !skillRun) return;
    const { skill, at } = skillRun;
    setSkillRun(null);
    // A restore point of exactly what was there before the AI changed it.
    const json = editor.getJSON();
    const before = await toFile(json);
    await checkpoint(file, before, `Before AI: ${skill.title}`, "ai");
    insertAiText(editor, text, skill.name, mode, at);
  };
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const me = displayName(prefs.liveName || profile?.display_name || "");
  const [outline, setOutline] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [pageView, setPageView] = useState(() => {
    try {
      return localStorage.getItem(PAGE_VIEW_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [pageSetup, setPageSetup] = useState(false);
  const [headerOpen, setHeaderOpen] = useState(false);
  const [merging, setMerging] = useState(false);
  const [phoneBar, setPhoneBar] = useState<HTMLElement | null>(null);
  const [presenting, setPresenting] = useState<JSONContent | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const togglePageView = () =>
    setPageView((v) => {
      try {
        localStorage.setItem(PAGE_VIEW_KEY, v ? "0" : "1");
      } catch {
        /* private mode */
      }
      return !v;
    });
  // Read mode turns typing off and on again without starting the editor over.
  useEffect(() => {
    if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);
  // Back to the word being written when the file is opened again. Live files follow everyone's edits, so not there.
  const live = !!room;
  useEffect(() => {
    if (!editor || readOnly || live) return;
    const saver = leftSaver(file.id);
    const note = () => editor.isFocused && saver.note({ pos: editor.state.selection.head });
    const { pos } = readLeft(file.id);
    let frame = 0;
    if (pos) {
      editor.commands.setTextSelection(Math.min(pos, editor.state.doc.content.size));
      frame = requestAnimationFrame(() => {
        if (mayFocus()) editor.commands.focus(null, { scrollIntoView: false });
        // The reading place, when there is one, already put these lines back in view.
        const place = readPlaces()[file.id];
        if (!place || !worthReturning(place)) editor.commands.scrollIntoView();
      });
    }
    editor.on("selectionUpdate", note);
    editor.on("update", note);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("selectionUpdate", note);
      editor.off("update", note);
      saver.stop();
    };
  }, [editor, readOnly, live, file.id]);
  const findHost = useRef<HTMLDivElement>(null);
  useFindShortcut(findHost, () => setFinding(true));
  if (!editor) return <p className="p-6 text-sm text-ink-3" role="status">Starting editor…</p>;

  const onContextMenu = (e: React.MouseEvent) => {
    if (readOnly || e.shiftKey) return; // Shift+right-click keeps the browser's own menu (spelling suggestions).
    e.preventDefault();
    const at = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
    const { from, to } = editor.state.selection;
    // Right-clicking outside the selection moves the cursor there, as word processors do.
    if (at && (from === to || at.pos < from || at.pos > to)) editor.commands.setTextSelection(at.pos);
    setMenu({ x: e.clientX, y: e.clientY });
  };

  return (
    <ViewerFrame toolbar={<DocToolbar phoneBar={phoneBar} editor={editor} file={file} session={session} readOnly={readOnly} onFind={() => setFinding((f) => !f)} onNote={() => setNoteOpen(true)} comments={commentsOpen} onComments={() => setCommentsOpen((c) => !c)} outline={outline} onOutline={() => setOutline((o) => !o)} zoom={zoom} onZoom={setZoom} pageView={pageView} onPageView={togglePageView} onPageSetup={() => setPageSetup(true)} onHeader={() => (headers ? setHeaderOpen(true) : setPageSetup(true))} onFootnote={headers ? () => setFootnote({ at: null }) : undefined} onMerge={() => setMerging(true)} onSummary={() => setSummaryOpen(true)} onPresent={() => setPresenting(editor.getJSON())} onSkill={(s) => openSkill(s, null)} onManageSkills={() => setSkillsOpen(true)} onAcceptAi={() => {
            const n = acceptAiText(editor);
            toast.show({ message: n ? "AI text accepted: it's now ordinary text." : "There's no AI-written text here." });
          }} />}>
      <div ref={findHost} className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {editor ? <TrackedChanges editor={editor} readOnly={readOnly} /> : null}
        {finding ? <FindBar editor={editor} readOnly={readOnly} onClose={() => setFinding(false)} /> : null}
        <DocContextMenu editor={editor} at={menu} onClose={() => setMenu(null)} onNote={() => setNoteOpen(true)} />
        {noteOpen ? <DocNoteDialog editor={editor} me={me} onClose={() => setNoteOpen(false)} onAdded={() => setCommentsOpen(true)} /> : null}
        {presenting ? <PresentDocument doc={presenting} file={file} title={splitName(file.name).base} onClose={() => setPresenting(null)} /> : null}
        {!readOnly ? <SkillMentions editor={editor} onPick={openSkill} /> : null}
        {skillRun ? <SkillRunDialog skill={skillRun.skill} context={{ selection: skillRun.selection, document: skillRun.document }} onClose={() => setSkillRun(null)} onUse={readOnly ? undefined : (t, m) => void applySkillResult(t, m)} /> : null}
        {skillsOpen ? <SkillsManager onClose={() => setSkillsOpen(false)} /> : null}
        {summaryOpen ? <SummaryDialog editor={editor} onClose={() => setSummaryOpen(false)} /> : null}
        {pageSetup ? <PageSetupDialog editor={editor} readOnly={readOnly} onHeader={headers ? () => (setPageSetup(false), setHeaderOpen(true)) : undefined} onClose={() => setPageSetup(false)} /> : null}
        {headerOpen && headers ? <HeaderFooterDialog editor={editor} lines={headers} onClose={() => setHeaderOpen(false)} /> : null}
        {footnote ? <FootnoteDialog editor={editor} at={footnote.at} readOnly={readOnly} onClose={() => setFootnote(null)} /> : null}
        {merging ? (
          <MailMergeDialog
            editor={editor}
            file={file}
            toWord={async (d) => (file.formatId === "docx" ? toFile(d) : (await (await import("@/lib/docs/word")).exportDocx(d, splitName(file.name).base)).blob)}
            onClose={() => setMerging(false)}
          />
        ) : null}
        <div className="flex min-h-0 flex-1">
          {outline ? <DocOutline editor={editor} onClose={() => setOutline(false)} /> : null}
          <div data-reader-scroll="doc" className="crate-pdf-canvas min-h-0 flex-1 overflow-auto px-3 py-6 md:px-6" onContextMenu={onContextMenu} onClick={(e) => e.target === e.currentTarget && editor.commands.focus("end")}>
            <DocCover editor={editor} readOnly={readOnly} />
            <DocSummary editor={editor} readOnly={readOnly} onEdit={() => setSummaryOpen(true)} />
            <DocTabs editor={editor} readOnly={readOnly} />
            {pageView ? (
              <PagedSheet editor={editor} zoom={zoom} onSetup={() => setPageSetup(true)} />
            ) : (
              /* A page, as in Google Docs: the document sits on paper with a little shadow. */
              <div className="crate-paper mx-auto min-h-full max-w-[860px] rounded-xs bg-surface" style={{ zoom: zoom / 100 }}>
                <EditorContent editor={editor} className="min-h-full" />
              </div>
            )}
          </div>
          {commentsOpen ? <CommentsPanel editor={editor} me={me} room={room} readOnly={readOnly} onNew={() => setNoteOpen(true)} onClose={() => setCommentsOpen(false)} /> : null}
        </div>
        <div ref={setPhoneBar} className="shrink-0 md:hidden" />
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

const FONTS = [
  { label: "Default font", value: "" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "\"Times New Roman\", Times, serif" },
  { label: "Verdana", value: "Verdana, sans-serif" },
  { label: "Courier New", value: "\"Courier New\", monospace" },
];
const SIZES = ["8", "9", "10", "11", "12", "14", "16", "18", "24", "30", "36", "48"];
const COLOURS = [
  { name: "Black", v: "#1f1f1f" },
  { name: "Grey", v: "#6b6b6b" },
  { name: "Red", v: "#c0392b" },
  { name: "Orange", v: "#d35400" },
  { name: "Green", v: "#1e8449" },
  { name: "Blue", v: "#1f5fbf" },
  { name: "Purple", v: "#7d3c98" },
];
const MARKERS = [
  { name: "Yellow", v: "#fff59d" },
  { name: "Green", v: "#c8f7c5" },
  { name: "Blue", v: "#c6e2ff" },
  { name: "Pink", v: "#ffd1dc" },
  { name: "Orange", v: "#ffe0b2" },
];

function Swatches({ label, colours, onPick, onClear, clearLabel, icon }: { label: string; colours: { name: string; v: string }[]; onPick: (v: string) => void; onClear: () => void; clearLabel: string; icon: ReactNode }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button size="sm" variant="ghost" icon={icon} onMouseDown={(e) => e.preventDefault()} aria-label={label} title={label}>
          <ChevronDown size={12} aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent label={label}>
        {colours.map((c) => (
          <MenuItem key={c.v} icon={<span aria-hidden className="block size-3.5 rounded-xs border border-line" style={{ background: c.v }} />} onSelect={() => onPick(c.v)}>
            {c.name}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={onClear}>{clearLabel}</MenuItem>
      </MenuContent>
    </Menu>
  );
}

const SYMBOLS = ["—", "–", "…", "•", "→", "←", "↑", "↓", "✓", "✗", "★", "©", "®", "™", "°", "±", "×", "÷", "≈", "≠", "≤", "≥", "€", "£", "₹", "$", "¥", "§", "¶", "½", "¼", "∞"];

/** Format → Text → Capitalisation, applied to the selected text without touching its formatting. */
function changeCase(editor: Editor, mode: "upper" | "lower" | "title" | "sentence") {
  const { from, to } = editor.state.selection;
  if (from === to) return;
  const tr = editor.state.tr;
  let first = true;
  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.text.length);
    const part = node.text.slice(start - pos, end - pos);
    let next: string;
    if (mode === "upper") next = part.toUpperCase();
    else if (mode === "lower") next = part.toLowerCase();
    else if (mode === "title") next = part.toLowerCase().replace(/(^|[\s(“"'-])(\p{L})/gu, (_m, p: string, c: string) => p + c.toUpperCase());
    else {
      next = part.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu, (_m, p: string, c: string) => p + c.toUpperCase());
      if (first) next = next.replace(/\p{L}/u, (c) => c.toUpperCase());
    }
    first = false;
    if (next !== part) tr.insertText(next, start, end);
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

/**
 * A table of contents from the document's headings, as a nested list at the cursor. It's a snapshot:
 * insert it again after changing headings.
 */
function insertContents(editor: Editor) {
  const heads: { level: number; text: string }[] = [];
  editor.state.doc.descendants((n) => {
    if (n.type.name === "heading" && n.textContent.trim()) heads.push({ level: Number(n.attrs.level), text: n.textContent.trim() });
    return n.type.name !== "heading";
  });
  if (!heads.length) {
    editor.chain().focus().insertContent({ type: "paragraph", content: [{ type: "text", text: "Add headings (Heading 1–3) and insert the table of contents again." }] }).run();
    return;
  }
  const base = Math.min(...heads.map((h) => h.level));
  const build = (from: number, level: number): [JSONContent, number] => {
    const items: JSONContent[] = [];
    let i = from;
    while (i < heads.length && heads[i]!.level - base >= level) {
      const h = heads[i]!;
      if (h.level - base > level) {
        const [sub, next] = build(i, level + 1);
        const last = items.at(-1);
        if (last) last.content = [...(last.content ?? []), sub];
        else items.push({ type: "listItem", content: [{ type: "paragraph" }, sub] });
        i = next;
        continue;
      }
      items.push({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: h.text }] }] });
      i++;
    }
    return [{ type: "bulletList", content: items }, i];
  };
  const [list] = build(0, 0);
  editor
    .chain()
    .focus()
    .insertContent([{ type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: "Contents" }] }, list])
    .run();
}

/** Opens the browser's print dialog for just the document; "Save as PDF" is one of its printers. */
const printDoc = (editor: Editor, title: string) => printHtml(editor.getHTML(), title, "doc", pageCss(readPage(editor.state.doc.attrs.page)));

function DocToolbar({
  phoneBar,
  editor,
  file,
  session,
  readOnly,
  onFind,
  onNote,
  outline,
  onOutline,
  comments,
  onComments,
  zoom,
  onZoom,
  pageView,
  onPageView,
  onPageSetup,
  onHeader,
  onFootnote,
  onMerge,
  onSummary,
  onPresent,
  onSkill,
  onManageSkills,
  onAcceptAi,
}: {
  /** Where the bottom bar goes on a phone. */
  phoneBar: HTMLElement | null;
  editor: Editor;
  file: FileRecord;
  session: Session<JSONContent>;
  readOnly: boolean;
  onFind: () => void;
  onNote: () => void;
  outline: boolean;
  onOutline: () => void;
  comments: boolean;
  onComments: () => void;
  zoom: number;
  onZoom: (z: number) => void;
  pageView: boolean;
  onPageView: () => void;
  onPageSetup: () => void;
  onHeader: () => void;
  /** Only for Word files edited in place. */
  onFootnote: (() => void) | undefined;
  onMerge: () => void;
  onSummary: () => void;
  onPresent: () => void;
  onSkill: (s: Skill) => void;
  onManageSkills: () => void;
  onAcceptAi: () => void;
}) {
  const toast = useToast();
  const phone = usePhone();
  const [linkOpen, setLinkOpen] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [pickingBlock, setPickingBlock] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 }) ? "h1" : e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3" : e.isActive("codeBlock") ? "code" : "p",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      sup: e.isActive("superscript"),
      sub: e.isActive("subscript"),
      spacing: String(e.getAttributes(e.isActive("heading") ? "heading" : "paragraph").lineHeight ?? ""),
      code: e.isActive("code"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      listItem: e.isActive("listItem") || e.isActive("taskItem"),
      quote: e.isActive("blockquote"),
      table: e.isActive("table"),
      align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      font: (e.getAttributes("textStyle").fontFamily as string | undefined) ?? "",
      size: String((e.getAttributes("textStyle").fontSize as string | undefined) ?? "").replace(/pt$/, ""),
      note: e.isActive("note"),
      words: e.state.doc.textBetween(0, e.state.doc.content.size, " ", " ").split(/\s+/).filter(Boolean).length,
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

  const exportAs = async (kind: "docx" | "md" | "txt" | "pptx") => {
    const { base } = splitName(file.name);
    const json = editor.getJSON();
    let skipped: string[] = [];
    try {
      if (kind === "docx") {
        const { exportDocx } = await import("@/lib/docs/word");
        const r = await exportDocx(json, base);
        skipped = r.skipped;
        downloadBlob(`${base}.docx`, r.blob);
      } else if (kind === "pptx") {
        const { docToPptx } = await import("@/lib/docs/to-pptx");
        const r = await docToPptx(json, base);
        skipped = r.skipped;
        downloadBlob(`${base}.pptx`, r.blob);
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
        <span className="text-ink-2">Read only</span>
      ) : (
        <>
      <SaveStatus session={session} sep />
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
      <Tool label="Superscript" on={s.sup} onClick={() => chain().toggleMark("superscript").run()}>
        <SuperIcon size={14} aria-hidden />
      </Tool>
      <Tool label="Subscript" on={s.sub} onClick={() => chain().toggleMark("subscript").run()}>
        <SubIcon size={14} aria-hidden />
      </Tool>
      <label className="sr-only" htmlFor="doc-font">
        Font
      </label>
      <select
        id="doc-font"
        value={FONTS.some((f) => f.value === s.font) ? s.font : ""}
        onChange={(e) => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}
        className="h-7 max-w-[8.5rem] rounded-sm border border-line bg-surface px-1.5 text-xs text-ink outline-none focus-visible:shadow-focus"
      >
        {FONTS.map((f) => (
          <option key={f.label} value={f.value}>
            {f.label}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="doc-size">
        Font size in points
      </label>
      <select
        id="doc-size"
        value={SIZES.includes(s.size) ? s.size : ""}
        onChange={(e) => (e.target.value ? chain().setFontSize(`${e.target.value}pt`).run() : chain().unsetFontSize().run())}
        className="h-7 rounded-sm border border-line bg-surface px-1 text-xs text-ink outline-none focus-visible:shadow-focus"
      >
        <option value="">Size</option>
        {SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <Swatches label="Text colour" icon={<Baseline size={14} aria-hidden />} colours={COLOURS} onPick={(v) => chain().setColor(v).run()} onClear={() => chain().unsetColor().run()} clearLabel="Automatic colour" />
      <Swatches label="Highlight" icon={<Highlighter size={14} aria-hidden />} colours={MARKERS} onPick={(v) => chain().setHighlight({ color: v }).run()} onClear={() => chain().unsetHighlight().run()} clearLabel="No highlight" />
      <Tool label="Inline code" on={s.code} onClick={() => chain().toggleCode().run()}>
        <Code size={14} aria-hidden />
      </Tool>
      <Tool label={s.link ? "Edit link" : "Add link"} on={s.link} onClick={() => setLinkOpen(true)}>
        <Link2 size={14} aria-hidden />
      </Tool>
      <Sep />
      <Tool label="Align left" on={s.align === "left"} onClick={() => chain().setTextAlign("left").run()}>
        <AlignLeft size={14} aria-hidden />
      </Tool>
      <Tool label="Centre" on={s.align === "center"} onClick={() => chain().setTextAlign("center").run()}>
        <AlignCenter size={14} aria-hidden />
      </Tool>
      <Tool label="Align right" on={s.align === "right"} onClick={() => chain().setTextAlign("right").run()}>
        <AlignRight size={14} aria-hidden />
      </Tool>
      <Tool label="Justify" on={s.align === "justify"} onClick={() => chain().setTextAlign("justify").run()}>
        <AlignJustify size={14} aria-hidden />
      </Tool>
      <Sep />
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" aria-label="Line spacing" title="Line spacing" icon={<UnfoldVertical size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()}>
            <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label="Line spacing">
          {LINE_SPACINGS.map((v) => (
            <MenuItem key={v} onSelect={() => chain().updateAttributes("paragraph", { lineHeight: v === "1.15" ? null : v }).updateAttributes("heading", { lineHeight: v === "1.15" ? null : v }).run()}>
              <span className="flex w-28 items-center justify-between">
                {v}
                {(s.spacing || "1.15") === v ? <span aria-label="current">✓</span> : null}
              </span>
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <Tool label="Bulleted list" on={s.bullet} onClick={() => chain().toggleBulletList().run()}>
        <List size={14} aria-hidden />
      </Tool>
      <Tool label="Numbered list" on={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered size={14} aria-hidden />
      </Tool>
      <Tool label="Checklist" on={s.task} onClick={() => chain().toggleTaskList().run()}>
        <ListChecks size={14} aria-hidden />
      </Tool>
      <Tool label="Decrease indent" disabled={!s.listItem} onClick={() => chain().liftListItem(s.task ? "taskItem" : "listItem").run()}>
        <IndentDecrease size={14} aria-hidden />
      </Tool>
      <Tool label="Increase indent" disabled={!s.listItem} onClick={() => chain().sinkListItem(s.task ? "taskItem" : "listItem").run()}>
        <IndentIncrease size={14} aria-hidden />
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
      <Tool label="Add a drawing" onClick={() => setDrawing(true)}>
        <PenLine size={14} aria-hidden />
      </Tool>
      <Tool label="Add an interactive block" onClick={() => setPickingBlock(true)}>
        <Shapes size={14} aria-hidden />
      </Tool>
      {pickingBlock ? <AppBlockPicker onClose={() => setPickingBlock(false)} onPick={(a) => (chain().insertContent({ type: "appBlock", attrs: { ...a, data: null, granted: false } }).run(), setPickingBlock(false))} /> : null}
      {drawing ? <DrawingDialog onClose={() => setDrawing(false)} onInsert={(src) => chain().setImage({ src, alt: "Drawing" }).run()} /> : null}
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
      <Sep />
      <Tool label={s.note ? "Edit comment" : "Comment on the selected text"} on={s.note} disabled={readOnly} onClick={onNote}>
        <StickyNote size={14} aria-hidden />
      </Tool>
      <Tool label={comments ? "Hide comments" : "Show comments, replies and mentions"} on={comments} onClick={onComments}>
        <MessagesSquare size={14} aria-hidden />
      </Tool>
      <Tool label="Clear formatting" onClick={() => chain().unsetAllMarks().unsetTextAlign().run()}>
        <RemoveFormatting size={14} aria-hidden />
      </Tool>
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" aria-label="Change case" title="Change case" icon={<CaseSensitive size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()}>
            <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label="Change case">
          <MenuItem onSelect={() => changeCase(editor, "upper")}>UPPERCASE</MenuItem>
          <MenuItem onSelect={() => changeCase(editor, "lower")}>lowercase</MenuItem>
          <MenuItem onSelect={() => changeCase(editor, "title")}>Title Case</MenuItem>
          <MenuItem onSelect={() => changeCase(editor, "sentence")}>Sentence case</MenuItem>
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" icon={<Plus size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()}>
            Insert <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label="Insert">
          <MenuItem onSelect={() => chain().insertContent(new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })).run()}>Today&apos;s date</MenuItem>
          <MenuItem onSelect={() => chain().insertContent(new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })).run()}>Current time</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={() => chain().insertContent({ type: "pageBreak" }).run()}>Page break</MenuItem>
          <MenuItem onSelect={() => insertContents(editor)}>Table of contents</MenuItem>
          <MenuItem onSelect={onHeader}>Header, footer and page numbers…</MenuItem>
          {onFootnote ? <MenuItem onSelect={onFootnote}>Footnote…</MenuItem> : null}
          <MenuItem onSelect={onMerge}>Mail merge from a spreadsheet…</MenuItem>
          <MenuSeparator />
          <div role="group" aria-label="Special characters" className="grid grid-cols-8 gap-0.5 p-1">
            {SYMBOLS.map((ch) => (
              <button key={ch} type="button" aria-label={`Insert ${ch}`} onMouseDown={(e) => e.preventDefault()} onClick={() => chain().insertContent(ch).run()} className="grid size-7 place-items-center rounded-xs text-sm hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none">
                {ch}
              </button>
            ))}
          </div>
        </MenuContent>
      </Menu>
      <Button size="sm" variant="ghost" icon={<Mic size={14} aria-hidden />} title="Speak to write: talk, and Crate writes it as text, points or a to-do list" onMouseDown={(e) => e.preventDefault()} onClick={() => setDictating(true)}>
        Dictate
      </Button>
      {dictating ? <DictateDialog editor={editor} onClose={() => setDictating(false)} /> : null}
        </>
      )}
      <Tool label={readOnly ? "Find" : "Find and replace"} onClick={onFind}>
        <Replace size={14} aria-hidden />
      </Tool>
      <Tool label={outline ? "Hide document outline" : "Show document outline"} on={outline} onClick={onOutline}>
        <ListTree size={14} aria-hidden />
      </Tool>
      {!readOnly ? <MicButton onText={(t) => editor.chain().focus().insertContent(`${/\S$/.test(editor.state.doc.textBetween(Math.max(0, editor.state.selection.from - 1), editor.state.selection.from)) ? " " : ""}${t}`).run()} /> : null}
      <DocSkillsMenu readOnly={readOnly} onSkill={onSkill} onManage={onManageSkills} onAccept={onAcceptAi} />
      <Tool label="Present as slides (each --- divider starts a slide)" onClick={onPresent}>
        <Presentation size={14} aria-hidden />
      </Tool>
      <Tool label={pageView ? "Hide pages" : "Show pages (page size, margins and where each page ends)"} on={pageView} onClick={onPageView}>
        <FileText size={14} aria-hidden />
      </Tool>
      <span className="flex-1" />
      <label className="sr-only" htmlFor="doc-zoom">
        Zoom
      </label>
      <select id="doc-zoom" value={zoom} onChange={(e) => onZoom(Number(e.target.value))} className="h-7 rounded-sm border border-line bg-surface px-1 text-xs text-ink outline-none focus-visible:shadow-focus">
        {[75, 90, 100, 110, 125, 150, 200].map((z) => (
          <option key={z} value={z}>
            {z}%
          </option>
        ))}
      </select>
      <Meta>{`${s.words.toLocaleString()} ${s.words === 1 ? "word" : "words"}`}</Meta>
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />}>
            <span className="max-2xl:sr-only">Export</span> <ChevronDown size={12} aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent label="Export" align="end">
          <MenuItem onSelect={() => void exportAs("docx")}>Word document (.docx)</MenuItem>
          <MenuItem onSelect={() => void exportAs("pptx")}>PowerPoint slides (.pptx)</MenuItem>
          <MenuItem onSelect={() => void exportAs("md")}>Markdown (.md)</MenuItem>
          <MenuItem onSelect={() => void exportAs("txt")}>Plain text (.txt)</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Ruler size={14} aria-hidden />} onSelect={onPageSetup}>
            Page setup…
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<LayoutDashboard size={14} aria-hidden />} disabled={readOnly} onSelect={onSummary}>
            Summary tiles…
          </MenuItem>
          <MenuItem icon={<PanelTop size={14} aria-hidden />} disabled={readOnly} onSelect={() => editor.chain().command(({ tr }) => (tr.setDocAttribute("tabs", !editor.state.doc.attrs.tabs), true)).run()}>
            {editor.state.doc.attrs.tabs ? "Stop showing sections as tabs" : "Show Heading 1 sections as tabs"}
          </MenuItem>
          <MenuItem icon={<ChevronsDownUp size={14} aria-hidden />} disabled={readOnly} onSelect={() => foldAll(editor.view, true)}>
            Fold all headings
          </MenuItem>
          <MenuItem icon={<ChevronsUpDown size={14} aria-hidden />} disabled={readOnly} onSelect={() => foldAll(editor.view, false)}>
            Unfold all headings
          </MenuItem>
          <MenuItem icon={<Printer size={14} aria-hidden />} onSelect={() => printDoc(editor, file.name)}>
            Print or save as PDF…
          </MenuItem>
        </MenuContent>
      </Menu>
      <LinkDialog open={linkOpen} onOpenChange={setLinkOpen} editor={editor} />
      {phone && phoneBar && !readOnly ? createPortal(<DocPhoneBar editor={editor} s={s} onBlock={setBlock} onImage={() => imageInput.current?.click()} onLink={() => setLinkOpen(true)} />, phoneBar) : null}
    </>
  );
}

/** Draw with a mouse, pen or finger and put the drawing into the document as a picture. */
function DrawingDialog({ onClose, onInsert }: { onClose: () => void; onInsert: (png: string) => void }) {
  const [png, setPng] = useState<string | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add a drawing"
      description="Sketch, scribble or write by hand. It goes into the document as a picture you can resize."
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!png}
            onClick={() => {
              if (png) onInsert(png);
              onClose();
            }}
          >
            Insert drawing
          </Button>
        </>
      }
    >
      <DoodlePad image={null} onChange={setPng} height={320} label="Drawing" />
    </Dialog>
  );
}

const PAGE_VIEW_KEY = "crate.doc.pageView.v1";
const MM = 96 / 25.4;

/** The document laid on sheets of its paper size, with its margins, header, footer and a line where each page ends. */
function PagedSheet({ editor, zoom, onSetup }: { editor: Editor; zoom: number; onSetup: () => void }) {
  const raw = useEditorState({ editor, selector: ({ editor: e }) => e.state.doc.attrs.page as unknown });
  const page = readPage(raw) ?? DEFAULT_PAGE;
  const { w, h, m } = pageDims(page);
  const ref = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPages(Math.max(1, Math.ceil(el.scrollHeight / (h * MM) - 0.001))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [h]);
  const hint = "text-2xs leading-none text-ink-3";
  return (
    <div className="mx-auto w-fit" style={{ zoom: zoom / 100 }}>
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-ink-3">
        <span>
          {PAGE_SIZES[page.size].label} {page.orientation} · {MARGINS[page.margin].label.toLowerCase()} margins · {pages} {pages === 1 ? "page" : "pages"}
          {raw ? "" : " (default)"}
        </span>
        <button type="button" className="font-medium text-accent hover:underline" onClick={onSetup}>
          Page setup
        </button>
      </div>
      <div
        ref={ref}
        className="crate-paper relative bg-surface [&_.crate-doc]:!max-w-none [&_.crate-doc]:!p-0"
        style={{
          width: `${w}mm`,
          minHeight: `${h * pages}mm`,
          padding: `${m}mm`,
          backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent calc(${h}mm - 1px), var(--border-strong) calc(${h}mm - 1px), var(--border-strong) ${h}mm)`,
        }}
      >
        {Array.from({ length: pages }, (_, i) => (
          <Fragment key={i}>
            {page.header ? (
              <div aria-hidden className={cx("pointer-events-none absolute inset-x-0 text-center", hint)} style={{ top: `calc(${i * h}mm + ${m / 2}mm)` }}>
                {page.header}
              </div>
            ) : null}
            {page.footer || page.numbers ? (
              <div aria-hidden className={cx("pointer-events-none absolute flex justify-between", hint)} style={{ top: `calc(${(i + 1) * h}mm - ${m / 2}mm)`, left: `${m}mm`, right: `${m}mm` }}>
                <span>{page.footer}</span>
                <span>{page.numbers ? `Page ${i + 1} of ${pages}` : ""}</span>
              </div>
            ) : null}
            {i > 0 ? (
              <span aria-hidden className={cx("pointer-events-none absolute -right-14 w-12", hint)} style={{ top: `calc(${i * h}mm - 0.5em)` }}>
                Page {i + 1}
              </span>
            ) : null}
          </Fragment>
        ))}
        <EditorContent editor={editor} className="relative min-h-full" />
      </div>
      <p className="mt-2 max-w-[60ch] text-2xs text-ink-3">The lines show roughly where pages end; printing, Save as PDF and Word export lay out the exact pages with this size, margins, header and footer.</p>
    </div>
  );
}

function PageSetupDialog({ editor, readOnly, onHeader, onClose }: { editor: Editor; readOnly: boolean; onHeader?: (() => void) | undefined; onClose: () => void }) {
  const [p, setP] = useState<PageSetup>(() => readPage(editor.state.doc.attrs.page) ?? DEFAULT_PAGE);
  const set = (patch: Partial<PageSetup>) => setP((x) => ({ ...x, ...patch }));
  const select = "h-9 w-full rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus";
  const apply = (value: PageSetup | null) => {
    editor
      .chain()
      .command(({ tr }) => {
        tr.setDocAttribute("page", value);
        return true;
      })
      .run();
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Page setup"
      description="Used when printing, saving as PDF and exporting to Word, and in the page view."
      footer={
        <>
          <Button variant="ghost" className="mr-auto" disabled={readOnly} onClick={() => apply(null)}>
            Reset
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={readOnly} onClick={() => apply(p)}>
            Apply
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
          Paper size
          <select value={p.size} onChange={(e) => set({ size: e.target.value as PageSetup["size"] })} className={select}>
            {(Object.keys(PAGE_SIZES) as PageSetup["size"][]).map((k) => (
              <option key={k} value={k}>
                {PAGE_SIZES[k].label} ({PAGE_SIZES[k].w} × {PAGE_SIZES[k].h} mm)
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">
          Margins
          <select value={p.margin} onChange={(e) => set({ margin: e.target.value as PageSetup["margin"] })} className={select}>
            {(Object.keys(MARGINS) as PageSetup["margin"][]).map((k) => (
              <option key={k} value={k}>
                {MARGINS[k].label} ({MARGINS[k].mm} mm)
              </option>
            ))}
          </select>
        </label>
        <div className="col-span-2">
          <Segmented<PageSetup["orientation"]>
            label="Orientation"
            value={p.orientation}
            onValueChange={(orientation) => set({ orientation })}
            options={[
              { value: "portrait", label: "Portrait" },
              { value: "landscape", label: "Landscape" },
            ]}
          />
        </div>
        {onHeader ? (
          <Button className="col-span-2 justify-self-start" onClick={onHeader}>
            Edit header, footer and page numbers…
          </Button>
        ) : (
          <>
        <TextField className="col-span-2" label="Header" placeholder="Shown at the top of every page" value={p.header} maxLength={200} onChange={(e) => set({ header: e.target.value })} />
        <TextField className="col-span-2" label="Footer" placeholder="Shown at the bottom of every page" value={p.footer} maxLength={200} onChange={(e) => set({ footer: e.target.value })} />
        <label className="col-span-2 flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={p.numbers} onChange={(e) => set({ numbers: e.target.checked })} className="size-4 accent-[var(--accent)]" />
          Page numbers (“Page 2 of 5”) in the footer
        </label>
          </>
        )}
      </div>
      <p className="mt-3 text-xs text-ink-3">Printed headers and footers need a recent Chrome, Edge or Brave; Word export always includes them.</p>
    </Dialog>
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


/** Replaces a range with text that keeps the formatting (and note) of the text it replaces. */
function replaceKeepingMarks(tr: Transaction, m: { from: number; to: number }, text: string) {
  if (!text) return void tr.delete(m.from, m.to);
  const marks = tr.doc.nodeAt(m.from)?.marks ?? [];
  tr.replaceWith(m.from, m.to, tr.doc.type.schema.text(text, marks));
}

function FindBar({ editor, readOnly, onClose }: { editor: Editor; readOnly: boolean; onClose: () => void }) {
  const [q, setQ] = useState(() => {
    const { from, to } = editor.state.selection;
    const picked = editor.state.doc.textBetween(from, to, " ");
    return picked.length < 80 && !picked.includes("\n") ? picked : "";
  });
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const [rep, setRep] = useState("");
  const root = useRef<HTMLElement | null>(editor.view.dom as HTMLElement);
  const found = useDomFind(root, q, options, { skip: "[contenteditable='false']" });
  /** A match's place in the document. */
  const toPos = (r: Range) => {
    try {
      return { from: editor.view.posAtDOM(r.startContainer, r.startOffset), to: editor.view.posAtDOM(r.endContainer, r.endOffset) };
    } catch {
      return null;
    }
  };
  const replaceOne = () => {
    const m = found.ranges[found.index] && toPos(found.ranges[found.index]!);
    if (!m) return;
    editor.chain().command(({ tr }) => (replaceKeepingMarks(tr, m, rep), true)).run();
  };
  const replaceAll = () => {
    const all = found.ranges.map(toPos).filter((m): m is { from: number; to: number } => !!m);
    if (!all.length) return;
    editor
      .chain()
      .command(({ tr }) => {
        for (const m of [...all].reverse()) replaceKeepingMarks(tr, m, rep);
        return true;
      })
      .run();
  };
  return (
    <SharedFindBar
      label="Find in document"
      query={q}
      onQuery={setQ}
      options={options}
      onOptions={setOptions}
      count={found.count}
      index={found.index}
      onNext={found.next}
      onPrev={found.prev}
      onClose={() => {
        onClose();
        editor.commands.focus();
      }}
      replace={readOnly ? undefined : { value: rep, onChange: setRep, onOne: replaceOne, onAll: replaceAll }}
    />
  );
}

/** The word around the cursor, for "Add note" with nothing selected. */
function wordAround(editor: Editor): { from: number; to: number } | null {
  const { $from, from, to } = editor.state.selection;
  if (from !== to) return { from, to };
  const parent = $from.parent;
  if (!parent.isTextblock) return null;
  const text = parent.textBetween(0, parent.content.size, undefined, "\ufffc");
  const off = $from.parentOffset;
  let a = off;
  let b = off;
  while (a > 0 && /[\p{L}\p{N}'’-]/u.test(text[a - 1]!)) a--;
  while (b < text.length && /[\p{L}\p{N}'’-]/u.test(text[b]!)) b++;
  return a === b ? null : { from: from - (off - a), to: from + (b - off) };
}

function DocContextMenu({ editor, at, onClose, onNote }: { editor: Editor; at: { x: number; y: number } | null; onClose: () => void; onNote: () => void }) {
  const hasNote = editor.isActive("note");
  const empty = editor.state.selection.empty;
  const word = at ? wordAround(editor) : null;
  return (
    <Menu open={at !== null} onOpenChange={(o) => !o && onClose()}>
      <MenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: at?.x ?? 0, top: at?.y ?? 0 }} />
      </MenuTrigger>
      <MenuContent label="Document">
        <MenuItem icon={<StickyNote size={14} aria-hidden />} disabled={!hasNote && !word} onSelect={onNote}>
          {hasNote ? "Edit comment…" : empty ? "Comment on this word…" : "Comment on selection…"}
        </MenuItem>
        {hasNote ? <MenuItem onSelect={() => editor.chain().focus().extendMarkRange("note").unsetMark("note").run()}>Remove note</MenuItem> : null}
        <MenuSeparator />
        <MenuItem icon={<Scissors size={14} aria-hidden />} disabled={empty} onSelect={() => (editor.commands.focus(), document.execCommand("cut"))}>
          Cut
        </MenuItem>
        <MenuItem icon={<CopyIcon size={14} aria-hidden />} disabled={empty} onSelect={() => (editor.commands.focus(), document.execCommand("copy"))}>
          Copy
        </MenuItem>
        <MenuItem
          icon={<ClipboardPaste size={14} aria-hidden />}
          onSelect={() =>
            void navigator.clipboard
              .readText()
              .then((t) => editor.chain().focus().insertContent(t).run())
              .catch(() => undefined)
          }
        >
          Paste as plain text
        </MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => editor.chain().focus().selectAll().run()}>Select all</MenuItem>
        <p className="px-2.5 pb-1 pt-1.5 text-2xs text-ink-3">Shift+right-click for the browser&apos;s menu</p>
      </MenuContent>
    </Menu>
  );
}

function DocNoteDialog({ editor, me, onClose, onAdded }: { editor: Editor; me: string; onClose: () => void; onAdded: () => void }) {
  const existing = editor.isActive("note") ? String(editor.getAttributes("note").text ?? "") : "";
  const [range] = useState(() => (existing ? null : wordAround(editor)));
  const [text, setText] = useState(existing);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const save = () => {
    const t = text.trim();
    const c = editor.chain().focus();
    if (existing) (t ? c.extendMarkRange("note").updateAttributes("note", { text: t }) : c.extendMarkRange("note").unsetMark("note")).run();
    else if (t && range) {
      c.setTextSelection(range).setMark("note", commentAttrs(t, me)).run();
      onAdded();
    }
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={existing ? "Edit comment" : "Add a comment"}
      description={existing ? undefined : range ? `On “${editor.state.doc.textBetween(range.from, range.to, " ").slice(0, 60)}”. Exported to Word as a comment.` : "Select some text first."}
      footer={
        <>
          <span className="mr-auto">
            <MicButton onText={(t) => dictateInto(noteRef, text, setText, t)} label="Comment by voice" />
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!existing && !range} onClick={save}>
            {existing && !text.trim() ? "Remove comment" : "Save comment"}
          </Button>
        </>
      }
    >
      <textarea
        ref={noteRef}
        autoFocus
        aria-label="Comment"
        placeholder="Type @ and a name to mention someone"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
        rows={4}
        className="w-full resize-y rounded-sm border border-line bg-surface px-2.5 py-2 text-sm text-ink outline-none focus:shadow-focus"
      />
    </Dialog>
  );
}

/** Google Docs' document outline: the headings, each a jump to its place. */
function DocOutline({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const heads = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const out: { pos: number; level: number; text: string }[] = [];
      e.state.doc.descendants((n, pos) => {
        if (n.type.name === "heading") out.push({ pos, level: Number(n.attrs.level) || 1, text: n.textContent });
        return n.type.name !== "heading";
      });
      return { out, at: e.state.selection.from };
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const current = [...heads.out].reverse().find((h) => h.pos <= heads.at)?.pos;
  return (
    <nav aria-label="Document outline" className="w-56 shrink-0 overflow-auto border-r border-line-subtle bg-app px-2 py-3 text-sm max-md:hidden">
      <div className="mb-2 flex items-center px-1">
        <span className="text-2xs font-medium uppercase tracking-wider text-ink-3">Outline</span>
        <button type="button" onClick={onClose} className="ml-auto rounded-xs px-1 text-xs text-ink-3 hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
          Hide
        </button>
      </div>
      {heads.out.length === 0 ? <p className="px-1 text-xs text-ink-3">Headings you add appear here.</p> : null}
      <ul className="space-y-0.5">
        {heads.out.map((h) => (
          <li key={h.pos}>
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().setTextSelection(h.pos + 1).run();
                const dom = editor.view.nodeDOM(h.pos);
                if (dom instanceof HTMLElement) dom.scrollIntoView({ block: "start", behavior: "smooth" });
              }}
              className={cx("block w-full truncate rounded-xs py-1 pr-1 text-left outline-none transition-colors hover:bg-hover focus-visible:shadow-focus", h.pos === current ? "font-medium text-accent" : "text-ink-2")}
              style={{ paddingLeft: 4 + (h.level - 1) * 12 }}
            >
              {h.text || "Untitled heading"}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
