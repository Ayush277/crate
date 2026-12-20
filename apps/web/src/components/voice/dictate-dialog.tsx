"use client";

import { Button, Dialog, Segmented } from "@crate/ui";
import type { Editor } from "@tiptap/react";
import { AlignLeft, List, ListChecks, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { shapeSpeech, type SpokenShape } from "@/lib/voice-format";
import { dictateInto, MicButton } from "./mic-button";

/**
 * Speak to write: talk, and Crate writes it into the document as a to-do checklist, bullet points
 * or paragraphs, guessed from what you said (or picked by you). The words can be fixed before they
 * go in.
 */
export function DictateDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [shape, setShape] = useState<SpokenShape>("auto");
  const box = useRef<HTMLTextAreaElement>(null);
  const result = useMemo(() => shapeSpeech(text, shape), [text, shape]);
  const guessed = { todo: "a to-do checklist", points: "bullet points", text: "paragraphs" }[result.shape];

  const insert = () => {
    if (!result.content.length) return;
    // Inside a list, new writing goes after the list instead of into its last item.
    const { $from } = editor.state.selection;
    let listDepth = 0;
    for (let d = $from.depth; d > 0; d--) if (/^(bulletList|orderedList|taskList)$/.test($from.node(d).type.name)) listDepth = d;
    if (listDepth) editor.chain().focus().insertContentAt($from.after(listDepth), result.content).run();
    else editor.chain().focus().insertContent(result.content).run();
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Speak to write"
      description="Press the microphone and talk. Say “my to-do list is…” for a checklist, or “the main points are… next… finally…” for bullet points. Anything else becomes paragraphs."
      width={620}
      footer={
        <>
          <span className="mr-auto text-xs text-ink-3">Your browser&apos;s speech service does the listening. Crate keeps no audio.</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!result.content.length} onClick={insert}>
            Insert
          </Button>
        </>
      }
    >
      <div className="flex items-center gap-3">
        <MicButton label="Speak to write" onText={(t) => dictateInto(box, text, setText, t)} onInterim={setInterim} />
        <span className="text-sm text-ink-2" aria-live="polite">
          {interim ? <em className="text-ink-3">{interim}…</em> : text ? "Keep talking, or fix the words below." : "Press the microphone to start."}
        </span>
      </div>
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        aria-label="What you said"
        placeholder="What you say appears here. You can type or fix it too."
        className="mt-3 w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus-visible:shadow-focus focus-visible:outline-none"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Segmented
          label="Write it as"
          value={shape}
          onValueChange={(v) => setShape(v as SpokenShape)}
          options={[
            { value: "auto", label: "Automatic", icon: <Sparkles size={14} aria-hidden /> },
            { value: "todo", label: "To-dos", icon: <ListChecks size={14} aria-hidden /> },
            { value: "points", label: "Points", icon: <List size={14} aria-hidden /> },
            { value: "text", label: "Paragraphs", icon: <AlignLeft size={14} aria-hidden /> },
          ]}
        />
        {text.trim() && shape === "auto" ? <span className="text-xs text-ink-3">Writing it as {guessed}.</span> : null}
      </div>
      {result.content.length ? (
        <div className="mt-3 rounded-md border border-line-subtle bg-sunken px-4 py-3 text-sm text-ink" aria-label="Preview">
          {result.shape === "text" ? (
            result.content.map((p, i) => (
              <p key={i} className="mb-1 last:mb-0">
                {p.content?.[0]?.text}
              </p>
            ))
          ) : (
            <ul className={result.shape === "todo" ? "grid gap-1" : "list-disc pl-5"}>
              {(result.content[0]?.content ?? []).map((li, i) => (
                <li key={i} className="flex items-start gap-2 [ul.list-disc_&]:list-item">
                  {result.shape === "todo" ? <span aria-hidden className="mt-0.5 inline-block size-3.5 shrink-0 rounded-[3px] border border-line-strong" /> : null}
                  <span>{li.content?.[0]?.content?.[0]?.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
