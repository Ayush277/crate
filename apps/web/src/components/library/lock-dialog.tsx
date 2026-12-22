"use client";

import { formatBytes, validateName, type FileRecord } from "@crate/file-core";
import { Button, Dialog, TextField, useToast } from "@crate/ui";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { describeError } from "@/lib/library/import";
import { takenNames } from "@/lib/library/ops";
import { handOver } from "@/lib/lock/handoff";
import { LOCK_EXT, LockBox } from "@/lib/lock/lock";
import { fileHref } from "@/lib/places";
import { useLibrary } from "./library-context";
import { LocationField } from "./library-ui";

export const MIN_PASSWORD = 8;

/** Two password boxes that have to match. Returns what's wrong, or null. */
export const passwordProblem = (a: string, b: string) => (a.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters. A few unrelated words work well.` : a !== b ? "The two passwords aren't the same." : null);

/** Makes a locked folder, empty or with files put in it. */
export default function LockDialog({ files, folderId, onClose }: { files: FileRecord[]; folderId: string | null; onClose: () => void }) {
  const lib = useLibrary();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("Locked folder");
  const [target, setTarget] = useState(folderId);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState<{ on: "name" | "password" | "form"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const base = name.trim().replace(new RegExp(`\\.${LOCK_EXT}$`, "i"), "");
    const full = `${base}.${LOCK_EXT}`;
    const bad = validateName(base) ?? (takenNames(lib.snapshot, target).some((n) => n.toLowerCase() === full.toLowerCase()) ? `Something named “${full}” is already there.` : null);
    if (bad) return setError({ on: "name", text: bad });
    const weak = passwordProblem(password, again);
    if (weak) return setError({ on: "password", text: weak });
    setBusy(true);
    setError(null);
    try {
      let box = await LockBox.create(password);
      for (const f of files) {
        const data = await lib.getBytes(f);
        if (!data) throw new Error(`The contents of “${f.name}” are missing.`);
        box = await box.add([{ name: f.name, formatId: f.formatId, mime: f.mime, modifiedAt: f.modifiedAt, data }]);
      }
      const packed = await box.save();
      // The new file is opened again and every file in it checked before any original may go.
      if (files.length) {
        const check = await LockBox.open(packed, password);
        for (const [i, entry] of check.entries.entries()) if ((await check.read(entry.id)).size !== files[i]!.size) throw new Error("The locked copy didn't match the original, so nothing was changed.");
      }
      const made = await lib.createFile(full, target, packed);
      if (remove && files.length) await lib.deleteForever(files.map((file) => ({ type: "file", file })));
      else if (files.length) toast.show({ message: `Locked ${files.length === 1 ? "a copy of 1 file" : `copies of ${files.length} files`}. The originals are still in your library, unlocked.`, duration: 8000 });
      handOver(made.id, box);
      onClose();
      router.push(fileHref(made.id));
    } catch (err) {
      setError({ on: "form", text: describeError(err) });
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={files.length ? `Lock ${files.length === 1 ? `“${files[0]!.name}”` : `${files.length} files`} with a password` : "New locked folder"}
      description="Files inside are encrypted on this device. Nobody can see their names or contents without the password."
      tall
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="lock-form" disabled={busy || !understood}>
            {busy ? "Locking…" : files.length ? "Lock" : "Create"}
          </Button>
        </>
      }
    >
      <form id="lock-form" onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <TextField label="Name (anyone can see this)" value={name} error={error?.on === "name" ? error.text : null} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setName(e.target.value)} />
        <TextField label="Password" type="password" autoComplete="new-password" value={password} error={error?.on === "password" ? error.text : null} onChange={(e) => setPassword(e.target.value)} />
        <TextField label="Password again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        <LocationField value={target} onChange={setTarget} />
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          <span>I&apos;ll remember this password. If I forget it, nobody can open these files, not even Crate.</span>
        </label>
        {files.length ? (
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
            <span>
              Delete the unlocked {files.length === 1 ? "original" : "originals"} forever ({formatBytes(files.reduce((n, f) => n + f.size, 0))})
              <span className="block text-xs text-ink-3">Also removes their earlier versions here. Copies in backups, Google Drive, Downloads or on other devices stay as they are.</span>
            </span>
          </label>
        ) : null}
        {error?.on === "form" ? (
          <p role="alert" className="text-xs text-danger">
            {error.text}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
