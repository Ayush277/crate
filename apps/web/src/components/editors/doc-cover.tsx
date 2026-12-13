"use client";

import { getFormat } from "@crate/file-core";
import { Button, cx, Dialog, FileTypeIcon, IconButton, useToast } from "@crate/ui";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { ChevronDown, ChevronUp, ImagePlus, Paperclip, Smile, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { GRADIENTS, MAX_COVER_BYTES, MAX_PINNED, readCover, readPageIcon, readPinned, type Cover } from "@/lib/docs/cover";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";

const ICONS = ["📄", "📝", "📒", "📚", "🗓️", "✅", "🎯", "💡", "🚀", "🧠", "📊", "💼", "🎨", "🌱", "⭐", "🔥", "☕", "🏠", "✈️", "🎓"];

const setAttr = (editor: Editor, key: string, value: unknown) => editor.chain().command(({ tr }) => (tr.setDocAttribute(key, value), true)).run();

/** The document's banner, page icon and pinned files, above the first line. */
export function DocCover({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const { navigate } = useShell();
  const { snapshot } = useLibrary();
  const toast = useToast();
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ cover: e.state.doc.attrs.cover as unknown, icon: e.state.doc.attrs.pageIcon as unknown, pinned: e.state.doc.attrs.pinnedFiles as unknown }),
    equalityFn: (a, b) => !!a && !!b && a.cover === b.cover && a.icon === b.icon && a.pinned === b.pinned,
  });
  const cover = readCover(state?.cover);
  const icon = readPageIcon(state?.icon);
  const pinned = readPinned(state?.pinned);
  const [choosing, setChoosing] = useState<"cover" | "icon" | "pin" | null>(null);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const pinnedFiles = pinned.map((id) => snapshot.files.find((f) => f.id === id)).filter((f): f is NonNullable<typeof f> => !!f && fileActive(fm, f));
  const upload = useRef<HTMLInputElement>(null);

  const setCover = (c: Cover | null) => setAttr(editor, "cover", c);
  const onUpload = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|gif|jpeg|webp)$/.test(f.type)) return toast.show({ message: "Use a PNG, GIF, JPEG or WebP picture.", tone: "danger" });
    if (f.size > MAX_COVER_BYTES) return toast.show({ message: "Pick a picture under 1.5 MB: it's saved inside the document.", tone: "danger" });
    const r = new FileReader();
    r.onload = () => typeof r.result === "string" && (setCover({ kind: "image", src: r.result, y: 50 }), setChoosing(null));
    r.readAsDataURL(f);
  };

  if (!cover && !icon && !pinnedFiles.length && readOnly) return null;
  const bg = cover ? (cover.kind === "gradient" ? GRADIENTS.find((g) => g.id === cover.id)!.css : `url("${cover.src}") center ${cover.y ?? 50}% / cover no-repeat`) : undefined;

  return (
    <div className="group/cover mx-auto mb-3 max-w-[860px]">
      {cover ? (
        <div className="crate-enter relative h-44 overflow-hidden rounded-t-md shadow-1" style={{ background: bg }} role="img" aria-label="Document banner">
          {!readOnly ? (
            <div className="absolute bottom-2 right-2 flex gap-1 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100">
              {cover.kind === "image" ? (
                <>
                  <IconButton label="Move the picture up" size="xs" className="bg-surface/90" onClick={() => setCover({ ...cover, y: Math.max(0, (cover.y ?? 50) - 10) })}>
                    <ChevronUp size={13} aria-hidden />
                  </IconButton>
                  <IconButton label="Move the picture down" size="xs" className="bg-surface/90" onClick={() => setCover({ ...cover, y: Math.min(100, (cover.y ?? 50) + 10) })}>
                    <ChevronDown size={13} aria-hidden />
                  </IconButton>
                </>
              ) : null}
              <Button size="xs" className="bg-surface/90" onClick={() => setChoosing("cover")}>
                Change banner
              </Button>
              <Button size="xs" className="bg-surface/90" onClick={() => setCover(null)}>
                Remove
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className={cx("flex flex-wrap items-end gap-2 px-6", cover && icon ? "-mt-9" : "pt-1")}>
        {icon ? (
          <button type="button" disabled={readOnly} onClick={() => setChoosing("icon")} aria-label="Change page icon" className="relative text-[56px] leading-none drop-shadow-sm transition-transform enabled:hover:scale-105 motion-reduce:transition-none">
            {icon}
          </button>
        ) : null}
        {!readOnly ? (
          <div className="flex gap-1 pb-1 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
            {!icon ? (
              <Button size="xs" variant="ghost" icon={<Smile size={13} aria-hidden />} onClick={() => setChoosing("icon")}>
                Add icon
              </Button>
            ) : null}
            {!cover ? (
              <Button size="xs" variant="ghost" icon={<ImagePlus size={13} aria-hidden />} onClick={() => setChoosing("cover")}>
                Add banner
              </Button>
            ) : null}
            <Button size="xs" variant="ghost" icon={<Paperclip size={13} aria-hidden />} disabled={pinned.length >= MAX_PINNED} onClick={() => setChoosing("pin")}>
              Pin a file
            </Button>
          </div>
        ) : null}
      </div>
      {pinnedFiles.length ? (
        <ul aria-label="Pinned files" className="mt-2 flex flex-wrap gap-1.5 px-6">
          {pinnedFiles.map((f) => (
            <li key={f.id} className="group/pin flex items-center rounded-full border border-line-subtle bg-surface shadow-0 transition-shadow hover:shadow-1">
              <button type="button" onClick={() => navigate(fileHref(f.id))} className="flex items-center gap-1.5 py-1 pl-2 pr-1 text-xs text-ink outline-none focus-visible:shadow-focus" title={`Open ${f.name}`}>
                <FileTypeIcon ext={f.name.split(".").pop() ?? ""} family={getFormat(f.formatId).family} size={14} />
                <span className="max-w-[180px] truncate">{f.name}</span>
              </button>
              {!readOnly ? (
                <button type="button" aria-label={`Unpin ${f.name}`} onClick={() => setAttr(editor, "pinnedFiles", pinned.filter((x) => x !== f.id))} className="mr-1 rounded-full p-0.5 text-ink-3 opacity-0 hover:text-ink group-hover/pin:opacity-100 focus-visible:opacity-100">
                  <X size={11} aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <input ref={upload} type="file" accept="image/png,image/gif,image/jpeg,image/webp" hidden onChange={(e) => (onUpload(e.target.files?.[0]), (e.target.value = ""))} />
      {choosing === "cover" ? (
        <Dialog open onOpenChange={(o) => !o && setChoosing(null)} title="Banner" description="A gradient, or your own picture (saved inside the document)." width={520}>
          <div className="grid grid-cols-5 gap-2">
            {GRADIENTS.map((g) => (
              <button key={g.id} type="button" aria-label={g.name} title={g.name} onClick={() => (setCover({ kind: "gradient", id: g.id }), setChoosing(null))} className="h-14 rounded-md shadow-1 outline-none ring-accent transition-transform hover:scale-[1.04] focus-visible:ring-2 motion-reduce:transition-none" style={{ background: g.css }} />
            ))}
          </div>
          <Button className="mt-3 w-full" icon={<ImagePlus size={14} aria-hidden />} onClick={() => upload.current?.click()}>
            Upload a picture (up to 1.5 MB)
          </Button>
        </Dialog>
      ) : choosing === "icon" ? (
        <Dialog open onOpenChange={(o) => !o && setChoosing(null)} title="Page icon" width={420} footer={icon ? <Button variant="ghost" onClick={() => (setAttr(editor, "pageIcon", null), setChoosing(null))}>Remove icon</Button> : undefined}>
          <div className="grid grid-cols-10 gap-1">
            {ICONS.map((e) => (
              <button key={e} type="button" onClick={() => (setAttr(editor, "pageIcon", e), setChoosing(null))} className="grid aspect-square place-items-center rounded-sm text-2xl hover:bg-sunken focus-visible:shadow-focus">
                {e}
              </button>
            ))}
          </div>
          <EmojiInput onPick={(e) => (setAttr(editor, "pageIcon", e), setChoosing(null))} />
        </Dialog>
      ) : choosing === "pin" ? (
        <PinPicker exclude={pinned} onClose={() => setChoosing(null)} onPick={(id) => (setAttr(editor, "pinnedFiles", [...pinned, id].slice(0, MAX_PINNED)), setChoosing(null))} />
      ) : null}
    </div>
  );
}

function EmojiInput({ onPick }: { onPick: (e: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="mt-3 flex gap-2">
      <input value={v} onChange={(e) => setV(e.target.value)} maxLength={16} placeholder="Or type any emoji" aria-label="Any emoji" className="h-8 flex-1 rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
      <Button size="sm" disabled={!v.trim()} onClick={() => onPick([...v.trim()].slice(0, 2).join(""))}>
        Use
      </Button>
    </div>
  );
}

function PinPicker({ exclude, onClose, onPick }: { exclude: string[]; onClose: () => void; onPick: (id: string) => void }) {
  const { snapshot } = useLibrary();
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const [q, setQ] = useState("");
  const files = snapshot.files.filter((f) => !exclude.includes(f.id) && fileActive(fm, f) && f.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 100);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Pin a file to this document" description="It shows under the title; one click opens it." width={480}>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" aria-label="Search files" className="mb-2 h-8 w-full rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
      <ul className="max-h-[50vh] overflow-auto">
        {files.map((f) => (
          <li key={f.id}>
            <button type="button" onClick={() => onPick(f.id)} className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-sunken focus-visible:shadow-focus">
              <FileTypeIcon ext={f.name.split(".").pop() ?? ""} family={getFormat(f.formatId).family} size={16} />
              <span className="truncate">{f.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
