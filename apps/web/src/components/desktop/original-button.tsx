"use client";

import type { FileRecord } from "@crate/file-core";
import { splitName } from "@crate/file-core";
import { Button, Dialog, Tooltip, useToast } from "@crate/ui";
import { FolderOpen, Save } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { listenDesktop, originOf, originVersion, revealOrigin, saveToOrigin, useOnDesktop, type Origin } from "@/lib/desktop/native";

/**
 * For a file opened from Finder in the Mac app: puts the edited copy back where it came from. Nothing
 * on disk changes until this is clicked, and if another app changed the original meanwhile, Crate asks.
 */
export function OriginalButton({ file }: { file: FileRecord }) {
  const desktop = useOnDesktop();
  const toast = useToast();
  const { getBytes, download, drafts } = useLibrary();
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [asking, setAsking] = useState<"changed" | "missing" | null>(null);
  const [busy, setBusy] = useState(false);
  const { id } = file;

  const refresh = useCallback(() => originOf(id).then((o) => (setOrigin(o), o), () => (setOrigin(null), null)), [id]);
  useEffect(() => {
    if (!desktop) return;
    void refresh();
    const again = () => void refresh();
    window.addEventListener("focus", again);
    window.addEventListener("crate:origin", again);
    return () => {
      window.removeEventListener("focus", again);
      window.removeEventListener("crate:origin", again);
    };
  }, [desktop, refresh]);

  // An old .xls is edited as .xlsx; writing that into the .xls would break it, so only a copy is offered.
  const sameKind = !!origin && splitName(origin.name).ext === splitName(file.name).ext;
  const unsaved = !!origin && origin.version !== originVersion(file);

  const write = async (force: boolean) => {
    setBusy(true);
    try {
      if (await drafts.get(id)) {
        toast.show({ message: "Save your changes in Crate first (⌘S), then save to the original." });
        return;
      }
      const blob = await getBytes(file);
      if (!blob) throw new Error(`The contents of “${file.name}” are missing from the library on this Mac.`);
      await saveToOrigin(file, blob, force);
      setAsking(null);
      toast.show({ message: `Saved to ${origin?.shown ?? "the original"}.` });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't save to the original.", tone: "danger", duration: 8000 });
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const save = async () => {
    const now = await refresh();
    if (!now) return;
    if (now.state === "same") await write(false);
    else setAsking(now.state);
  };

  const onMenu = useEffectEvent((menu: string) => {
    if (menu !== "saveOriginal") return;
    if (!origin || !sameKind) toast.show({ message: "This file has no original to save to. Use Download to save a copy." });
    else if (!unsaved && origin.state === "same") toast.show({ message: "The original is already up to date." });
    else void save();
  });
  useEffect(() => listenDesktop({ menu: (menu) => onMenu(menu) }), []);

  if (!desktop || !origin) return null;
  const copy = () => {
    setAsking(null);
    void download(file);
  };
  return (
    <>
      {sameKind && unsaved ? (
        <Tooltip content={`Replace ${origin.shown} with this version (⌥⌘S)`}>
          <Button size="sm" variant="primary" disabled={busy} icon={<Save size={14} aria-hidden />} onClick={() => void save()}>
            {busy ? "Saving…" : "Save to original"}
          </Button>
        </Tooltip>
      ) : origin.state !== "missing" ? (
        <Tooltip content={`Opened from ${origin.shown}`}>
          <Button size="sm" variant="ghost" icon={<FolderOpen size={14} aria-hidden />} onClick={() => void revealOrigin(id).catch(() => undefined)}>
            Original
          </Button>
        </Tooltip>
      ) : null}
      {asking ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setAsking(null)}
          title={asking === "changed" ? "The original has changed" : "The original isn't there"}
          description={
            asking === "changed"
              ? `Another app changed ${origin.shown} after Crate opened it. Replacing it loses those changes.`
              : `${origin.shown} was moved, renamed or deleted. You can save a copy somewhere else.`
          }
          footer={
            <>
              {asking === "changed" ? (
                <Button variant="ghost" disabled={busy} onClick={() => void write(true)}>
                  Replace it
                </Button>
              ) : null}
              <Button variant="primary" disabled={busy} onClick={copy}>
                Save a copy
              </Button>
            </>
          }
        />
      ) : null}
    </>
  );
}
