"use client";

import { detectFormat, formatBytes, getFormat, SNIFF_BYTES, type FileRecord } from "@crate/file-core";
import { Button, Dialog, FormatGlyph, IconButton, TextField, useToast } from "@crate/ui";
import { ArrowLeft, Download, FileOutput, KeyRound, Lock, LockOpen, Plus, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { glyphExt } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { passwordProblem } from "@/components/library/lock-dialog";
import { PickFiles } from "@/components/library/pick-files";
import { downloadBlob } from "@/lib/download";
import { describeError } from "@/lib/library/import";
import { takeOver } from "@/lib/lock/handoff";
import { LockBox, type LockEntry, type NewFile } from "@/lib/lock/lock";
import { Meta, Sep, ViewerFrame, type ViewerProps } from "./frame";
import { canView, ReadOnlyViewer } from "./viewer";

/** An open folder locks itself after this long without a key press, click or scroll. */
const IDLE_MS = 10 * 60 * 1000;

const recordOf = (e: LockEntry): FileRecord => ({ id: `lock-${e.id}`, name: e.name, formatId: e.formatId, mime: e.mime, size: e.size, sha256: null, folderId: null, createdAt: e.addedAt, modifiedAt: e.modifiedAt, originalModifiedAt: null, openedAt: null, starred: false, trashedAt: null, storage: "idb" });
const lockable = (f: FileRecord) => f.formatId !== "cratelock";

/** A locked folder: asks for its password, then lists and opens the files inside. They're only ever decrypted in memory. */
export default function LockedViewer({ file, blob }: ViewerProps) {
  const lib = useLibrary();
  const toast = useToast();
  const [box, setBox] = useState<LockBox | null>(null);
  const [open, setOpen] = useState<{ entry: LockEntry; data: Blob } | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"pick" | "password" | { remove: LockEntry } | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  const saved = useRef(blob);
  const base = useRef(file.modifiedAt);
  /** Opened from a share link: it can be read but there's nowhere to save changes. */
  const mine = lib.snapshot.files.some((f) => f.id === file.id);

  useEffect(() => {
    const made = takeOver(file.id);
    if (made) setBox(made); // eslint-disable-line react-hooks/set-state-in-effect
  }, [file.id]);

  const lock = useCallback(() => {
    setBox(null);
    setOpen(null);
    setDialog(null);
    setPassword("");
  }, []);
  useEffect(() => {
    if (!box) return;
    let timer = setTimeout(lock, IDLE_MS);
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(lock, IDLE_MS);
    };
    const events = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const e of events) window.addEventListener(e, again, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, again);
    };
  }, [box, lock]);

  const unlock = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("Unlocking…");
    setError(null);
    try {
      setBox(await LockBox.open(saved.current, password));
      setPassword("");
    } catch (err) {
      setError(describeError(err));
    }
    setBusy(null);
  };

  /** Saves the changed folder, and only then shows it. */
  const change = async (label: string, make: (b: LockBox) => Promise<LockBox> | LockBox): Promise<boolean> => {
    if (!box) return false;
    setBusy(label);
    try {
      const next = await make(box);
      const data = await next.save();
      base.current = (await lib.saveContent(file, data, base.current)).modifiedAt;
      saved.current = data;
      setBox(next);
      return true;
    } catch (e) {
      toast.show({ message: `Nothing was changed. ${describeError(e)}`, tone: "danger", duration: 8000 });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const addFiles = async (list: NewFile[]) => {
    if (list.length && (await change("Locking…", (b) => b.add(list)))) toast.show({ message: `Locked ${list.length === 1 ? "a copy of 1 file" : `copies of ${list.length} files`}. The originals are unchanged.` });
  };
  const fromDevice = async (files: File[]) =>
    addFiles(
      await Promise.all(files.map(async (f) => ({ name: f.name, formatId: detectFormat(f.name, new Uint8Array(await f.slice(0, SNIFF_BYTES).arrayBuffer())).format.id, mime: f.type, modifiedAt: f.lastModified, data: f as Blob }))),
    );
  const fromLibrary = async (files: FileRecord[]) => {
    const list: NewFile[] = [];
    for (const f of files) {
      const data = await lib.getBytes(f);
      if (data) list.push({ name: f.name, formatId: f.formatId, mime: f.mime, modifiedAt: f.modifiedAt, data });
      else toast.show({ message: `The contents of “${f.name}” are missing, so it wasn't added.`, tone: "danger" });
    }
    await addFiles(list);
  };
  const read = async (entry: LockEntry, then: (data: Blob) => unknown) => {
    try {
      await then(await box!.read(entry.id));
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };

  if (!box) {
    return (
      <div className="grid h-full min-h-[320px] place-items-center overflow-auto p-6">
        <form onSubmit={(e) => void unlock(e)} className="flex w-full max-w-[320px] flex-col gap-3 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-sunken text-ink-2">
            <Lock size={20} aria-hidden />
          </span>
          <h3 className="text-md font-semibold">This folder is locked</h3>
          <TextField label="Password" hideLabel type="password" autoFocus autoComplete="current-password" placeholder="Password" value={password} error={error} onChange={(e) => setPassword(e.target.value)} />
          <Button variant="primary" type="submit" disabled={!password || !!busy}>
            {busy ?? "Unlock"}
          </Button>
          <p className="text-xs text-ink-3">The password never leaves this device, and it can&apos;t be reset.</p>
        </form>
      </div>
    );
  }

  if (open) {
    const record = recordOf(open.entry);
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-line-subtle bg-raised px-2.5 py-1.5 text-sm">
          <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => setOpen(null)}>
            Back
          </Button>
          <span className="min-w-0 truncate font-medium">{open.entry.name}</span>
          {mine ? <span className="ml-auto shrink-0 text-xs text-ink-3 max-sm:hidden">Copies made from here are saved unlocked in your library.</span> : null}
        </div>
        <div className="min-h-0 flex-1">
          <ReadOnlyViewer file={record} blob={open.data} />
        </div>
      </div>
    );
  }

  const total = box.entries.reduce((n, e) => n + e.size, 0);
  return (
    <ViewerFrame
      toolbar={
        <>
          <LockOpen size={14} aria-hidden className="text-ink-3" />
          <Meta>{busy ?? `${box.entries.length} ${box.entries.length === 1 ? "file" : "files"}, ${formatBytes(total)}`}</Meta>
          <Sep />
          {mine ? (
            <>
              <Button size="sm" variant="ghost" disabled={!!busy} icon={<Plus size={14} aria-hidden />} onClick={() => setDialog("pick")}>
                From library
              </Button>
              <Button size="sm" variant="ghost" disabled={!!busy} icon={<Upload size={14} aria-hidden />} onClick={() => upload.current?.click()}>
                From device
              </Button>
              <Button size="sm" variant="ghost" disabled={!!busy} icon={<KeyRound size={14} aria-hidden />} onClick={() => setDialog("password")}>
                Change password
              </Button>
            </>
          ) : null}
          <Button size="sm" className="ml-auto" disabled={!!busy} icon={<Lock size={14} aria-hidden />} onClick={lock}>
            Lock now
          </Button>
        </>
      }
    >
      <div className="h-full overflow-auto p-3">
        {box.entries.length ? (
          <ul aria-label="Files in this locked folder" className="divide-y divide-line-subtle rounded-md border border-line-subtle">
            {box.entries.map((e) => {
              const record = recordOf(e);
              const f = getFormat(e.formatId);
              return (
                <li key={e.id} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-hover">
                  <FormatGlyph family={f.family} ext={glyphExt(e.name, e.formatId)} size="sm" className="w-[64px] shrink-0 max-sm:hidden" />
                  {canView(record) ? (
                    <button type="button" className="min-w-0 flex-1 truncate rounded-xs py-1 text-left font-medium outline-none hover:underline focus-visible:shadow-focus" onClick={() => void read(e, (data) => setOpen({ entry: e, data }))}>
                      {e.name}
                    </button>
                  ) : (
                    <span className="min-w-0 flex-1 truncate py-1">{e.name}</span>
                  )}
                  <span className="shrink-0 text-xs text-ink-3">{formatBytes(e.size)}</span>
                  {mine ? (
                    <IconButton
                      label={`Put an unlocked copy of ${e.name} in the library`}
                      size="sm"
                      onClick={() =>
                        void read(e, async (data) => {
                          const made = await lib.createFile(e.name, file.folderId, data);
                          toast.show({ message: `An unlocked copy, “${made.name}”, is in your library.` });
                        })
                      }
                    >
                      <FileOutput size={14} aria-hidden />
                    </IconButton>
                  ) : null}
                  <IconButton label={`Download ${e.name}`} size="sm" onClick={() => void read(e, (data) => downloadBlob(e.name, new Blob([data], { type: "application/octet-stream" })))}>
                    <Download size={14} aria-hidden />
                  </IconButton>
                  {mine ? (
                    <IconButton label={`Remove ${e.name}`} size="sm" disabled={!!busy} onClick={() => setDialog({ remove: e })}>
                      <Trash2 size={14} aria-hidden />
                    </IconButton>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="p-8 text-center text-sm text-ink-2">Nothing here yet. Add files from your library or this device.</p>
        )}
        <p className="mt-3 max-w-[68ch] text-xs text-ink-3">Locks itself after 10 minutes without use and when you leave this page. What&apos;s inside isn&apos;t in search. Earlier versions of this file, in its details, stay encrypted with the password they had then.</p>
      </div>
      <input
        ref={upload}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          void fromDevice(files).catch((err: unknown) => toast.show({ message: describeError(err), tone: "danger" }));
        }}
      />
      {dialog === "pick" ? <PickFiles title="Put copies in this locked folder" accept={lockable} many action="Add" onPick={(f) => void fromLibrary(f)} onClose={() => setDialog(null)} /> : null}
      {dialog === "password" ? <PasswordDialog onClose={() => setDialog(null)} onChange={(p) => change("Changing the password…", (b) => b.withPassword(p))} /> : null}
      {dialog && typeof dialog === "object" ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={`Remove “${dialog.remove.name}”?`}
          description="It's taken out of this locked folder. If you don't have another copy, save one first."
          footer={
            <>
              <Button variant="ghost" autoFocus onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const { id } = dialog.remove;
                  setDialog(null);
                  void change("Removing…", (b) => b.remove([id]));
                }}
              >
                Remove
              </Button>
            </>
          }
        />
      ) : null}
    </ViewerFrame>
  );
}

function PasswordDialog({ onChange, onClose }: { onChange: (password: string) => Promise<boolean>; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const weak = passwordProblem(password, again);
    if (weak) return setError(weak);
    setBusy(true);
    if (await onChange(password)) onClose();
    else setBusy(false);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Change the password"
      description="From now on only the new password opens this folder. Copies you made earlier keep the old one."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="lock-password" disabled={busy}>
            {busy ? "Changing…" : "Change"}
          </Button>
        </>
      }
    >
      <form id="lock-password" onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <TextField label="New password" type="password" autoFocus autoComplete="new-password" value={password} error={error} onChange={(e) => setPassword(e.target.value)} />
        <TextField label="New password again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </form>
    </Dialog>
  );
}
