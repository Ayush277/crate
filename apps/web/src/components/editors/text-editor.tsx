"use client";

import { FONTS, SIZES, setTextStyle, useTextStyle, type TextStyle } from "@/lib/text-style";
import { MicButton } from "@/components/voice/mic-button";
import { countLines, splitName } from "@crate/file-core";
import { Button, cx, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import type { EditorView } from "@codemirror/view";
import { AlertTriangle, Braces, CheckCircle2, ChevronDown, NotebookPen, Type, WrapText } from "lucide-react";
import { notebookable, useNotebookCopy } from "@/components/library/notebook-copy";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { sortKeys } from "@/lib/json/tools";
import { parseJson } from "@/lib/viewers/parse";
import { CodeEditor, languageFor } from "@/components/viewers/code-view";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";
import { useShell } from "@/components/shell/shell-context";
import type { LiveProvider } from "@/lib/live/provider";
import { FIELD } from "@/lib/live/rooms";

/** Text, code, Markdown and data files, edited as text and saved in place as UTF-8. */
export default function TextEditor({ file, blob, onReload, room = null }: ViewerProps & { onReload: () => void; room?: LiveProvider | null }) {
  const notebookCopy = useNotebookCopy();
  const { prefs } = useShell();
  const d = useDecoded(blob);
  const session = useEditorSession<string>({ file, kind: "text", serialize: (t) => new Blob([t], { type: "text/plain;charset=utf-8" }) });
  const [initial, setInitial] = useState<string | null>(null);
  const [lines, setLines] = useState(0);
  const look = useTextStyle();
  const plainLook = file.formatId === "txt" || file.formatId === "log";
  const [wrap, setWrap] = useState(file.formatId === "txt" || file.formatId === "md" || file.formatId === "log");
  const isJson = file.formatId === "json";
  const [view, setView] = useState<EditorView | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const checked = useDeferredValue(current);
  const toast = useToast();
  const jsonState = useMemo(() => (isJson && checked !== null ? parseJson(checked) : null), [isJson, checked]);

  /** Rewrites the whole file as one undo step (Format, Minify, Sort keys). */
  const reshape = (how: "pretty" | "tabs" | "min" | "sorted") => {
    if (!view) return;
    const r = parseJson(view.state.doc.toString());
    if (!r.ok) return toast.show({ message: `Fix the JSON first: ${r.error.line ? `line ${r.error.line}: ` : ""}${r.error.message}`, tone: "danger" });
    const v = how === "sorted" ? sortKeys(r.value) : r.value;
    const insert = how === "min" ? JSON.stringify(v) : JSON.stringify(v, null, how === "tabs" ? "\t" : 2) + "\n";
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert } });
    view.focus();
  };

  const decoded = d && !("error" in d) ? d : null;
  useEffect(() => {
    if (decoded && (room || session.recovery === null) && initial === null) {
      setInitial(room ? room.doc.getText(FIELD.text).toString() : decoded.text); // eslint-disable-line react-hooks/set-state-in-effect
      setLines(countLines(decoded.text));
      setCurrent(decoded.text);
    }
  }, [decoded, session.recovery, initial, room]);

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
            const text = typeof v === "string" ? v : d.text;
            setInitial(text);
            setLines(countLines(text));
            setCurrent(text);
          })
        }
      />
    );
  }
  if (initial === null) return null;

  return (
    <ViewerFrame
      toolbar={
        <>
          <SaveStatus session={session} />
          <Sep />
          {view ? <MicButton onText={(t) => { const sel = view.state.selection.main; const before = view.state.sliceDoc(Math.max(0, sel.from - 1), sel.from); const text = (before && !/\s/.test(before) ? " " : "") + t; view.dispatch(view.state.replaceSelection(text)); view.focus(); }} /> : null}
          <Meta>{lines.toLocaleString()} lines</Meta>
          {isJson ? (
            <>
              <Sep />
              {jsonState === null || jsonState.ok ? (
                <span className="inline-flex items-center gap-1 text-ok">
                  <CheckCircle2 size={13} aria-hidden /> Valid JSON
                </span>
              ) : (
                <span role="status" className="inline-flex min-w-0 items-center gap-1 text-danger" title={jsonState.error.message}>
                  <AlertTriangle size={13} aria-hidden className="shrink-0" />
                  <span className="truncate">
                    {jsonState.error.line ? `Line ${jsonState.error.line}: ` : ""}
                    {jsonState.error.message}
                  </span>
                </span>
              )}
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" icon={<Braces size={14} aria-hidden />}>
                    Format <ChevronDown size={12} aria-hidden />
                  </Button>
                </MenuTrigger>
                <MenuContent label="Format JSON">
                  <MenuItem onSelect={() => reshape("pretty")}>Format (2 spaces)</MenuItem>
                  <MenuItem onSelect={() => reshape("tabs")}>Format (tabs)</MenuItem>
                  <MenuItem onSelect={() => reshape("sorted")}>Sort keys A to Z</MenuItem>
                  <MenuSeparator />
                  <MenuItem onSelect={() => reshape("min")}>Minify (one line)</MenuItem>
                </MenuContent>
              </Menu>
            </>
          ) : null}
          <span className="flex-1" />
          {notebookable(file) ? (
            <Button size="sm" variant="ghost" icon={<NotebookPen size={14} aria-hidden />} title="Plain text has no formatting. A notebook copy is a Crate document with headings, lists, pictures and drawings; this file stays as it is." onClick={() => void notebookCopy(file)}>
              Notebook copy
            </Button>
          ) : null}
          {plainLook ? (
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" variant="ghost" icon={<Type size={14} aria-hidden />}>
                  Look <ChevronDown size={12} aria-hidden />
                </Button>
              </MenuTrigger>
              <MenuContent label="How the text looks">
                {(Object.keys(FONTS) as TextStyle["font"][]).map((f) => (
                  <MenuItem key={f} onSelect={() => setTextStyle({ font: f })}>
                    <span style={{ fontFamily: FONTS[f].css }}>{FONTS[f].label}</span>
                    {look.font === f ? " ✓" : ""}
                  </MenuItem>
                ))}
                <MenuSeparator />
                {SIZES.map((n) => (
                  <MenuItem key={n} onSelect={() => setTextStyle({ size: n })}>
                    {n} px{look.size === n ? " ✓" : ""}
                  </MenuItem>
                ))}
                <MenuSeparator />
                {(["plain", "lined", "grid"] as const).map((p) => (
                  <MenuItem key={p} onSelect={() => setTextStyle({ paper: p })}>
                    {p === "plain" ? "Plain paper" : p === "lined" ? "Lined paper" : "Grid paper"}
                    {look.paper === p ? " ✓" : ""}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          ) : null}
          <ToolbarToggle pressed={wrap} onClick={() => setWrap(!wrap)}>
            <WrapText size={14} aria-hidden /> Wrap lines
          </ToolbarToggle>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {d.encoding !== "utf-8" ? <ViewerNotice tone="warn">This file is {d.encoding === "windows-1252" ? "Windows-1252" : "UTF-16"} text. Saving changes converts it to UTF-8.</ViewerNotice> : null}
        <div className={cx("min-h-0 flex-1", plainLook && "crate-txt")} data-paper={plainLook ? look.paper : undefined} style={plainLook ? ({ "--txt-font": FONTS[look.font].css, "--txt-size": `${look.size}px` } as React.CSSProperties) : undefined}>
          <CodeEditor
            initial={initial}
            language={languageFor(splitName(file.name).ext)}
            label={`Edit ${file.name}`}
            spellcheck={prefs.spellcheck && languageFor(splitName(file.name).ext) === "plain" && file.formatId === "txt"}
            wrap={wrap}
            lineSeparator={initial.includes("\r\n") ? "\r\n" : "\n"}
            collab={room ? { text: room.doc.getText(FIELD.text), awareness: room.awareness, readOnly: !room.canEdit } : undefined}
            onReady={setView}
            onChange={(t) => {
              setLines(countLines(t));
              if (isJson) setCurrent(t);
              if (room && !room.synced && !t) return; // the blank text shown before the shared copy arrives
              session.change(t);
            }}
          />
        </div>
      </div>
    </ViewerFrame>
  );
}
