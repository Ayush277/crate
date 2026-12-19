"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, Dialog, TextField, useToast } from "@crate/ui";
import { Check, Copy, Radio } from "lucide-react";
import { useState } from "react";
import type { Doc as YDoc } from "yjs";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { useAccount } from "@/components/account/account-context";
import { newRoom, normaliseRelay } from "@/lib/live/keys";
import { defaultRelay, relayOrDefault, wakeRelay } from "@/lib/live/default-relay";
import { acquire, FIELD, forgetLive, linksFor, liveFor, release, roleLabel, saveLive, useLiveFiles, type LiveFile } from "@/lib/live/rooms";
import { liveKind } from "./live-kind";
import { displayName, useRoom } from "./use-room";

/** Checks that a relay answers: opens a connection and closes it. */
/** Wakes a sleeping relay (free hosts), then checks it accepts a WebSocket. */
export async function testRelay(url: string, ms = 8000): Promise<boolean> {
  await wakeRelay(url);
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return resolve(false);
    }
    const t = setTimeout(() => {
      ws.close();
      resolve(false);
    }, ms);
    ws.onopen = () => {
      clearTimeout(t);
      ws.close();
      resolve(true);
    };
    ws.onerror = () => {
      clearTimeout(t);
      resolve(false);
    };
  });
}

export default function LiveDialog({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  useLiveFiles(); // re-render when this file becomes live or stops
  const rec = liveFor(file.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={rec ? `${file.name} is live` : "Edit together, live"} description={rec ? undefined : "Everyone with a link sees changes as they're typed. Edits are encrypted on each device before they reach the relay, which can't read them."}>
      {rec ? <LiveNow rec={rec} onClose={onClose} /> : <Start file={file} onClose={onClose} />}
    </Dialog>
  );
}

function Start({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { prefs, setPrefs } = useShell();
  const { profile } = useAccount();
  const { getBytes, annotations } = useLibrary();
  const toast = useToast();
  // Null until edited: saved preferences may load after the first render.
  const [typedRelay, setRelay] = useState<string | null>(null);
  const [typedName, setName] = useState<string | null>(null);
  const relay = typedRelay ?? relayOrDefault(prefs.relayUrl);
  const name = typedName ?? prefs.liveName;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = liveKind(file);

  if (!kind) {
    return (
      <div className="space-y-4 text-sm text-ink-2">
        <p>Live editing works with documents (Crate and Word), spreadsheets (Excel, CSV, TSV), PDFs (everyone&apos;s marks, live), Markdown, text and code files. Slides, images and media can be shared with a link instead.</p>
        <div className="flex justify-end">
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    );
  }

  const start = async () => {
    setError(null);
    const url = normaliseRelay(relay);
    if (!url) return setError("Enter the relay's address, like wss://relay.example.com. Plain ws:// works only for a relay on this computer.");
    setBusy(url === defaultRelay ? "Connecting… The first time in a while can take up to a minute." : "Checking the relay…");
    if (!(await testRelay(url))) {
      setBusy(null);
      return setError("The relay didn't answer. Check the address, or that it's running.");
    }
    setBusy("Starting…");
    try {
      const blob = await getBytes(file);
      if (!blob) throw new Error("The file's contents are missing.");
      const r = await newRoom(url);
      let seed: (doc: YDoc) => void;
      if (kind === "doc" || kind === "word") {
        const [{ parseDoc, docExtensions }, { getSchema, generateJSON }, { prosemirrorJSONToYXmlFragment }] = await Promise.all([import("@/lib/docs/schema"), import("@tiptap/core"), import("@tiptap/y-tiptap")]);
        let content;
        if (kind === "word") {
          const { importDocx } = await import("@/lib/docs/word");
          content = generateJSON((await importDocx(new Uint8Array(await blob.arrayBuffer()))).html, docExtensions());
        } else {
          const parsed = parseDoc(await blob.text());
          if (!parsed.ok) throw new Error(parsed.message);
          content = parsed.doc.content;
        }
        const schema = getSchema(docExtensions());
        seed = (doc) => void prosemirrorJSONToYXmlFragment(schema, content, doc.getXmlFragment(FIELD.doc));
      } else if (kind === "sheet") {
        const [{ readBook, SHEET_FORMATS }, { seedBook }] = await Promise.all([import("@/lib/sheets/book"), import("@/lib/live/content")]);
        const loaded = await readBook(new Uint8Array(await blob.arrayBuffer()), SHEET_FORMATS[file.formatId] ?? "csv");
        seed = (doc) => seedBook(doc, loaded.model);
      } else if (kind === "pdf") {
        const [{ seedPdf, LIVE_PDF_MAX }, { parseAnnotationSet }] = await Promise.all([import("@/lib/live/content"), import("@crate/file-core")]);
        if (blob.size > LIVE_PDF_MAX) throw new Error("Live PDFs can be up to 20 MB. Make it smaller first (PDF tools → Make smaller).");
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const marks = parseAnnotationSet(await annotations.get(file.id)).set?.annotations ?? [];
        seed = (doc) => seedPdf(doc, bytes, marks);
      } else {
        const seedText = await blob.text();
        seed = (doc) => doc.getText(FIELD.text).insert(0, seedText);
      }
      const p = acquire(r.invite, { create: { verify: r.verify, ownerHash: r.ownerHash, meta: { name: file.name, kind } }, seed, user: { name: displayName(name || profile?.display_name || ""), color: prefs.liveColor, picture: profile?.avatar_url ?? null } });
      // Wait until the relay has the room, so the links work the moment they're shared.
      const ok = await new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(false), 8000);
        const off = p.subscribe(() => {
          if (p.status === "live" || p.status === "gone" || p.status === "denied") {
            clearTimeout(t);
            off();
            resolve(p.status === "live");
          }
        });
      });
      if (!ok) {
        release(r.invite.room);
        throw new Error(p.error ?? "The relay didn't accept the file.");
      }
      setPrefs({ relayUrl: url, liveName: name.trim() });
      saveLive({ fileId: file.id, relay: url, room: r.invite.room, key: r.invite.key, sign: r.invite.sign, role: "owner", ownerToken: r.ownerToken, name: file.name, kind, since: Date.now() });
      release(r.invite.room); // the file view picks the same connection up
      toast.show({ message: `${file.name} is live. Copy a link to invite people.` });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start live editing.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <TextField label="Your name" hint="Shown to others beside your cursor." value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={profile?.display_name.trim() || "Add your name"} />
      <TextField
        label="Relay address"
        hint={defaultRelay && relay === defaultRelay ? "Crate's shared relay passes the encrypted edits between people and can't read them. You can use your own instead." : "A Crate relay passes the encrypted edits between people. Run your own with npm run relay, or use one your team runs."}
        value={relay}
        spellCheck={false}
        onChange={(e) => setRelay(e.target.value)}
        placeholder="wss://relay.example.com"
      />
      <ul className="list-disc space-y-1 pl-5 text-xs text-ink-2">
        <li>You get two links: one lets people edit, the other only view. Anyone holding a link can join; there are no accounts.</li>
        <li>Everyone keeps their own copy in their library, updated while they&apos;re connected. Editing offline merges when you reconnect.</li>
        <li>You can stop sharing for everyone at any time. Copies people already have stay with them.</li>
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" icon={<Radio size={14} aria-hidden />} disabled={busy !== null}>
          {busy ?? "Start live editing"}
        </Button>
      </div>
    </form>
  );
}

export function CopyLink({ label, link, hint }: { label: string; link: string; hint: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-ink">{label}</span>
        <span className="text-xs text-ink-3">{hint}</span>
      </div>
      <div className="flex gap-2">
        <input readOnly value={link} aria-label={label} onFocus={(e) => e.target.select()} className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-sunken px-2 font-mono text-xs text-ink-2 outline-none focus:shadow-focus" />
        <Button
          size="sm"
          icon={copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          onClick={() =>
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

function LiveNow({ rec, onClose }: { rec: LiveFile; onClose: () => void }) {
  const p = useRoom(rec);
  const links = linksFor(rec, location.origin);
  const [confirm, setConfirm] = useState(false);
  const people = p?.people() ?? [];
  const host = (() => {
    try {
      return new URL(rec.relay).host;
    } catch {
      return rec.relay;
    }
  })();
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">
        {roleLabel[rec.role]} · relay {host} · {p?.status === "live" ? `${p.peers} connected` : p?.status === "offline" || p?.status === "connecting" ? "connecting…" : (p?.error ?? "not connected")}
      </p>
      {people.length ? (
        <ul aria-label="People here" className="flex flex-wrap gap-2">
          {people.map((u) => (
            <li key={u.id} className="flex items-center gap-1.5 rounded-full border border-line-subtle px-2 py-0.5 text-xs text-ink-2">
              <span aria-hidden className="size-2 rounded-full" style={{ background: u.color }} />
              {u.name}
              {u.me ? " (you)" : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {links.edit ? <CopyLink label="Edit link" link={links.edit} hint="People can change the file" /> : null}
      <CopyLink label="View link" link={links.view} hint="People can only read it" />
      <p className="text-xs text-ink-3">Send links privately: anyone who has one can join. Links can&apos;t be narrowed later, but stopping sharing ends them all.</p>
      <div className="flex flex-wrap justify-end gap-2">
        {rec.role === "owner" ? (
          confirm ? (
            <>
              <span className="mr-auto self-center text-xs text-ink-2">Everyone is disconnected and the relay deletes its copy.</span>
              <Button variant="ghost" onClick={() => setConfirm(false)}>
                Keep sharing
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  if (p && rec.ownerToken) p.closeRoom(rec.ownerToken);
                  void forgetLive(rec.fileId);
                  onClose();
                }}
              >
                Stop for everyone
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirm(true)}>
              Stop sharing…
            </Button>
          )
        ) : (
          <Button
            variant="ghost"
            onClick={() => {
              void forgetLive(rec.fileId);
              onClose();
            }}
          >
            Leave (keep my copy)
          </Button>
        )}
        {confirm ? null : <Button onClick={onClose}>Done</Button>}
      </div>
    </div>
  );
}
