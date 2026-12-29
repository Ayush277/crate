"use client";

import { Button, cx, IconButton, inputClass, useToast } from "@crate/ui";
import { Bookmark, Check, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { hrefParam } from "@/lib/places";
import { changeItem, newItem, withItem } from "@/lib/saved/model";
import { toUrl } from "@/lib/tools/links";
import { useSaved } from "./use-saved";

export function SavedPage() {
  const { saved, change } = useSaved();
  const toast = useToast();
  const { href, navigate } = useShell();
  const [url, setUrl] = useState("");
  const add = async (raw: string, title = "") => {
    const whole = toUrl(raw);
    if (!whole) return toast.show({ message: "Paste a web address, such as https://example.com/article.", tone: "danger" });
    try {
      await change((s) => withItem(s, newItem(whole, title ? { title } : {})));
      setUrl("");
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };
  const came = hrefParam(href, "add");
  const took = useRef(false);
  useEffect(() => {
    if (!came || !saved || took.current) return;
    took.current = true;
    void add(came, hrefParam(href, "title") ?? "").then(() => navigate("/app/saved/"));
  });
  return (
    <AppPage title="Saved" description="Videos to watch, pages to read and podcasts to hear, whenever you have the time.">
      <form className="flex max-w-[640px] gap-2" onSubmit={(e) => { e.preventDefault(); void add(url); }}>
        <input aria-label="Link to save" placeholder="Paste a link" value={url} onChange={(e) => setUrl(e.target.value)} className={cx(inputClass, "h-10")} />
        <Button type="submit" variant="primary" size="lg" disabled={!url.trim() || !saved} icon={<Bookmark size={14} aria-hidden />}>
          Save
        </Button>
      </form>
      <ul className="mt-6 max-w-[760px] divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
        {saved?.items.map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-3 py-2.5">
            <a href={x.url} target="_blank" rel="noopener noreferrer" className={cx("min-w-0 flex-1 truncate text-sm hover:underline", x.doneAt !== null && "text-ink-3 line-through")}>
              {x.title}
            </a>
            <IconButton label="Done" size="sm" onClick={() => void change((s) => changeItem(s, x.id, { doneAt: x.doneAt ? null : Date.now() }))}>
              <Check size={14} aria-hidden />
            </IconButton>
            <IconButton label="Remove" size="sm" onClick={() => void change((s) => ({ ...s, items: s.items.filter((y) => y.id !== x.id) }))}>
              <Trash2 size={14} aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
    </AppPage>
  );
}
