"use client";

import { guestNow } from "@/lib/account/guest";
import { detectFormat, getFormat, type FileRecord } from "@crate/file-core";
import { Button, EmptyState, FormatGlyph, TextField, useToast } from "@crate/ui";
import { Download, FolderInput, FolderOpen, Link2Off, LockKeyhole } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { LinkNote, viewGuestNote } from "./link-note";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { canView, ReadOnlyViewer } from "@/components/viewers/viewer";
import { formatBytes } from "@/lib/pdf/forms";
import { fileHref } from "@/lib/places";
import { decodeShare, isEditLink, ShareError } from "@/lib/share";
import { isStoredLink, openShortLink } from "@/lib/account/short-links";
import { EMBED_PREFIX, openSealedLink, PasswordNeeded } from "@/lib/share-seal";

type Shared = { edit: string } | { file: FileRecord; blob: Blob; expires: number | null } | { error: string } | { locked: true; wrong: boolean };

/** Brings the shared document's code with it, which someone who only came to read doesn't need. */
const OpenEditLink = lazy(() => import("./open-edit-link").then((m) => ({ default: m.OpenEditLink })));

/** The last link opened, kept in memory so going back to its tab still shows it (the tab drops the #). */
let last: { fragment: string; shared: Shared } | null = null;
/** The # as the page was opened: the app's tab routing drops it from the address soon after. */
const atLoad = typeof window === "undefined" ? "" : window.location.hash.slice(1);

async function open(fragment: string, password?: string): Promise<Shared> {
  if (last?.fragment === fragment && !("locked" in last.shared)) return last.shared;
  if (isEditLink(fragment)) return { edit: fragment };
  let shared: Shared;
  try {
    const got: { name: string; bytes: Uint8Array; expires?: number | null } = isStoredLink(fragment) ? await openShortLink(fragment, password) : fragment.startsWith(EMBED_PREFIX) ? await openSealedLink(fragment, password) : decodeShare(fragment);
    const { name, bytes } = got;
    const detected = detectFormat(name, bytes.subarray(0, 4096));
    const t = Date.now();
    const file: FileRecord = {
      id: `shared:${t}`,
      name,
      formatId: detected.format.id,
      mime: "",
      size: bytes.length,
      sha256: null,
      folderId: null,
      createdAt: t,
      modifiedAt: t,
      originalModifiedAt: null,
      openedAt: null,
      starred: false,
      trashedAt: null,
      storage: "idb",
    };
    shared = { file, blob: new Blob([bytes as BlobPart]), expires: got.expires ?? null };
  } catch (e) {
    if (e instanceof PasswordNeeded) return { locked: true, wrong: e.wrong };
    shared = { error: e instanceof ShareError ? e.message : "This link couldn't be opened." };
  }
  last = { fragment, shared };
  return shared;
}

/** Picks a file from this device and opens it: what someone who came for a shared file would try first. */
function OpenYourOwn({ className }: { className?: string }) {
  const lib = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const done = await lib.importFiles(files, null);
      const added = done.flatMap((r) => (r.status === "added" ? [r.record] : []));
      if (added.length) navigate(files.length === 1 ? fileHref(added[0]!.id) : "/app/library/");
      else toast.show({ message: "That file couldn't be opened. Try another one.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="primary" disabled={busy || lib.status.state !== "ready"} icon={<FolderOpen size={14} aria-hidden />} className={className} onClick={() => input.current?.click()}>
        {busy ? "Opening…" : "Open your own files free in Crate"}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="own-files"
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          void add(files);
        }}
      />
    </>
  );
}

export function SharedView() {
  const { navigate } = useShell();
  const lib = useLibrary();
  const [shared, setShared] = useState<Shared | null>(null);
  const [saved, setSaved] = useState<FileRecord | null>(null);
  const [opening, setOpening] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    let current = 0;
    const read = () => {
      const h = window.location.hash.slice(1) || atLoad;
      const n = ++current;
      if (!h) return setShared(last?.shared ?? null);
      setOpening(true);
      void open(h).then((s) => {
        if (n !== current) return;
        setShared(s);
        setOpening(false);
      });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!shared && opening)
    return (
      <p className="p-6 text-sm text-ink-3" role="status">
        Opening the shared file…
      </p>
    );
  if (!shared)
    return (
      <EmptyState icon={<Link2Off size={18} aria-hidden />} title="No shared file here" actions={<OpenYourOwn />}>
        Open a Crate share link to see the file it carries.
      </EmptyState>
    );
  if ("edit" in shared) 
    return (
      <Suspense fallback={<p className="p-6 text-sm text-ink-3" role="status">Opening…</p>}>
        <OpenEditLink key={shared.edit} fragment={shared.edit} actions={<OpenYourOwn />} />
      </Suspense>
    );
  if ("locked" in shared)
    return (
      <form
        className="mx-auto mt-[12vh] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-4 rounded-lg bg-raised p-6 shadow-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!password || opening) return;
          setOpening(true);
          void open(window.location.hash.slice(1) || atLoad, password).then((s) => {
            setShared(s);
            setOpening(false);
          });
        }}
      >
        <span className="grid size-10 place-items-center rounded-full bg-accent/12 text-accent">
          <LockKeyhole size={18} aria-hidden />
        </span>
        <div>
          <h1 className="text-md font-semibold text-ink">This file needs a password</h1>
          <p className="mt-1 text-sm text-ink-2">Ask the person who sent you the link. The file is unlocked on this device.</p>
        </div>
        <TextField label="Password" type="password" autoFocus autoComplete="off" value={password} error={shared.wrong && !opening ? "That password doesn't open this file." : null} onChange={(e) => setPassword(e.target.value)} />
        <Button variant="primary" type="submit" disabled={!password || opening}>
          {opening ? "Unlocking…" : "Open the file"}
        </Button>
      </form>
    );
  if ("error" in shared)
    return (
      <EmptyState icon={<Link2Off size={18} aria-hidden />} title="This link didn't open" actions={<OpenYourOwn />}>
        {shared.error}
      </EmptyState>
    );

  // Viewers look up drafts and notes in the library, so wait until its storage is open.
  if (lib.status.state === "loading")
    return (
      <p className="p-6 text-sm text-ink-3" role="status">
        Loading…
      </p>
    );

  const { file, blob } = shared;
  // Someone new to Crate: nothing of their own here yet.
  const visitor = !lib.snapshot.files.some((f) => f.id !== saved?.id);
  const short = isStoredLink(window.location.hash.slice(1) || atLoad);
  const save = async () => {
    // For someone without an account it counts as one of the files they may add.
    if (guestNow()) {
      const [r] = await lib.importFiles([new File([blob], file.name, { type: blob.type })], null);
      if (r?.status === "added") setSaved(r.record);
      return;
    }
    const made = await lib.createFile(file.name, null, blob);
    setSaved(made);
  };
  const download = () => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-4 pt-4 md:px-8 md:pt-6">
      <header className="flex flex-wrap items-center gap-3">
        <FormatGlyph family={getFormat(file.formatId).family} ext={getFormat(file.formatId).extensions[0] ?? ""} />
        <div className="min-w-[min(100%,220px)] flex-1">
          <h1 className="truncate text-lg font-semibold text-ink">{file.name}</h1>
          <p className="text-xs text-ink-2">
            Shared with a link · {formatBytes(file.size)} · you can read it and save a copy. {short ? "It was stored encrypted and unlocked here with the key in the link." : <>The file came inside the link; it wasn&apos;t downloaded from a server.</>}
          </p>
          {shared.expires ? <LinkNote className="mt-1">{viewGuestNote(shared.expires)}</LinkNote> : null}
        </div>
        {saved ? (
          <Button variant="primary" onClick={() => navigate(fileHref(saved.id))}>
            Open my copy
          </Button>
        ) : (
          <Button variant={visitor ? "secondary" : "primary"} icon={<FolderInput size={14} aria-hidden />} onClick={() => void save()}>
            Save to my library
          </Button>
        )}
        <Button icon={<Download size={14} aria-hidden />} onClick={download}>
          Download
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-line-subtle bg-surface">
        {canView(file) || file.formatId === "docx" ? (
          <ReadOnlyViewer file={file} blob={blob} />
        ) : (
          <EmptyState title="Crate can't show this kind of file yet">Download it to open it in another app.</EmptyState>
        )}
      </div>
      {visitor ? (
        <aside aria-label="Use Crate for your own files" className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2.5 rounded-lg border border-line-subtle bg-raised px-4 py-3">
          <div className="min-w-[min(100%,240px)] flex-1">
            <p className="text-sm font-semibold text-ink">Crate opens your files too</p>
            <p className="text-xs text-ink-2">Word, Excel, PDF, PowerPoint and more, in this browser. Nothing to install, and your files stay on your device.</p>
          </div>
          <OpenYourOwn className="max-sm:w-full" />
        </aside>
      ) : null}
    </div>
  );
}
