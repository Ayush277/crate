"use client";

import type { FileRecord } from "@crate/file-core";
import { cx, IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from "@crate/ui";
import { ChevronUp, Globe, History, Sparkles, SquarePen, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChatBox, useFileChat } from "@/components/ai/chat-box";
import { useShell } from "@/components/shell/shell-context";
import { AssistantBrowser } from "./assistant-browser";

const MODE = "crate.assistant.mode";
const small = () => window.matchMedia("(max-width: 1023px)").matches;

/**
 * The panel beside an open file: Crate's own chat, which knows the file, or an AI website in a tab.
 * On a phone it comes up from the bottom, and folds to a line while showing a place in the file.
 */
export function AssistantPane({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { prefs, setPrefs } = useShell();
  const { chat, others, pick, fresh } = useFileChat(file.id);
  const [mode, setMode] = useState<"chat" | "web">(() => {
    try {
      return window.localStorage.getItem(MODE) === "web" ? "web" : "chat";
    } catch {
      return "chat";
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(MODE, mode);
    } catch {
      /* not remembered */
    }
  }, [mode]);
  const [folded, setFolded] = useState<string | null>(null);
  const went = useCallback((words: string) => small() && setFolded(words || "Back to the answer"), []);
  const [width, setWidth] = useState(prefs.assistantWidth);

  // Resizing: drag the edge, or focus it and use the arrow keys.
  const drag = useRef<{ x: number; w: number } | null>(null);
  const clamp = (w: number) => Math.round(Math.min(900, Math.max(300, w)));
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, w: width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerUp = () => {
    if (drag.current) setPrefs({ assistantWidth: width });
    drag.current = null;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    const next = e.key === "ArrowLeft" ? width + step : e.key === "ArrowRight" ? width - step : e.key === "Home" ? 900 : e.key === "End" ? 300 : null;
    if (next === null) return;
    e.preventDefault();
    setWidth(clamp(next));
    setPrefs({ assistantWidth: clamp(next) });
  };

  return (
    <>
      {folded !== null ? null : <button type="button" aria-label="Close the chat" tabIndex={-1} onClick={onClose} className="crate-scrim fixed inset-0 z-[var(--z-overlay)] lg:hidden" />}
      <aside
        aria-label="Ask AI"
        style={{ ["--assistant-w" as string]: `${width}px` }}
        className={cx(
          "crate-chat-pane relative flex shrink-0 flex-col border-l border-line-subtle bg-app lg:w-[var(--assistant-w)]",
          "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-[var(--z-dialog)] max-lg:rounded-t-2xl max-lg:border-l-0 max-lg:border-t max-lg:shadow-2",
          folded === null && "max-lg:top-[max(10dvh,3rem)]",
        )}
      >
        {folded !== null ? (
          <button type="button" onClick={() => setFolded(null)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:shadow-focus lg:hidden">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
              <Sparkles size={16} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">Back to the chat</span>
              <span className="block truncate text-xs text-ink-3">{folded}</span>
            </span>
            <ChevronUp size={16} aria-hidden className="text-ink-3" />
          </button>
        ) : null}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the chat"
          aria-valuemin={300}
          aria-valuemax={900}
          aria-valuenow={width}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={(e) => drag.current && setWidth(clamp(drag.current.w + drag.current.x - e.clientX))}
          onPointerUp={onPointerUp}
          onKeyDown={onKeyDown}
          className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize outline-none hover:bg-accent/30 focus-visible:bg-accent/40 max-lg:hidden"
        />
        <div className={cx("flex min-h-0 flex-1 flex-col", folded !== null && "max-lg:hidden")}>
          <div className="flex items-center gap-1 border-b border-line-subtle px-2 py-1.5">
            <div role="tablist" aria-label="Ask AI" className="flex gap-0.5">
              {(
                [
                  ["chat", "Chat", <Sparkles key="c" size={13} aria-hidden />],
                  ["web", "Websites", <Globe key="g" size={13} aria-hidden />],
                ] as const
              ).map(([id, label, icon]) => (
                <button key={id} role="tab" type="button" aria-selected={mode === id} onClick={() => setMode(id)} className={cx("flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-medium outline-none transition-colors focus-visible:shadow-focus", mode === id ? "bg-selected text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}>
                  {icon}
                  {label}
                </button>
              ))}
            </div>
            <span className="flex-1" />
            {mode === "chat" ? (
              <>
                {others.length > 1 ? (
                  <Menu>
                    <MenuTrigger asChild>
                      <IconButton label="Earlier chats about this file" size="sm">
                        <History size={14} aria-hidden />
                      </IconButton>
                    </MenuTrigger>
                    <MenuContent align="end" label="Earlier chats about this file">
                      {others.slice(0, 12).map((c) => (
                        <MenuItem key={c.id} onSelect={() => pick(c.id)}>
                          <span className={cx("block max-w-[260px] truncate", c.id === chat?.id && "font-medium text-accent")}>{c.title}</span>
                        </MenuItem>
                      ))}
                    </MenuContent>
                  </Menu>
                ) : null}
                <IconButton label="New chat" size="sm" disabled={!chat?.turns.length} onClick={fresh}>
                  <SquarePen size={14} aria-hidden />
                </IconButton>
              </>
            ) : null}
            <IconButton label="Close" size="sm" onClick={onClose}>
              <X size={14} aria-hidden />
            </IconButton>
          </div>
          {mode === "web" ? <AssistantBrowser file={file} /> : chat ? <ChatBox key={chat.id} file={file} chat={chat} onWent={went} /> : null}
        </div>
      </aside>
    </>
  );
}
