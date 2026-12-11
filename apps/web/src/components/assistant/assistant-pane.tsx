"use client";

import { decodeText, type FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Tooltip, useToast } from "@crate/ui";
import { ClipboardCopy, ExternalLink, FilePlus2, FileText, Plus, TextSelect, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { AssistantBrowser } from "./assistant-browser";
import { Globe, NotebookPen } from "lucide-react";

/**
 * A manual assistant beside the open file. Crate has no AI built in and connects to none: the user
 * gathers a prompt here, copies it into an assistant opened in their browser, and pastes the answer
 * back. Nothing leaves Crate except through the user's own copy and paste.
 */

const PROVIDERS = [
  { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/" },
  { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app" },
  { id: "claude", name: "Claude", url: "https://claude.ai/new" },
] as const;
type ProviderId = (typeof PROVIDERS)[number]["id"];

interface Session {
  id: string;
  title: string;
  provider: ProviderId;
  prompt: string;
  answer: string;
}

const KEY = "crate.assistant.v1";
const MAX_FILE_TEXT = 20_000;
const TEXT_FORMATS = new Set(["txt", "log", "md", "json", "yaml", "xml", "sql", "source", "csv", "tsv", "svg"]);

const blank = (n: number): Session => ({ id: crypto.randomUUID(), title: `Session ${n}`, provider: "chatgpt", prompt: "", answer: "" });

function load(): { sessions: Session[]; active: string } {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { sessions?: Session[]; active?: string } | null;
    const sessions = (raw?.sessions ?? []).filter((s) => s && typeof s.id === "string" && typeof s.prompt === "string" && typeof s.answer === "string" && PROVIDERS.some((p) => p.id === s.provider)).slice(0, 12);
    if (sessions.length) return { sessions, active: sessions.some((s) => s.id === raw?.active) ? raw!.active! : sessions[0]!.id };
  } catch {
    // Unreadable sessions start fresh.
  }
  const s = blank(1);
  return { sessions: [s], active: s.id };
}

/** The file's text, for text-based files and Crate documents; null for anything else. */
async function fileText(file: FileRecord, getBytes: (f: FileRecord) => Promise<Blob | null>): Promise<string | null> {
  if (!TEXT_FORMATS.has(file.formatId) && file.formatId !== "cratedoc") return null;
  const blob = await getBytes(file);
  if (!blob) return null;
  const text = decodeText(new Uint8Array(await blob.arrayBuffer()), Number.MAX_SAFE_INTEGER).text;
  if (file.formatId !== "cratedoc") return text;
  const { parseDoc, docText } = await import("@/lib/docs/schema");
  const r = parseDoc(text);
  return r.ok ? docText(r.doc.content) : null;
}

/** Text the user has selected inside the file preview, if any. */
function previewSelection(): string {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.anchorNode) return "";
  const el = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement;
  return el?.closest('section[aria-label="Preview"]') ? sel.toString() : "";
}

export function AssistantPane({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { prefs, setPrefs } = useShell();
  const { getBytes, createFile } = useLibrary();
  const toast = useToast();
  const [state, setState] = useState(load);
  const [mode, setMode] = useState<"browser" | "prompt">(() => {
    try {
      return window.localStorage.getItem("crate.assistant.mode") === "prompt" ? "prompt" : "browser";
    } catch {
      return "browser";
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("crate.assistant.mode", mode);
    } catch {
      /* not remembered */
    }
  }, [mode]);
  const [width, setWidth] = useState(prefs.assistantWidth);
  const [hasSelection, setHasSelection] = useState(false);
  const [canUseFile, setCanUseFile] = useState(TEXT_FORMATS.has(file.formatId) || file.formatId === "cratedoc");
  const session = state.sessions.find((s) => s.id === state.active) ?? state.sessions[0]!;
  const provider = PROVIDERS.find((p) => p.id === session.provider)!;

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Storage blocked: sessions last until the page closes.
    }
  }, [state]);

  useEffect(() => {
    const check = () => setHasSelection(previewSelection().length > 0);
    document.addEventListener("selectionchange", check);
    return () => document.removeEventListener("selectionchange", check);
  }, []);

  const update = useCallback((patch: Partial<Session>) => setState((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === s.active ? { ...x, ...patch } : x)) })), []);
  const append = (text: string) => update({ prompt: session.prompt ? `${session.prompt.replace(/\s+$/, "")}\n\n${text}` : text });

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: `Copied the ${what}.` });
    } catch {
      toast.show({ message: `Couldn't copy the ${what}. Select it and press ${navigator.platform.startsWith("Mac") ? "⌘C" : "Ctrl+C"}.`, tone: "danger" });
    }
  };

  const addFile = async () => {
    const text = await fileText(file, getBytes).catch(() => null);
    if (text === null) {
      setCanUseFile(false);
      return;
    }
    const cut = text.length > MAX_FILE_TEXT;
    append(`“${file.name}”${cut ? ` (first ${MAX_FILE_TEXT.toLocaleString()} of ${text.length.toLocaleString()} characters)` : ""}:\n\n${cut ? text.slice(0, MAX_FILE_TEXT) : text}`);
  };

  const saveAnswer = async () => {
    const made = await createFile(`${session.title} answer.md`, file.folderId, new Blob([session.answer.trimEnd() + "\n"], { type: "text/markdown" }));
    toast.show({ message: `Saved “${made.name}” next to “${file.name}”.` });
  };

  const newSession = () =>
    setState((s) => {
      if (s.sessions.length >= 12) return s;
      const n = Math.max(0, ...s.sessions.map((x) => Number(/(\d+)$/.exec(x.title)?.[1] ?? 0))) + 1;
      const fresh = { ...blank(n), provider: session.provider };
      return { sessions: [...s.sessions, fresh], active: fresh.id };
    });

  const closeSession = (id: string) =>
    setState((s) => {
      const rest = s.sessions.filter((x) => x.id !== id);
      if (!rest.length) {
        const fresh = blank(1);
        return { sessions: [fresh], active: fresh.id };
      }
      return { sessions: rest, active: s.active === id ? rest[Math.max(0, s.sessions.findIndex((x) => x.id === id) - 1)]!.id : s.active };
    });

  // Resizing: drag the edge, or focus it and use the arrow keys.
  const drag = useRef<{ x: number; w: number } | null>(null);
  const commitWidth = (w: number) => setPrefs({ assistantWidth: w });
  const clamp = (w: number) => Math.round(Math.min(900, Math.max(300, w)));
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, w: width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => drag.current && setWidth(clamp(drag.current.w + drag.current.x - e.clientX));
  const onPointerUp = () => {
    if (drag.current) commitWidth(width);
    drag.current = null;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    const next = e.key === "ArrowLeft" ? width + step : e.key === "ArrowRight" ? width - step : e.key === "Home" ? 900 : e.key === "End" ? 300 : null;
    if (next === null) return;
    e.preventDefault();
    setWidth(clamp(next));
    commitWidth(clamp(next));
  };

  return (
    <aside
      aria-label="Assistant"
      style={{ ["--assistant-w" as string]: `${width}px` }}
      className="relative flex shrink-0 flex-col border-l border-line-subtle bg-app max-lg:fixed max-lg:inset-0 max-lg:z-[var(--z-dialog)] lg:w-[var(--assistant-w)]"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize assistant"
        aria-valuemin={300}
        aria-valuemax={900}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
        className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize outline-none hover:bg-accent/30 focus-visible:bg-accent/40 max-lg:hidden"
      />
      <div className="flex items-center gap-1 border-b border-line-subtle px-2 py-1.5">
        <div role="tablist" aria-label="Assistant view" className="flex gap-0.5">
          {(
            [
              ["browser", "Browser", <Globe key="g" size={13} aria-hidden />],
              ["prompt", "Prompt", <NotebookPen key="n" size={13} aria-hidden />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={cx("flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-medium outline-none transition-colors focus-visible:shadow-focus", mode === id ? "bg-selected text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <IconButton label="Close assistant" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      {mode === "browser" ? <AssistantBrowser /> : null}
      <div className={cx("flex items-center gap-1 border-b border-line-subtle px-2 py-1.5", mode !== "prompt" && "hidden")}>
        <div role="tablist" aria-label="Assistant sessions" className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
          {state.sessions.map((s) => (
            <div key={s.id} className={cx("group flex shrink-0 items-center rounded-sm", s.id === session.id ? "bg-raised shadow-1" : "hover:bg-hover")}>
              <button
                role="tab"
                type="button"
                aria-selected={s.id === session.id}
                onClick={() => setState((x) => ({ ...x, active: s.id }))}
                className="h-7 rounded-sm px-2 text-xs outline-none focus-visible:shadow-focus"
              >
                {s.title}
              </button>
              {state.sessions.length > 1 ? (
                <IconButton label={`Close ${s.title}`} size="sm" className="size-6" onClick={() => closeSession(s.id)}>
                  <X size={12} aria-hidden />
                </IconButton>
              ) : null}
            </div>
          ))}
        </div>
        <IconButton label="New session" size="sm" disabled={state.sessions.length >= 12} onClick={newSession}>
          <Plus size={14} aria-hidden />
        </IconButton>
      </div>

      <div role="tabpanel" aria-label={session.title} hidden={mode !== "prompt"} className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3 text-sm">
        <p role="note" className="rounded-sm border border-line-subtle bg-sunken px-2.5 py-2 text-xs text-ink-2">
          <strong className="font-medium text-ink">Crate sends nothing to an AI.</strong> Gather text from the file here, copy it, and paste it into ChatGPT, Gemini or Claude in the Browser tab. Paste the answer back to keep it beside the file.
        </p>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-2">1 · Your prompt</span>
          <textarea
            value={session.prompt}
            onChange={(e) => update({ prompt: e.target.value })}
            rows={8}
            placeholder="Ask something, then add text from the file below."
            className="min-h-32 resize-y rounded-sm border border-line bg-surface px-2.5 py-2 font-[inherit] text-sm outline-none focus-visible:shadow-focus"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          <Tooltip content={hasSelection ? "Add the text you selected in the file" : "Select text in the file first"}>
            <Button size="sm" variant="ghost" icon={<TextSelect size={14} aria-hidden />} disabled={!hasSelection} onMouseDown={(e) => e.preventDefault()} onClick={() => append(previewSelection())}>
              Add selection
            </Button>
          </Tooltip>
          <Tooltip content={canUseFile ? `Add the text of “${file.name}” (up to ${MAX_FILE_TEXT.toLocaleString()} characters)` : "Only text files and Crate documents. Use Convert… to make plain text first."}>
            <Button size="sm" variant="ghost" icon={<FileText size={14} aria-hidden />} disabled={!canUseFile} onClick={() => void addFile()}>
              Add file text
            </Button>
          </Tooltip>
        </div>
        <p className="text-xs text-ink-3">{session.prompt ? `${session.prompt.length.toLocaleString()} characters. This is exactly what you'll be sharing.` : "What you add appears here first, so you can see exactly what you'd share."}</p>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="primary" icon={<ClipboardCopy size={14} aria-hidden />} disabled={!session.prompt.trim()} onClick={() => void copy(session.prompt, "prompt")}>
            Copy prompt
          </Button>
          <label className="sr-only" htmlFor="assistant-provider">
            Assistant to open
          </label>
          <select
            id="assistant-provider"
            value={session.provider}
            onChange={(e) => update({ provider: e.target.value as ProviderId })}
            className="h-8 rounded-sm border border-line bg-surface px-2 text-xs outline-none focus-visible:shadow-focus"
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <a
            href={provider.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus"
          >
            Open {provider.name} <ExternalLink size={12} aria-hidden />
            <span className="sr-only">(opens in your browser; not connected to Crate)</span>
          </a>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-2">2 · The answer</span>
          <textarea
            value={session.answer}
            onChange={(e) => update({ answer: e.target.value })}
            rows={8}
            placeholder={`Paste ${provider.name}'s answer here to keep it beside the file.`}
            className="min-h-32 resize-y rounded-sm border border-line bg-surface px-2.5 py-2 font-[inherit] text-sm outline-none focus-visible:shadow-focus"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="ghost" icon={<ClipboardCopy size={14} aria-hidden />} disabled={!session.answer.trim()} onClick={() => void copy(session.answer, "answer")}>
            Copy answer
          </Button>
          <Button size="sm" variant="ghost" icon={<FilePlus2 size={14} aria-hidden />} disabled={!session.answer.trim()} onClick={() => void saveAnswer()}>
            Save as Markdown file
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 size={14} aria-hidden />} disabled={!session.prompt && !session.answer} onClick={() => update({ prompt: "", answer: "" })}>
            Clear
          </Button>
        </div>
        <p className="mt-auto text-2xs text-ink-3">Sessions are kept in this browser only, until you clear or close them.</p>
      </div>
    </aside>
  );
}
