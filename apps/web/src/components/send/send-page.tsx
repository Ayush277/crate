"use client";

import { formatBytes } from "@crate/file-core";
import { Button, cx, inputClass, NameText } from "@crate/ui";
import { Check, CircleAlert, Download, Laptop, Loader2, RotateCcw, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { downloadBlob } from "@/lib/download";
import { parseSendLink, type SendLink } from "@/lib/send/code";
import { Sender } from "@/lib/send/guest";
import type { Sending } from "@/lib/send/peer";

/** Opened from a link or a QR code, by someone who may never have seen Crate. No account, nothing to install. */
export function SendPage() {
  // Undefined until the link has been read, which only happens in the browser.
  const [link, setLink] = useState<SendLink | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setLink(parseSendLink(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return (
    <div className="crate-desk crate-glass flex min-h-dvh flex-col items-center px-4 pb-6 pt-8 text-ink sm:pt-14">
      <Wordmark size={26} />
      <main className="mt-8 w-full max-w-[440px]">
        {link === undefined ? null : link ? (
          <Send key={link.room} link={link} />
        ) : (
          <Card>
            <h1 className="text-lg font-semibold">This link is incomplete</h1>
            <p className="mt-1 text-sm text-ink-2">It should end with a long code after #. Ask for the link again, or scan the code once more.</p>
          </Card>
        )}
      </main>
      <p className="mt-auto pt-10 text-center text-xs text-ink-2">
        Files are encrypted on your device.{" "}
        <Link href="/" target="_blank" className="text-ink underline-offset-2 hover:underline">
          What is Crate?
        </Link>
      </p>
    </div>
  );
}

const Card = ({ children, className }: { children: ReactNode; className?: string }) => <section className={cx("rounded-xl bg-surface p-5 shadow-1", className)}>{children}</section>;

function Send({ link }: { link: SendLink }) {
  const [me, setMe] = useState<Sender | null>(null);
  useEffect(() => {
    const s = new Sender(link);
    setMe(s); // eslint-disable-line react-hooks/set-state-in-effect
    void s.start();
    return () => s.end();
  }, [link]);
  useSyncExternalStore(me ? me.subscribe : () => () => undefined, me ? me.snapshot : () => 0, () => 0);

  const input = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const [name, setName] = useState("");
  const [over, setOver] = useState(false);
  const pair = link.mode === "pair";
  const files = me?.peer?.sending ?? [];
  const going = files.some((f) => f.state === "going" || f.state === "waiting");
  const here = me?.state === "together";
  const busy = me?.state === "busy";

  // Closing the page stops what's still on its way.
  useEffect(() => {
    if (!going) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [going]);

  const add = (list: Iterable<File> | null | undefined) => {
    const chosen = [...(list ?? [])];
    if (chosen.length) me?.peer?.add(chosen);
  };

  if (busy)
    return (
      <Card>
        <h1 className="text-lg font-semibold">This code is in use</h1>
        <p className="mt-1 text-sm text-ink-2">{pair ? "Another phone is connected with it. If that was this phone a moment ago, wait half a minute and it connects by itself. Otherwise make a new code on the computer." : "A lot of people are sending at the moment. Keep this page open and it tries again by itself."}</p>
      </Card>
    );

  const status = here
    ? pair
      ? me.peer?.way === "direct"
        ? "Connected on the same Wi-Fi"
        : "Connected"
      : "Ready to receive"
    : me?.state === "away"
      ? pair
        ? "The computer has gone. Waiting for it…"
        : "They aren't there at the moment. Waiting…"
      : me?.line === "waking"
        ? "Connecting. The first time can take a minute…"
        : me?.line === "open"
          ? pair
            ? "Looking for the computer…"
            : "Waiting for them to open Crate…"
          : "Connecting…";

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget as Node) || setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        add(e.dataTransfer.files);
      }}
    >
      <h1 className="text-balance text-center text-2xl font-semibold tracking-tight">{pair ? "Send to your computer" : me?.asks.length ? me.title : me?.title ? `Send files for “${me.title}”` : "Send your files"}</h1>
      <p role="status" className="mt-2 flex items-center justify-center gap-2 text-sm text-ink-2">
        {here ? <span aria-hidden className="size-2 rounded-full bg-ok" /> : <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />}
        {status}
      </p>

      {me?.asks.length ? (
        <Card className="mt-6">
          <h2 className="flex items-baseline justify-between text-sm font-semibold">
            What to send
            <span className="text-xs font-normal tabular-nums text-ink-2">
              {me.asks.filter((a) => a.got).length} of {me.asks.length} received
            </span>
          </h2>
          <ul className="mt-2 divide-y divide-line-subtle">
            {me.asks.map((a, i) => (
              <li key={i} className="flex items-start gap-2.5 py-2">
                <span aria-hidden className={cx("mt-px grid size-[18px] shrink-0 place-items-center rounded-full", a.got ? "bg-ok text-white" : "border-[1.5px] border-line-strong")}>
                  {a.got ? <Check size={11} strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0 text-sm">
                  <span className={a.got ? "text-ink-2" : "font-medium text-ink"}>{a.text}</span>
                  {a.got ? <span className="sr-only"> received</span> : a.note ? <span className="block text-xs text-ink-2">{a.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="mt-4">
        {pair ? null : (
          <div className="mb-4">
            <label htmlFor={nameId} className="mb-1 block text-xs font-medium text-ink-2">
              Your name, so they know who it&apos;s from
            </label>
            <input
              id={nameId}
              className={inputClass}
              autoComplete="name"
              maxLength={40}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                me?.call(e.target.value);
              }}
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={!me?.peer}
          className={cx("flex h-40 w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed outline-none transition-colors hover:border-accent focus-visible:shadow-focus", over ? "border-accent bg-accent/12" : "border-line-strong")}
        >
          <Upload size={26} aria-hidden className="text-accent" />
          <span className="text-md font-semibold">{over ? "Let go to send" : "Choose files"}</span>
          <span className="text-xs text-ink-2">Photos, videos, documents, anything</span>
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          data-testid="send-files"
          onChange={(e) => {
            add(e.currentTarget.files);
            e.currentTarget.value = "";
          }}
        />
        {files.length ? (
          <ul aria-label="Your files" className="mt-4 divide-y divide-line-subtle">
            {files.map((f) => (
              <Row key={f.id} f={f} waiting={!here} onRetry={() => me?.peer?.retry(f.id)} />
            ))}
          </ul>
        ) : null}
        {going ? <p className="mt-3 text-xs text-ink-2">Keep this page open until every file has a tick.</p> : null}
      </Card>

      {me?.received.length ? (
        <Card className="mt-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Laptop size={15} aria-hidden /> From your computer
          </h2>
          <ul className="mt-2 divide-y divide-line-subtle">
            {me.received.map((f, i) => (
              <li key={me.received.length - i} className="flex items-center gap-3 py-2">
                <NameText name={f.name} className="flex-1 text-sm" />
                <span className="text-xs text-ink-2">{formatBytes(f.size)}</span>
                <Button size="sm" variant="primary" icon={<Download size={14} aria-hidden />} onClick={() => downloadBlob(f.name, f)}>
                  Save
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

/** One file being sent, here and on the computer's side. */
export function Row({ f, waiting, onRetry }: { f: Sending; waiting: boolean; onRetry: () => void }) {
  const part = f.size ? f.sent / f.size : 0;
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-3">
        <NameText name={f.name} className="flex-1 text-sm" />
        {f.state === "done" ? (
          <span className="flex items-center gap-1 text-xs font-medium text-ok">
            <Check size={14} aria-hidden /> Sent
          </span>
        ) : f.state === "failed" ? (
          <Button size="sm" icon={<RotateCcw size={13} aria-hidden />} onClick={onRetry}>
            Try again
          </Button>
        ) : (
          <span className="text-xs tabular-nums text-ink-2">{waiting || f.state === "waiting" ? "Waiting" : `${Math.floor(part * 100)}%`}</span>
        )}
      </div>
      {f.state === "failed" && f.why ? (
        <p role="alert" className="mt-1 flex items-start gap-1.5 text-xs text-danger">
          <CircleAlert size={13} aria-hidden className="mt-px shrink-0" /> {f.why}
        </p>
      ) : null}
      {f.state === "going" ? <Bar part={part} label={`Sending ${f.name}`} /> : null}
    </li>
  );
}

export function Bar({ part, label }: { part: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(part * 100)} className="mt-2 h-1 overflow-hidden rounded-full bg-hover">
      <div className="h-full origin-left rounded-full bg-accent transition-transform duration-200 motion-reduce:transition-none" style={{ transform: `scaleX(${part})` }} />
    </div>
  );
}
