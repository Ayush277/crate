"use client";

import { Button, cx, Dialog, useToast } from "@crate/ui";
import { ImageUp, RotateCcw } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";

/**
 * Your own icon for a file or folder: an emoji, or a small picture (PNG, GIF, JPEG or WebP, so
 * animated GIFs work). Kept on this device; the file itself isn't changed.
 */
export type CustomIcon = { kind: "emoji"; value: string } | { kind: "image"; src: string };

const KEY = "crate.icons.v1";
export const MAX_ICON_BYTES = 256 * 1024;
const listeners = new Set<() => void>();
let cache: { raw: string | null; map: Record<string, CustomIcon> } | null = null;

function read(): Record<string, CustomIcon> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* private mode */
  }
  if (cache && cache.raw === raw) return cache.map;
  let map: Record<string, CustomIcon> = {};
  try {
    const parsed = raw ? (JSON.parse(raw) as Record<string, CustomIcon>) : {};
    for (const [id, v] of Object.entries(parsed)) {
      if (v?.kind === "emoji" && typeof v.value === "string" && v.value.length <= 16) map[id] = { kind: "emoji", value: v.value };
      else if (v?.kind === "image" && typeof v.src === "string" && /^data:image\/(png|gif|jpeg|webp);base64,/.test(v.src)) map[id] = { kind: "image", src: v.src };
    }
  } catch {
    map = {};
  }
  cache = { raw, map };
  return map;
}

export function setCustomIcon(id: string, icon: CustomIcon | null): boolean {
  const next = { ...read() };
  if (icon) next[id] = icon;
  else delete next[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
};

const NONE: Record<string, CustomIcon> = {};

export function useCustomIcon(id: string | null | undefined): CustomIcon | null {
  const map = useSyncExternalStore(subscribe, read, () => NONE);
  return id ? (map[id] ?? null) : null;
}

/** Draws a custom icon at a size, or nothing. */
export function CustomIconView({ icon, size, className }: { icon: CustomIcon; size: number; className?: string }) {
  if (icon.kind === "emoji")
    return (
      <span aria-hidden className={cx("inline-grid shrink-0 place-items-center leading-none", className)} style={{ width: size, height: size, fontSize: size * 0.85 }}>
        {icon.value}
      </span>
    );
  return <img src={icon.src} alt="" aria-hidden width={size} height={size} className={cx("shrink-0 rounded-xs object-cover", className)} style={{ width: size, height: size }} />;
}

// The picker can be opened from any menu.
let target: { id: string; name: string } | null = null;
const pickerSubs = new Set<() => void>();
export function openIconPicker(id: string, name: string) {
  target = { id, name };
  pickerSubs.forEach((f) => f());
}
const subPicker = (f: () => void) => (pickerSubs.add(f), () => void pickerSubs.delete(f));

export function IconPickerHost() {
  const t = useSyncExternalStore(subPicker, () => target, () => null);
  if (!t) return null;
  return (
    <IconPicker
      key={t.id}
      id={t.id}
      name={t.name}
      onClose={() => {
        target = null;
        pickerSubs.forEach((f) => f());
      }}
    />
  );
}

const EMOJI = ["📁", "📂", "🗂️", "📄", "📝", "📒", "📓", "📚", "📊", "📈", "🧾", "💼", "🗓️", "✅", "⭐", "🔥", "💡", "🎯", "🚀", "🎨", "🎬", "🎵", "📷", "🧠", "💰", "🏠", "✈️", "🎓", "🧪", "⚙️", "🔒", "❤️", "🌱", "☕", "🍀", "🌈", "👾", "🤖", "🦄", "🐱"];

function IconPicker({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const toast = useToast();
  const current = useCustomIcon(id);
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const pick = (icon: CustomIcon | null) => {
    if (!setCustomIcon(id, icon)) toast.show({ message: "Couldn't save the icon: this browser's storage is full.", tone: "danger" });
    onClose();
  };
  const upload = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|gif|jpeg|webp)$/.test(f.type)) return toast.show({ message: "Use a PNG, GIF, JPEG or WebP picture.", tone: "danger" });
    if (f.size > MAX_ICON_BYTES) return toast.show({ message: "Pick a picture under 256 KB.", tone: "danger" });
    const r = new FileReader();
    r.onload = () => typeof r.result === "string" && pick({ kind: "image", src: r.result });
    r.readAsDataURL(f);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Change icon"
      description={`For “${name}”, on this device. The file itself isn't changed.`}
      width={440}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" icon={<RotateCcw size={13} aria-hidden />} disabled={!current} onClick={() => pick(null)}>
            Use the standard icon
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-10 gap-1" role="listbox" aria-label="Emoji">
        {EMOJI.map((e) => (
          <button key={e} type="button" role="option" aria-selected={current?.kind === "emoji" && current.value === e} onClick={() => pick({ kind: "emoji", value: e })} className="grid aspect-square place-items-center rounded-sm text-xl outline-none transition-transform hover:bg-sunken focus-visible:shadow-focus motion-reduce:transition-none">
            {e}
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={16} placeholder="Or type any emoji" aria-label="Any emoji" className="h-8 flex-1 rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
        <Button size="sm" disabled={!typed.trim()} onClick={() => pick({ kind: "emoji", value: [...typed.trim()].slice(0, 2).join("") })}>
          Use
        </Button>
      </div>
      <input ref={input} type="file" accept="image/png,image/gif,image/jpeg,image/webp" hidden onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
      <Button className="mt-3 w-full" icon={<ImageUp size={14} aria-hidden />} onClick={() => input.current?.click()}>
        Upload a picture or GIF (up to 256 KB)
      </Button>
    </Dialog>
  );
}

/** The custom icon for an item if it has one, otherwise `children`. */
export function CustomOr({ id, size, children }: { id: string | null | undefined; size: number; children: React.ReactNode }) {
  const icon = useCustomIcon(id);
  return icon ? <CustomIconView icon={icon} size={size} /> : <>{children}</>;
}
