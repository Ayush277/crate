"use client";

import { formatBytes } from "@crate/file-core";
import { Button, useToast, NameText } from "@crate/ui";
import { Check, FolderOpen, Library, Loader2, MonitorSmartphone, Smartphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { Qr } from "@/components/send/qr";
import { Bar, Row } from "@/components/send/send-page";
import { useShell } from "@/components/shell/shell-context";
import { relayOrDefault } from "@/lib/live/default-relay";
import { useHandheld } from "@/lib/handheld";
import { fileHref } from "@/lib/places";
import { LinkNote } from "@/components/share/link-note";
import { sendLink } from "@/lib/send/code";
import { startPhone, stopPhone, useHost, useSendState } from "@/lib/send/hosts";
import { panel } from "./common";
import { NoRelay } from "./collect-tool";

/** Scan a code with the phone, and its files land here. */
export default function PhoneTool() {
  const { prefs, navigate } = useShell();
  const { getBytes } = useLibrary();
  const toast = useToast();
  const handheld = useHandheld();
  const { phone } = useSendState();
  useHost(phone?.host ?? null);
  const relay = relayOrDefault(prefs.relayUrl);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const asked = useRef(false);

  // The code is there as soon as the page opens. After Stop, a new one is made when asked for.
  useEffect(() => {
    if (asked.current || !relay) return;
    asked.current = true;
    void startPhone(relay).catch(() => setFailed(true));
  }, [relay]);

  if (!relay) return <NoRelay />;
  if (failed)
    return (
      <p role="alert" className="text-sm text-danger">
        This browser couldn&apos;t make a code. Update it, or try another one.
      </p>
    );
  if (!phone)
    return (
      <Button variant="primary" icon={<Smartphone size={14} aria-hidden />} onClick={() => void startPhone(relay).catch(() => setFailed(true))}>
        Show a code
      </Button>
    );

  const { host, got } = phone;
  const guest = host.view().find((g) => g.here);
  const peer = host.only;
  const link = sendLink(host.link, window.location.origin);
  const waking = host.line !== "open";

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <section className={panel}>
        {guest ? (
          <div className="flex flex-col items-center py-8 text-center">
            <span className="grid size-14 place-items-center rounded-xl bg-accent/12 text-accent">
              <MonitorSmartphone size={28} aria-hidden />
            </span>
            <h2 className="mt-4 text-md font-semibold text-ink">Your phone is connected</h2>
            <p className="mt-1 text-xs text-ink-2">{guest.way === "direct" ? "Same Wi-Fi, so files go straight across." : "Not on the same Wi-Fi, so files are encrypted and passed through the relay. Slower, up to 50 MB each."}</p>
          </div>
        ) : (
          <div className="text-center">
            <Qr text={link} label="Code to scan with your phone" className="mx-auto aspect-square w-full max-w-[260px] rounded-lg bg-white" />
            <h2 className="mt-4 text-md font-semibold text-ink">Point your phone&apos;s camera here</h2>
            <p role="status" className="mt-1 text-xs text-ink-2">
              {waking ? "Getting ready. The first time can take a minute…" : "Open the link it shows, then choose files. No app or account needed."}
            </p>
            <LinkNote className="mt-3 justify-center text-left">This code stops working when you press Stop, or close or reload Crate.</LinkNote>
            {handheld ? <p className="mt-3 text-xs text-ink-2">You&apos;re on a phone now. Open this page on your computer, then scan its code with this phone.</p> : null}
          </div>
        )}
        <Button variant="ghost" size="sm" className="mt-3 w-full" onClick={stopPhone}>
          {guest ? "Disconnect" : "Stop"}
        </Button>
      </section>

      <div className="space-y-4">
        <section className={panel} aria-label="From your phone">
          <h2 className="text-sm font-semibold text-ink">From your phone</h2>
          {guest?.arriving.length || got.length ? (
            <ul className="mt-2 divide-y divide-line-subtle">
              {guest?.arriving.map((f) => (
                <li key={`in-${f.id}`} className="py-2.5">
                  <div className="flex items-center gap-3">
                    <Loader2 size={15} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" />
                    <NameText name={f.name} className="flex-1 text-sm text-ink" />
                    <span className="text-xs tabular-nums text-ink-2">{formatBytes(f.size)}</span>
                  </div>
                  <Bar part={f.size ? f.got / f.size : 1} label={`Receiving ${f.name}`} />
                </li>
              ))}
              {got.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-2">
                  <Check size={15} aria-hidden className="shrink-0 text-ok" />
                  <NameText name={f.name} className="flex-1 text-sm text-ink" />
                  <span className="text-xs text-ink-2">{formatBytes(f.size)}</span>
                  <Button size="sm" onClick={() => navigate(fileHref(f.id))}>
                    Open
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-ink-2">Files you send show here, and are kept in a folder called “From phone”.</p>
          )}
        </section>

        {guest && peer ? (
          <section className={panel} aria-label="To your phone">
            <h2 className="text-sm font-semibold text-ink">To your phone</h2>
            <p className="mt-1 text-sm text-ink-2">They show on the phone&apos;s page, with a Save button.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button icon={<Library size={14} aria-hidden />} onClick={() => setPicking(true)}>
                From library
              </Button>
              <Button icon={<FolderOpen size={14} aria-hidden />} onClick={() => input.current?.click()}>
                From this computer
              </Button>
              <input
                ref={input}
                type="file"
                multiple
                hidden
                data-testid="to-phone"
                onChange={(e) => {
                  peer.add([...(e.currentTarget.files ?? [])]);
                  e.currentTarget.value = "";
                }}
              />
            </div>
            {peer.sending.length ? (
              <ul className="mt-2 divide-y divide-line-subtle">
                {peer.sending.map((f) => (
                  <Row key={f.id} f={f} waiting={false} onRetry={() => peer.retry(f.id)} />
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
      </div>

      {picking && peer ? (
        <PickFiles
          title="Send to your phone"
          many
          action="Send"
          onClose={() => setPicking(false)}
          onPick={(files) =>
            void Promise.all(files.map(async (f) => ({ f, blob: await getBytes(f) }))).then((list) => {
              const found = list.flatMap(({ f, blob }) => (blob ? [new File([blob], f.name, { type: blob.type })] : []));
              if (found.length < list.length) toast.show({ message: "Some files' contents are missing, so they weren't sent.", tone: "danger" });
              peer.add(found);
            })
          }
        />
      ) : null}
    </div>
  );
}
