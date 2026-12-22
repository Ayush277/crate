"use client";

import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, StateEffect, type Extension } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { Decoration, drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { useEffect, useRef } from "react";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import type { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { openCodeFind, useCodeFind } from "@/components/find/code-find";
import { leftSaver, mayFocus, readLeft } from "@/lib/left-at";

export type CodeLanguage = "plain" | "json" | "xml" | "yaml" | "markdown" | "javascript" | "typescript" | "jsx" | "tsx" | "python" | "css" | "html" | "sql";

const languages: Record<CodeLanguage, () => Extension> = {
  plain: () => [],
  json: () => json(),
  xml: () => xml(),
  yaml: () => yaml(),
  markdown: () => markdown(),
  javascript: () => javascript(),
  typescript: () => javascript({ typescript: true }),
  jsx: () => javascript({ jsx: true }),
  tsx: () => javascript({ jsx: true, typescript: true }),
  python: () => python(),
  css: () => css(),
  html: () => html(),
  sql: () => sql(),
};

const byExtension: Record<string, CodeLanguage> = {
  json: "json",
  xml: "xml",
  svg: "xml",
  yaml: "yaml",
  yml: "yaml",
  md: "markdown",
  markdown: "markdown",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  py: "python",
  css: "css",
  html: "html",
  htm: "html",
  sql: "sql",
};

export function languageFor(ext: string): CodeLanguage {
  return byExtension[ext.toLowerCase()] ?? "plain";
}

/** Syntax colours come from design tokens so both themes pass contrast checks. */
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword, t.definitionKeyword], color: "var(--syntax-keyword)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--syntax-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--syntax-number)" },
  { tag: [t.propertyName, t.attributeName, t.definition(t.variableName), t.function(t.variableName)], color: "var(--syntax-property)" },
  { tag: [t.tagName, t.typeName, t.className], color: "var(--syntax-tag)" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.meta], color: "var(--text-3)", fontStyle: "italic" },
  { tag: t.heading, fontWeight: "600", color: "var(--text)" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strong, fontWeight: "600" },
  { tag: t.link, color: "var(--accent)", textDecoration: "underline" },
  { tag: t.invalid, color: "var(--danger)" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "var(--bg-surface)", color: "var(--text)", fontSize: "13px" },
  ".cm-scroller": { fontFamily: "var(--app-mono, var(--font-geist-mono)), ui-monospace, SFMono-Regular, Menlo, monospace", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { caretColor: "var(--accent)", padding: "8px 0" },
  ".cm-gutters": { backgroundColor: "var(--bg-app)", color: "var(--text-3)", borderRight: "1px solid var(--border-subtle)" },
  ".cm-activeLine": { backgroundColor: "var(--bg-hover)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--bg-hover)", color: "var(--text-2)" },
  "&.cm-focused": { outline: "none" },
  "&.cm-focused .cm-content": { boxShadow: "none" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--bg-selected) !important" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--warn) 25%, transparent)" },
  ".cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, var(--warn) 45%, transparent)" },
  ".cm-panels": { backgroundColor: "var(--bg-raised)", color: "var(--text)", borderColor: "var(--border-subtle)" },
  ".cm-panel input, .cm-panel button": { fontFamily: "inherit", fontSize: "12px" },
  ".cm-error-line": { backgroundColor: "color-mix(in srgb, var(--danger) 14%, transparent)" },
});

export interface CodeViewProps {
  text: string;
  language: CodeLanguage;
  label: string;
  wrap?: boolean;
  /** 1-based line to mark as an error and scroll to. */
  errorLine?: number | undefined;
  /** Opens the find bar each time this goes up. */
  find?: number;
}

/** Read-only CodeMirror: selectable, searchable (⌘/Ctrl+F inside), never editable. */
export function CodeView({ text, language, label, wrap = false, errorLine, find = 0 }: CodeViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const made = useRef<EditorView | null>(null);
  const finder = useCodeFind();
  const { extension } = finder;

  useEffect(() => {
    if (!host.current) return;
    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLine(),
      drawSelection(),
      extension,
      highlightSelectionMatches(),
      keymap.of(searchKeymap),
      EditorState.readOnly.of(true),
      EditorView.contentAttributes.of({ "aria-label": label, "aria-readonly": "true" }),
      languages[language](),
      syntaxHighlighting(highlight),
      theme,
    ];
    if (wrap) extensions.push(EditorView.lineWrapping);
    const view = new EditorView({ state: EditorState.create({ doc: text, extensions }), parent: host.current });
    if (errorLine && errorLine >= 1 && errorLine <= view.state.doc.lines) {
      const pos = view.state.doc.line(errorLine).from;
      view.dispatch({
        selection: { anchor: pos },
        effects: [
          StateEffect.appendConfig.of(EditorView.decorations.of(Decoration.set([Decoration.line({ class: "cm-error-line" }).range(pos)]))),
          EditorView.scrollIntoView(pos, { y: "center" }),
        ],
      });
    }
    made.current = view;
    return () => view.destroy();
  }, [text, language, label, wrap, errorLine, extension]);

  useEffect(() => {
    if (find && made.current) openCodeFind(made.current);
  }, [find]);

  return (
    <>
      <div ref={host} className="h-full min-h-0" data-testid="code-view" />
      {finder.panel}
    </>
  );
}

export interface CodeEditorProps {
  initial: string;
  language: CodeLanguage;
  label: string;
  wrap: boolean;
  onChange: (text: string) => void;
  /** Kept on save, so Windows (CRLF) files stay CRLF. */
  lineSeparator?: "\n" | "\r\n";
  /** Receives the CodeMirror view once it exists (and null when it goes), for toolbars that edit the text. */
  onReady?: (view: EditorView | null) => void;
  /** The browser's spell check: for prose (Markdown, plain text), never for code or data. */
  spellcheck?: boolean;
  /** Live editing: the text comes from, and goes to, a shared document; undo is per person. */
  collab?: { text: Y.Text; awareness: Awareness; readOnly: boolean };
  /** More CodeMirror behaviour, set once when the editor is made (e.g. clickable checkboxes). */
  extra?: Extension;
  /** The file this is, to reopen it at the cursor. */
  fileId?: string;
  /** Line numbers in the gutter; on by default, off for notes that should read like a page. */
  numbers?: boolean;
}

/**
 * Editable CodeMirror with undo history and search. Tab is left to the browser so keyboard users
 * can always move on (CodeMirror's own accessibility guidance). The document is created once;
 * the parent receives every change and never pushes text back in.
 */
export function CodeEditor({ initial, language, label, wrap, onChange, lineSeparator = "\n", onReady, spellcheck = false, collab, extra = [], numbers = true, fileId }: CodeEditorProps) {
  const finder = useCodeFind();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const wrapping = useRef(new Compartment());
  const gutter = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onChangeRef.current = onChange;
    onReadyRef.current = onReady;
  });

  useEffect(() => {
    if (!host.current) return;
    const saver = fileId && !collab ? leftSaver(fileId) : null;
    const v = new EditorView({
      state: EditorState.create({
        doc: collab ? collab.text.toString() : initial,
        extensions: [
          gutter.current.of(numbers ? lineNumbers() : []),
          extra,
          highlightActiveLine(),
          drawSelection(),
          collab
            ? [yCollab(collab.text, collab.awareness, { undoManager: new Y.UndoManager(collab.text) }), keymap.of(yUndoManagerKeymap), ...(collab.readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [])]
            : history(),
          EditorState.lineSeparator.of(lineSeparator),
          finder.extension,
          highlightSelectionMatches(),
          // In Markdown, Tab and Shift+Tab indent and outdent list items (Escape, then Tab, leaves the editor).
          keymap.of([...searchKeymap, ...(collab ? [] : historyKeymap), ...(language === "markdown" ? [indentWithTab] : []), ...defaultKeymap]),
          EditorView.contentAttributes.of({ "aria-label": label, spellcheck: spellcheck ? "true" : "false", autocorrect: "off", autocapitalize: "off" }),
          languages[language](),
          syntaxHighlighting(highlight),
          theme,
          wrapping.current.of([]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.sliceDoc()); // sliceDoc joins with the configured line separator
            if (u.docChanged || u.selectionSet) saver?.note({ pos: u.state.selection.main.head });
          }),
        ],
      }),
      parent: host.current,
    });
    view.current = v;
    // Back to the word being written, with the same lines in view.
    const left = fileId && !collab ? readLeft(fileId) : {};
    const size = v.state.doc.length;
    if (left.pos !== undefined || left.top) {
      v.dispatch({ selection: { anchor: Math.min(size, left.pos ?? 0) }, effects: EditorView.scrollIntoView(Math.min(size, left.top ?? left.pos ?? 0), { y: left.top === undefined ? "center" : "start" }) });
      if (left.pos !== undefined && mayFocus()) v.focus();
    }
    const onScroll = () => saver?.note({ top: v.lineBlockAtHeight(Math.max(0, v.scrollDOM.scrollTop - v.documentPadding.top) + 1).from });
    v.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    onReadyRef.current?.(v);
    return () => {
      v.scrollDOM.removeEventListener("scroll", onScroll);
      saver?.stop();
      onReadyRef.current?.(null);
      v.destroy();
    };
    // The editor owns its document after creation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, label, lineSeparator]);

  useEffect(() => {
    view.current?.dispatch({ effects: wrapping.current.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }, [wrap]);

  useEffect(() => {
    view.current?.dispatch({ effects: gutter.current.reconfigure(numbers ? lineNumbers() : []) });
  }, [numbers]);

  return (
    <>
      <div ref={host} className="h-full min-h-0" data-testid="code-editor" />
      {finder.panel}
    </>
  );
}
