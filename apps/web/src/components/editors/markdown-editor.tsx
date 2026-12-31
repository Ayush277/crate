"use client";

import { MicButton } from "@/components/voice/mic-button";
import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from "@crate/ui";
import type { EditorView } from "@codemirror/view";
import { Bold, Code, Eye, Heading, Italic, Link2, List, ListChecks, ListOrdered, ListTree, Minus, PenLine, Quote, SquareCode, Strikethrough, Table, WrapText, Printer } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeEditor } from "@/components/viewers/code-view";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, ViewSwitch, type ViewerProps } from "@/components/viewers/frame";
import { MarkdownOutline, previewBase, useDecoded } from "@/components/viewers/text-viewer";
import { printMarkdown } from "@/lib/print";
import { CODE_BLOCK, DIVIDER, insertBlock, makeLink, outline, stats, TABLE, toggleLines, toggleTask, toggleWrap, type Edit, type Heading as Head, type LineKind } from "@/lib/markdown/edit";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";
import { useShell } from "@/components/shell/shell-context";
import type { LiveProvider } from "@/lib/live/provider";
import { FIELD } from "@/lib/live/rooms";

type Layout = "write" | "split" | "preview";





/** Markdown notes: a formatting toolbar, live preview beside the text, an outline and word count. Saved in place. */
export default function MarkdownEditor({ file, blob, onReload, room = null }: ViewerProps & { onReload: () => void; room?: LiveProvider | null }) {
  const { prefs } = useShell();
  const d = useDecoded(blob);
  const session = useEditorSession<string>({ file, kind: "text", serialize: (t) => new Blob([t], { type: "text/markdown;charset=utf-8" }) });
  const { change } = session;
  const [initial, setInitial] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [layout, setLayout] = useState<Layout>("split");
  const [wrap, setWrap] = useState(true);
  const [showOutline, setShowOutline] = useState(false);
  const [view, setView] = useState<EditorView | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const shown = useDeferredValue(text);

  const decoded = d && !("error" in d) ? d : null;
  useEffect(() => {
    if (decoded && (room || session.recovery === null) && initial === null) {
      const shared = room ? room.doc.getText(FIELD.text).toString() : null;
      const now = shared || (room?.synced ? "" : decoded.text);
      setInitial(shared ?? now); // eslint-disable-line react-hooks/set-state-in-effect
      setText(now);
      // What others changed while it was closed goes into this person's own file too.
      if (room && now !== decoded.text) change(now);
    }
  }, [decoded, session.recovery, initial, room, change]);

  const heads = useMemo(() => outline(shown), [shown]);
  const count = useMemo(() => stats(shown), [shown]);

  const apply = (make: (doc: string, from: number, to: number) => Edit) => {
    const v = view;
    if (!v) return;
    const { from, to } = v.state.selection.main;
    const e = make(v.state.doc.toString(), from, to);
    v.dispatch({ changes: { from: e.from, to: e.to, insert: e.insert }, selection: { anchor: e.anchor, head: e.head }, scrollIntoView: true });
    v.focus();
  };
  const wrapWith = (mark: string, placeholder: string) => apply((doc, f, t) => toggleWrap(doc, f, t, mark, placeholder));
  const lines = (kind: LineKind) => apply((doc, f, t) => toggleLines(doc, f, t, kind));
  const block = (b: string, select?: [number, number]) => apply((doc, f, t) => insertBlock(doc, f, t, b, select));

  /** Ticking a checklist item in the preview changes its line in the text. */
  const tick = (line: number) => {
    const v = view;
    if (!v) return;
    const next = toggleTask(v.state.doc.toString(), line);
    if (next === null) return;
    const l = v.state.doc.line(line);
    const newLine = next.split("\n")[line - 1]!;
    v.dispatch({ changes: { from: l.from, to: l.to, insert: newLine } });
  };

  const jump = (h: Head) => {
    if (layout !== "write") {
      const el = previewRef.current?.querySelector(`#md-${CSS.escape(h.id)}`);
      el?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    const v = view;
    if (v && layout !== "preview") {
      const pos = v.state.doc.line(Math.min(h.line, v.state.doc.lines)).from;
      v.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
      v.focus();
    }
  };

  const components = useMemo<Components>(
    () => ({
      ...previewBase,
      li: ({ node, children, className }) => {
        const line = node?.position?.start.line;
        const task = className?.includes("task-list-item");
        return (
          <li
            className={className}
            onClick={(e) => {
              if (task && line && (e.target as HTMLElement).matches("input[type=checkbox]")) tick(line);
            }}
          >
            {children}
          </li>
        );
      },
      input: ({ checked, type }) =>
        type === "checkbox" ? <input type="checkbox" checked={!!checked} onChange={() => undefined} aria-label={checked ? "Done; click to untick" : "Click to tick"} className="cursor-pointer" /> : null,
    }),
    // tick reads only the editor view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view],
  );

  const onKey = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const run = k === "b" ? () => wrapWith("**", "bold text") : k === "i" ? () => wrapWith("*", "italic text") : k === "k" ? () => apply(makeLink) : k === "x" && e.shiftKey ? () => wrapWith("~~", "struck text") : null;
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  };

  if (d === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  if (d.truncated) return <ViewerError file={file} title="This file is too large to edit here">Crate edits text files up to 10 MB. You can still view the first 10 MB or download it.</ViewerError>;
  if (session.recovery && !room) {
    return (
      <RecoveryPrompt
        draft={session.recovery}
        file={file}
        onChoose={(restore) =>
          void session.resolveRecovery(restore).then((v) => {
            const t = typeof v === "string" ? v : d.text;
            setInitial(t);
            setText(t);
          })
        }
      />
    );
  }
  if (initial === null) return null;

  const tool = (label: string, onClick: () => void, children: ReactNode) => (
    <IconButton label={label} size="sm" disabled={layout === "preview"} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </IconButton>
  );

  return (
    <ViewerFrame
      toolbar={
        <>
          <SaveStatus session={session} sep />
          <ViewSwitch
            label="Layout"
            value={layout}
            onChange={setLayout}
            options={[
              ["write", "Write"],
              ["split", "Split"],
              ["preview", "Preview"],
            ]}
          />
          <Sep />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" aria-label="Heading" disabled={layout === "preview"} icon={<Heading size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()} />
            </MenuTrigger>
            <MenuContent label="Heading">
              <MenuItem onSelect={() => lines("h1")}>
                <span className="text-lg font-semibold">Heading 1</span>
              </MenuItem>
              <MenuItem onSelect={() => lines("h2")}>
                <span className="text-md font-semibold">Heading 2</span>
              </MenuItem>
              <MenuItem onSelect={() => lines("h3")}>
                <span className="font-semibold">Heading 3</span>
              </MenuItem>
            </MenuContent>
          </Menu>
          {tool("Bold (Ctrl+B)", () => wrapWith("**", "bold text"), <Bold size={14} aria-hidden />)}
          {tool("Italic (Ctrl+I)", () => wrapWith("*", "italic text"), <Italic size={14} aria-hidden />)}
          {tool("Strikethrough (Ctrl+Shift+X)", () => wrapWith("~~", "struck text"), <Strikethrough size={14} aria-hidden />)}
          {tool("Inline code", () => wrapWith("`", "code"), <Code size={14} aria-hidden />)}
          {tool("Link (Ctrl+K)", () => apply(makeLink), <Link2 size={14} aria-hidden />)}
          <Sep />
          {tool("Bulleted list", () => lines("bullet"), <List size={14} aria-hidden />)}
          {tool("Numbered list", () => lines("number"), <ListOrdered size={14} aria-hidden />)}
          {tool("Checklist", () => lines("task"), <ListChecks size={14} aria-hidden />)}
          {tool("Quote", () => lines("quote"), <Quote size={14} aria-hidden />)}
          <Sep />
          {tool("Table", () => block(TABLE, [2, 8]), <Table size={14} aria-hidden />)}
          {tool("Code block", () => block(CODE_BLOCK, [4, 8]), <SquareCode size={14} aria-hidden />)}
          {tool("Divider", () => block(DIVIDER), <Minus size={14} aria-hidden />)}
          {layout !== "preview" ? view ? <MicButton onText={(t) => { const sel = view.state.selection.main; const before = view.state.sliceDoc(Math.max(0, sel.from - 1), sel.from); const text = (before && !/\s/.test(before) ? " " : "") + t; view.dispatch(view.state.replaceSelection(text)); view.focus(); }} /> : null : null}
          <span className="flex-1" />
          <Meta>
            {count.words.toLocaleString()} {count.words === 1 ? "word" : "words"} · {count.minutes} min read
          </Meta>
          <ToolbarToggle pressed={showOutline} onClick={() => setShowOutline(!showOutline)} label="Outline">
            <ListTree size={14} aria-hidden />
          </ToolbarToggle>
          <ToolbarToggle pressed={wrap} onClick={() => setWrap(!wrap)} label="Wrap lines">
            <WrapText size={14} aria-hidden />
          </ToolbarToggle>
          <IconButton label="Print or save as PDF" size="sm" onClick={() => void printMarkdown(text, file.name)}>
            <Printer size={14} aria-hidden />
          </IconButton>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {d.encoding !== "utf-8" ? <ViewerNotice tone="warn">This file is {d.encoding === "windows-1252" ? "Windows-1252" : "UTF-16"} text. Saving changes converts it to UTF-8.</ViewerNotice> : null}
        <div className="flex min-h-0 flex-1">
          {showOutline ? <MarkdownOutline items={heads} onPick={jump} /> : null}
          {/* The text editor stays mounted in every layout, so undo history and the cursor survive switching. */}
          <div className={cx("min-h-0 min-w-0", layout === "preview" ? "hidden" : "flex-1", layout === "split" && "border-r border-line-subtle")} onKeyDownCapture={onKey}>
            <CodeEditor
              fileId={file.id}
              initial={initial}
              language="markdown"
              label={`Edit ${file.name}`}
              spellcheck={prefs.spellcheck}
              wrap={wrap}
              lineSeparator={initial.includes("\r\n") ? "\r\n" : "\n"}
              collab={room ? { text: room.doc.getText(FIELD.text), awareness: room.awareness, readOnly: !room.canEdit } : undefined}
              onReady={setView}
              onChange={(t) => {
                setText(t);
                if (room && !room.synced && !t) return; // the blank text shown before the shared copy arrives
              session.change(t);
              }}
            />
          </div>
          {layout !== "write" ? (
            <div ref={previewRef} className="min-h-0 min-w-0 flex-1 overflow-auto bg-surface" tabIndex={0} role="document" aria-label={`Preview of ${file.name}`}>
              <article className="crate-md mx-auto max-w-[72ch] px-6 py-8">
                {shown.trim() ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
                    {shown}
                  </ReactMarkdown>
                ) : (
                  <p className="flex items-center gap-2 text-ink-3">
                    {layout === "split" ? <PenLine size={14} aria-hidden /> : <Eye size={14} aria-hidden />} Start writing; the preview appears here.
                  </p>
                )}
              </article>
            </div>
          ) : null}
        </div>
      </div>
    </ViewerFrame>
  );
}

