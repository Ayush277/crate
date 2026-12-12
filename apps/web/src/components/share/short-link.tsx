"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, useToast } from "@crate/ui";
import { Copy, Link2, Trash2 } from "lucide-react";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { supabase } from "@/lib/account/client";
import { createShortLink, deleteShortLink, forgetShortLink, myShortLinks, rememberShortLink, type MyShortLink } from "@/lib/account/short-links";
import { shareLink } from "@/lib/share";

const record = (id: string, fileId: string, link: string): MyShortLink => ({ id, fileId, link, at: Date.now() });

/** A short link for signed-in people: the file stored encrypted, the key only in the link. */
export function ShortLink({ file, onCopied }: { file: FileRecord; onCopied: () => void }) {
  const { getBytes } = useLibrary();
  const toast = useToast();
  const [mine, setMine] = useState<MyShortLink[]>(() => myShortLinks().filter((l) => l.fileId === file.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const make = async () => {
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await getBytes(file);
      if (!blob) throw new Error("This file's contents are missing from the library.");
      const { id, fragment } = await createShortLink(sb, file.name, new Uint8Array(await blob.arrayBuffer()));
      const l = record(id, file.id, shareLink(fragment, window.location.origin));
      rememberShortLink(l);
      setMine((m) => [l, ...m]);
      await copy(l.link);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The short link couldn't be made.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.show({ message: "Short link copied. Anyone you send it to can open the file." });
      onCopied();
    } catch {
      toast.show({ message: "Select the link and copy it yourself." });
    }
  };
  const remove = async (id: string) => {
    const sb = supabase();
    if (!sb) return;
    try {
      await deleteShortLink(sb, id);
      forgetShortLink(id);
      setMine((m) => m.filter((l) => l.id !== id));
      toast.show({ message: "Short link deleted. It no longer opens." });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't delete it.", tone: "danger" });
    }
  };

  return (
    <div className="mb-4 rounded-md border border-line-subtle bg-sunken p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-ink">Short link</p>
          <p className="text-xs text-ink-2">About 60 characters, for chat and email. The file is encrypted on this device before it&apos;s stored; the key is only in the link. You can delete it any time.</p>
        </div>
        <Button variant="primary" icon={<Link2 size={14} aria-hidden />} disabled={busy} onClick={() => void make()}>
          {busy ? "Making…" : "Copy short link"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      {mine.length ? (
        <ul className="mt-3 grid gap-1.5">
          {mine.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-sm bg-surface px-2 py-1 font-mono text-xs text-ink-2">{l.link}</code>
              <Button size="sm" variant="ghost" aria-label="Copy this short link" icon={<Copy size={13} aria-hidden />} onClick={() => void copy(l.link)} />
              <Button size="sm" variant="ghost" aria-label="Delete this short link" icon={<Trash2 size={13} aria-hidden />} onClick={() => void remove(l.id)} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
