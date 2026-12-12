"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, Dialog, useToast } from "@crate/ui";
import { Copy, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useAccount } from "@/components/account/account-context";
import { ShortLink } from "./short-link";
import { formatBytes } from "@/lib/pdf/forms";
import { encodeShare, LONG_LINK_CHARS, MAX_LINK_CHARS, shareLink } from "@/lib/share";

/** Files above this aren't compressed into a link at all (it would be far over the limit). */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

type State = { state: "making" } | { state: "ready"; link: string } | { state: "error"; message: string };

export default function ShareDialog({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { getBytes } = useLibrary();
  const { status } = useAccount();
  const toast = useToast();
  const [st, setSt] = useState<State>({ state: "making" });

  useEffect(() => {
    let cancelled = false;
    const done = (s: State) => !cancelled && setSt(s);
    (async () => {
      if (file.size > MAX_FILE_BYTES) return done({ state: "error", message: `This file is ${formatBytes(file.size)}. Links can carry files up to a few megabytes; send the file itself instead.` });
      const blob = await getBytes(file);
      if (!blob) return done({ state: "error", message: "This file's contents are missing from the library." });
      // Let the dialog paint before compressing, which can take a moment for bigger files.
      await new Promise((r) => setTimeout(r, 30));
      const fragment = encodeShare(file.name, new Uint8Array(await blob.arrayBuffer()));
      const link = shareLink(fragment, window.location.origin);
      if (link.length > MAX_LINK_CHARS) return done({ state: "error", message: `Even compressed, this file makes a link of ${formatBytes(link.length)}, more than browsers accept (about 2 MB). Send the file itself instead.` });
      done({ state: "ready", link });
    })().catch((e: unknown) => done({ state: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
  }, [file, getBytes]);

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.show({ message: "Link copied. Anyone you send it to can open the file." });
      onClose();
    } catch {
      toast.show({ message: "Couldn't copy. Select the link and copy it yourself." });
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Share “${file.name}” by link`}
      description="The file is packed inside the link itself, read-only. It isn't uploaded: Crate has no server that stores files."
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {st.state === "ready" ? "Close" : "Cancel"}
          </Button>
          {st.state === "ready" ? (
            <Button variant={status === "signed-in" ? "secondary" : "primary"} icon={<Copy size={14} aria-hidden />} onClick={() => void copy(st.link)}>
              Copy long link
            </Button>
          ) : null}
        </>
      }
    >
      {status === "signed-in" ? <ShortLink file={file} onCopied={onClose} /> : null}
      {st.state === "making" ? (
        <p className="flex items-center gap-2 text-sm text-ink-2" role="status">
          <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Packing the file into a link…
        </p>
      ) : st.state === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {st.message}
        </p>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <textarea readOnly value={st.link} rows={3} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className="w-full resize-none rounded-md border border-line bg-sunken px-2.5 py-2 font-mono text-xs text-ink-2" />
          <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-ink-2">
            <li>Anyone with the link can open the file, and save or download it. There is no way to take a link back, so share it only with people who should have the file.</li>
            <li>The link holds this version. Later changes to the file aren&apos;t included; share again to send them.</li>
            {st.link.length > LONG_LINK_CHARS ? <li className="text-warn">This link is long ({formatBytes(st.link.length)}). It opens fine when pasted into a browser, but some chat apps and email cut long links. Sending it as a text file or in a note keeps it whole.</li> : null}
            {file.formatId === "pdf" ? <li>Notes and highlights made in Crate aren&apos;t included; export an annotated copy and share that to include them.</li> : null}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
