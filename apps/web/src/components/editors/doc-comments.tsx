"use client";

import { Button, cx, IconButton } from "@crate/ui";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { AtSign, Check, MessageSquarePlus, RotateCcw, Trash2, X } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import { collectThreads, mentionedIn, splitMentions, type Reply, type Thread } from "@/lib/docs/comments";
import type { LiveProvider } from "@/lib/live/provider";

const MAX = 2000;
const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The comment as it is in the document now (the panel's copy may be a few keystrokes old). */
const fresh = (editor: Editor, t: Thread) => collectThreads(editor.state.doc).find((x) => x.id === t.id) ?? t;

/** Replaces one comment's attributes everywhere it's marked, as one undoable step. */
export function updateThread(editor: Editor, old: Thread, patch: Record<string, unknown>) {
  const t = fresh(editor, old);
  editor
    .chain()
    .command(({ tr, state }) => {
      for (const r of t.ranges) {
        tr.removeMark(r.from, r.to, r.mark);
        tr.addMark(r.from, r.to, state.schema.marks.note!.create({ ...r.mark.attrs, id: r.mark.attrs.id || t.id, ...patch }));
      }
      return true;
    })
    .run();
}

function removeThread(editor: Editor, old: Thread) {
  const t = fresh(editor, old);
  editor
    .chain()
    .command(({ tr }) => {
      for (const r of t.ranges) tr.removeMark(r.from, r.to, r.mark);
      return true;
    })
    .run();
}

/** A new comment on a range, signed with your name. */
export function commentAttrs(text: string, me: string) {
  return { id: crypto.randomUUID(), text: text.slice(0, MAX), by: me, at: Date.now(), resolved: false, replies: [] };
}

/**
 * The comments side panel: every comment thread in the document, with replies, @mentions and
 * resolve/reopen. Mentions are highlighted; there's no server, so nobody is notified.
 */
export function CommentsPanel({ editor, me, room, readOnly, onNew, onClose }: { editor: Editor; me: string; room: LiveProvider | null; readOnly: boolean; onNew: () => void; onClose: () => void }) {
  useSyncExternalStore(room ? room.subscribe : () => () => {}, room ? room.snapshot : () => 0, () => 0);
  const found = useEditorState({
    editor,
    selector: ({ editor: e }) => collectThreads(e.state.doc),
    equalityFn: (a, b) => !!a && !!b && a.length === b.length && a.every((t, i) => t.id === b[i]!.id && t.from === b[i]!.from && t.text === b[i]!.text && t.resolved === b[i]!.resolved && t.replies.length === b[i]!.replies.length && t.quote === b[i]!.quote),
  });
  const threads = found ?? [];
  const [show, setShow] = useState<"open" | "resolved">("open");
  const people = [...new Set([me, ...(room?.people().map((p) => p.name) ?? []), ...threads.flatMap((t) => [t.by, ...t.replies.map((r) => r.by)])].filter(Boolean))];
  const open = threads.filter((t) => !t.resolved);
  const list = show === "open" ? open : threads.filter((t) => t.resolved);
  const forMe = open.filter((t) => mentionedIn(t, people).includes(me)).length;

  return (
    <aside aria-label="Comments" className="crate-slide-in flex w-80 shrink-0 flex-col border-l border-line-subtle bg-app text-sm max-md:hidden">
      <div className="flex items-center gap-1 border-b border-line-subtle px-3 py-2">
        <span className="text-2xs font-medium uppercase tracking-wider text-ink-3">Comments</span>
        {forMe ? <span className="rounded-full bg-accent/15 px-1.5 text-2xs font-medium text-accent">{forMe} mention{forMe === 1 ? "s" : ""} you</span> : null}
        <span className="ml-auto" />
        {!readOnly ? (
          <IconButton label="Comment on the selected text" size="xs" onClick={onNew}>
            <MessageSquarePlus size={14} aria-hidden />
          </IconButton>
        ) : null}
        <IconButton label="Hide comments" size="xs" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      <div role="tablist" aria-label="Which comments" className="flex gap-1 px-3 pt-2">
        {(["open", "resolved"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={show === k} type="button" onClick={() => setShow(k)} className={cx("rounded-sm px-2 py-0.5 text-xs outline-none focus-visible:shadow-focus", show === k ? "bg-selected text-ink" : "text-ink-3 hover:text-ink-2")}>
            {k === "open" ? `Open (${open.length})` : `Resolved (${threads.length - open.length})`}
          </button>
        ))}
      </div>
      <ol className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
        {list.length === 0 ? (
          <li className="text-xs text-ink-3">{show === "open" ? "No open comments. Select text and press the comment button to start one." : "No resolved comments."}</li>
        ) : (
          list.map((t) => <ThreadCard key={t.id} editor={editor} t={t} me={me} people={people} readOnly={readOnly} />)
        )}
      </ol>
      <p className="border-t border-line-subtle px-3 py-2 text-2xs text-ink-3">Comments are saved in the document and shared with everyone in a live session. Mentions are highlighted for that person; Crate has no server, so no one is notified.</p>
    </aside>
  );
}

function Text({ text, people, me }: { text: string; people: string[]; me: string }) {
  return (
    <span className="whitespace-pre-wrap break-words">
      {splitMentions(text, people).map((s, i) =>
        s.mention ? (
          <span key={i} className={cx("rounded-xs px-0.5 font-medium", s.mention === me ? "bg-accent/20 text-accent" : "text-accent")}>
            {s.text}
          </span>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </span>
  );
}

function ThreadCard({ editor, t, me, people, readOnly }: { editor: Editor; t: Thread; me: string; people: string[]; readOnly: boolean }) {
  const [reply, setReply] = useState("");
  const jump = () => {
    editor.chain().focus().setTextSelection({ from: t.from, to: t.to }).scrollIntoView().run();
  };
  const send = () => {
    const text = reply.trim().slice(0, MAX);
    if (!text) return;
    const next: Reply[] = [...t.replies, { by: me, at: Date.now(), text }];
    updateThread(editor, t, { replies: next });
    setReply("");
  };
  return (
    <li className={cx("rounded-md border bg-surface p-2.5 shadow-1", mentionedIn(t, people).includes(me) && !t.resolved ? "border-accent/50" : "border-line-subtle")}>
      <button type="button" onClick={jump} className="mb-1.5 block w-full truncate border-l-2 border-[rgb(245_165_36)] pl-2 text-left text-xs italic text-ink-2 outline-none hover:text-ink focus-visible:shadow-focus" title="Go to this text">
        {t.quote || "(text removed)"}
      </button>
      <Entry by={t.by} at={t.at}>
        <Text text={t.text} people={people} me={me} />
      </Entry>
      {t.replies.map((r, i) => (
        <Entry key={i} by={r.by} at={r.at} reply>
          <Text text={r.text} people={people} me={me} />
        </Entry>
      ))}
      {!readOnly ? (
        <>
          {!t.resolved ? (
            <MentionInput value={reply} onChange={setReply} onSubmit={send} people={people.filter((p) => p !== me)} />
          ) : null}
          <div className="mt-1.5 flex items-center gap-1">
            {!t.resolved && reply.trim() ? (
              <Button size="xs" variant="primary" onClick={send}>
                Reply
              </Button>
            ) : null}
            <Button size="xs" variant="ghost" icon={t.resolved ? <RotateCcw size={12} aria-hidden /> : <Check size={12} aria-hidden />} onClick={() => updateThread(editor, t, { resolved: !t.resolved })}>
              {t.resolved ? "Reopen" : "Resolve"}
            </Button>
            <IconButton label="Delete this comment and its replies" size="xs" className="ml-auto" onClick={() => removeThread(editor, t)}>
              <Trash2 size={12} aria-hidden />
            </IconButton>
          </div>
        </>
      ) : null}
    </li>
  );
}

function Entry({ by, at, reply, children }: { by: string; at: number; reply?: boolean; children: React.ReactNode }) {
  return (
    <div className={cx("text-xs text-ink", reply && "mt-1.5 border-t border-line-subtle pt-1.5")}>
      <p className="mb-0.5 text-2xs text-ink-3">
        <span className="font-medium text-ink-2">{by || "Someone"}</span>
        {at ? ` · ${when.format(at)}` : ""}
      </p>
      {children}
    </div>
  );
}

/** A reply box where typing @ suggests people in this document or live session. */
export function MentionInput({ value, onChange, onSubmit, people, placeholder = "Reply… type @ to mention" }: { value: string; onChange: (v: string) => void; onSubmit: () => void; people: string[]; placeholder?: string }) {
  const m = value.match(/(?:^|\s)@([^\s@]{0,30})$/);
  const q = m?.[1]?.toLowerCase() ?? null;
  const matches = q === null ? [] : people.filter((p) => p.toLowerCase().startsWith(q) || p.toLowerCase().includes(` ${q}`)).slice(0, 5);
  const pick = (name: string) => onChange(value.replace(/@([^\s@]{0,30})$/, `@${name} `));
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="relative mt-2 flex items-start gap-1">
      <textarea
        ref={ref}
        aria-label="Reply"
        value={value}
        maxLength={MAX}
        rows={1}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab" && matches.length) {
            e.preventDefault();
            pick(matches[0]!);
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey || (!e.shiftKey && !matches.length))) {
            e.preventDefault();
            onSubmit();
          }
        }}
        className="max-h-32 w-full resize-none rounded-sm border border-line bg-surface px-2 py-1 text-xs text-ink outline-none placeholder:text-ink-3 focus-visible:shadow-focus [field-sizing:content]"
      />
      <MicButton size="xs" onText={(t) => dictateInto(ref, value, onChange, t)} label="Reply by voice" />
      {matches.length ? (
        <ul role="listbox" aria-label="People" className="absolute left-0 top-full z-[var(--z-dropdown)] mt-1 w-full overflow-hidden rounded-md border border-line bg-surface py-1 shadow-3">
          {matches.map((p) => (
            <li key={p} role="option" aria-selected={false} onMouseDown={(e) => (e.preventDefault(), pick(p))} className="flex cursor-pointer items-center gap-1.5 px-2 py-1 text-xs hover:bg-sunken">
              <AtSign size={11} aria-hidden className="text-ink-3" />
              {p}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
