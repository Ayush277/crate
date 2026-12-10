"use client";

import { countLines, splitName } from "@crate/file-core";
import { WrapText } from "lucide-react";
import { useEffect, useState } from "react";
import { CodeEditor, languageFor } from "@/components/viewers/code-view";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";

/** Text, code, Markdown and data files, edited as text and saved in place as UTF-8. */
export default function TextEditor({ file, blob, onReload }: ViewerProps & { onReload: () => void }) {
  const d = useDecoded(blob);
  const session = useEditorSession<string>({ file, kind: "text", serialize: (t) => new Blob([t], { type: "text/plain;charset=utf-8" }) });
  const [initial, setInitial] = useState<string | null>(null);
  const [lines, setLines] = useState(0);
  const [wrap, setWrap] = useState(file.formatId === "txt" || file.formatId === "md" || file.formatId === "log");

  const decoded = d && !("error" in d) ? d : null;
  useEffect(() => {
    if (decoded && session.recovery === null && initial === null) {
      setInitial(decoded.text); // eslint-disable-line react-hooks/set-state-in-effect
      setLines(countLines(decoded.text));
    }
  }, [decoded, session.recovery, initial]);

  if (d === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this file">{d.error}</ViewerError>;
  if (d.truncated) return <ViewerError file={file} title="This file is too large to edit here">Crate edits text files up to 10 MB. You can still view the first 10 MB or download it.</ViewerError>;
  if (session.recovery) {
    return (
      <RecoveryPrompt
        draft={session.recovery}
        file={file}
        onChoose={(restore) =>
          void session.resolveRecovery(restore).then((v) => {
            const text = typeof v === "string" ? v : d.text;
            setInitial(text);
            setLines(countLines(text));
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
          <Meta>{lines.toLocaleString()} lines</Meta>
          <span className="flex-1" />
          <ToolbarToggle pressed={wrap} onClick={() => setWrap(!wrap)}>
            <WrapText size={14} aria-hidden /> Wrap lines
          </ToolbarToggle>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {d.encoding !== "utf-8" ? <ViewerNotice tone="warn">This file is {d.encoding === "windows-1252" ? "Windows-1252" : "UTF-16"} text. Saving changes converts it to UTF-8.</ViewerNotice> : null}
        <div className="min-h-0 flex-1">
          <CodeEditor
            initial={initial}
            language={languageFor(splitName(file.name).ext)}
            label={`Edit ${file.name}`}
            wrap={wrap}
            lineSeparator={initial.includes("\r\n") ? "\r\n" : "\n"}
            onChange={(t) => {
              setLines(countLines(t));
              session.change(t);
            }}
          />
        </div>
      </div>
    </ViewerFrame>
  );
}
