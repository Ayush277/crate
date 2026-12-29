"use client";

import { Button } from "@crate/ui";
import { Copy, MessageCircle } from "lucide-react";
import { useState } from "react";

/** A message Crate has written, to change and send yourself. */
export function Message({ text, onCopy, onSend }: { text: string; onCopy: (t: string) => void; onSend: (t: string) => void }) {
  const [t, setT] = useState(text);
  return (
    <>
      <textarea rows={11} aria-label="Message" value={t} onChange={(e) => setT(e.target.value)} className="block w-full resize-y rounded-md border border-line bg-surface p-3 text-sm text-ink outline-none focus-visible:border-accent focus-visible:shadow-focus" />
      <div className="mt-3 flex justify-end gap-2">
        <Button icon={<Copy size={13} aria-hidden />} onClick={() => onCopy(t)}>
          Copy
        </Button>
        <Button variant="primary" icon={<MessageCircle size={14} aria-hidden />} onClick={() => onSend(t)}>
          Open WhatsApp
        </Button>
      </div>
    </>
  );
}
