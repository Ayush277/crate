"use client";

import { Button, Dialog, useToast } from "@crate/ui";
import { FolderOpen, Link2, QrCode, Radio, Share2, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Qr } from "@/components/send/qr";
import { Bar } from "@/components/send/send-page";
import { useShell } from "@/components/shell/shell-context";
import { fromB64 } from "@/lib/live/keys";
import { relayOrDefault } from "@/lib/live/default-relay";
import { folderHref } from "@/lib/places";
import { LinkNote } from "@/components/share/link-note";
import { sendLink } from "@/lib/send/code";
import { endLink, LINK_FILES, startLink, useHost, useSendState, type Collecting } from "@/lib/send/hosts";
import { Field, panel } from "./common";

/** A copy of Crate that was built without a relay, and where none has been chosen. */
export function NoRelay() {
  const { navigate } = useShell();
  return (
    <section className={panel}>
      <p className="text-sm text-ink-2">Two devices find each other through a small relay, and this copy of Crate doesn&apos;t have one set.</p>
      <Button className="mt-3" icon={<Radio size={14} aria-hidden />} onClick={() => navigate("/app/team/")}>
        Set a relay in Team
      </Button>
    </section>
  );
}

/** One link; whoever has it can put files in your Crate, and see nothing in it. */
export default function CollectTool() {
  const { prefs } = useShell();
  const toast = useToast();
  const { links } = useSendState();
  const relay = relayOrDefault(prefs.relayUrl);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  if (!relay) return <NoRelay />;

  const make = async (e: FormEvent) => {
    e.preventDefault();
    const name = title.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      await startLink(name, relay);
      setTitle("");
    } catch {
      toast.show({ message: "The link couldn't be made on this device.", tone: "danger" });
    }
    setBusy(false);
  };

  return (
    <div className="max-w-[720px] space-y-4">
      <form onSubmit={(e) => void make(e)} className={panel}>
        <div className="flex items-end gap-2 max-sm:flex-col max-sm:items-stretch">
          <Field label="What are you collecting?" placeholder="Class photos" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} className="flex-1" />
          <Button type="submit" variant="primary" disabled={!title.trim() || busy} icon={<Link2 size={14} aria-hidden />}>
            Make a link
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink-2">People open the link, choose files, and they land in a folder with this name. They need no account and can&apos;t see anything of yours.</p>
      </form>
      {links.length ? (
        <ul aria-label="Your links" className="space-y-3">
          {[...links].reverse().map((l) => (
            <li key={l.id}>
              <One link={l} />
            </li>
          ))}
        </ul>
      ) : null}
      {links.length ? <LinkNote>These links work only while Crate is open. After you stop one, nobody can send you files with it.</LinkNote> : null}
      {links.length ? <p className="text-xs text-ink-2">Files arrive while Crate is open. If it&apos;s closed, the other person&apos;s page waits and sends them when you open Crate again, as long as they keep it open. Up to 50 MB each, or 1 GB on the same Wi-Fi.</p> : null}
    </div>
  );
}

function One({ link }: { link: Collecting }) {
  const { navigate } = useShell();
  const toast = useToast();
  const { live } = useSendState();
  const host = live.get(link.id) ?? null;
  useHost(host);
  const [open, setOpen] = useState<"code" | "stop" | null>(null);
  const url = sendLink({ mode: "collect", relay: link.relay, room: link.room, host: fromB64(link.pub) }, window.location.origin);
  const here = host?.view().filter((g) => g.here) ?? [];
  const arriving = here.flatMap((g) => g.arriving.map((f) => ({ ...f, key: `${g.id}-${f.id}`, from: g.name })));

  const copy = () => navigator.clipboard.writeText(url).then(() => toast.show({ message: "Link copied. Send it to anyone." }), () => setOpen("code"));
  const share = () => navigator.share({ title: `Send files for “${link.title}”`, url }).catch(() => undefined);
  const status = !host ? "Receiving in another Crate tab" : host.line === "open" ? (here.length ? `${here.length} ${here.length === 1 ? "person" : "people"} on the page now` : "Ready to receive") : "Connecting…";

  return (
    <section className={panel} aria-label={link.title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-md font-semibold text-ink">{link.title}</h2>
          <p role="status" className="mt-0.5 text-xs text-ink-2">
            {status} · {link.count ? `${link.count} ${link.count === 1 ? "file" : "files"} so far` : "No files yet"}
            {link.count >= LINK_FILES ? ". That's the most one link takes; make a new one for more." : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" icon={<Link2 size={14} aria-hidden />} onClick={() => void copy()}>
            Copy link
          </Button>
          {"share" in navigator ? (
            <Button size="sm" icon={<Share2 size={14} aria-hidden />} onClick={() => void share()}>
              Share
            </Button>
          ) : null}
          <Button size="sm" icon={<QrCode size={14} aria-hidden />} onClick={() => setOpen("code")}>
            Code
          </Button>
          {link.folderId ? (
            <Button size="sm" icon={<FolderOpen size={14} aria-hidden />} onClick={() => navigate(folderHref(link.folderId))}>
              Show files
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" icon={<Trash2 size={14} aria-hidden />} onClick={() => setOpen("stop")}>
            Stop
          </Button>
        </div>
      </div>
      {arriving.length ? (
        <ul className="mt-3 divide-y divide-line-subtle border-t border-line-subtle">
          {arriving.map((f) => (
            <li key={f.key} className="py-2.5">
              <p className="text-sm text-ink [overflow-wrap:anywhere]">
                {f.name}
                {f.from ? <span className="text-ink-2"> from {f.from}</span> : null}
              </p>
              <Bar part={f.size ? f.got / f.size : 1} label={`Receiving ${f.name}`} />
            </li>
          ))}
        </ul>
      ) : null}
      {open === "code" ? (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)} title={link.title} description="Scan it with a phone's camera, or print it." width={380}>
          <Qr text={url} label={`Code for ${link.title}`} className="mx-auto aspect-square w-full max-w-[300px] rounded-lg bg-white" />
          <p className="mt-3 select-all break-all rounded-sm bg-hover p-2 text-xs text-ink-2">{url}</p>
        </Dialog>
      ) : null}
      {open === "stop" ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          title={`Stop “${link.title}”?`}
          description="The link stops working for everyone. Files you've already received stay in your library."
          width={400}
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => endLink(link.id)}>
                Stop the link
              </Button>
            </>
          }
        />
      ) : null}
    </section>
  );
}
