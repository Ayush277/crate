"use client";

import { Button, cx, EmptyState, TextField, NameText } from "@crate/ui";
import { Check, Radio, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { normaliseRelay } from "@/lib/live/keys";
import { defaultRelay, reachRelay, relayOrDefault } from "@/lib/live/default-relay";
import { roleLabel, useLiveFiles } from "@/lib/live/rooms";
import { fileHref } from "@/lib/places";
import { COLOURS } from "@/lib/live/colours";


/** Single files edited together, and how you appear to others. People join with links. */
export function LiveFiles() {
  const t = useT();
  const { profile } = useAccount();
  const { prefs, setPrefs, navigate } = useShell();
  const { snapshot } = useLibrary();
  const ui = useLibraryUI();
  const rooms = useLiveFiles();
  const [openedAt] = useState(() => Date.now());
  const [typedRelay, setRelay] = useState<string | null>(null);
  const relay = typedRelay ?? relayOrDefault(prefs.relayUrl);
  const [check, setCheck] = useState<null | "checking" | "ok" | "bad" | "invalid">(null);

  const saveRelay = async () => {
    const url = normaliseRelay(relay);
    if (!url) return setCheck("invalid");
    setCheck("checking");
    const ok = await reachRelay(url);
    setCheck(ok ? "ok" : "bad");
    if (ok) {
      setRelay(url);
      setPrefs({ relayUrl: url });
    }
  };

  return (
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="live-files">
          <h3 id="live-files" className="mb-3 text-md font-semibold text-ink">
            Live files
          </h3>
          {rooms.length === 0 ? (
            <EmptyState
              icon={<Users size={18} aria-hidden />}
              title="Nothing shared live yet"
              actions={
                <Button size="sm" onClick={() => navigate("/app/library/")}>
                  {t("Go to Files")}
                </Button>
              }
            >
              Open a Crate document, Markdown or text file and choose Live, or right-click it and choose Collaborate live.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle bg-surface">
              {rooms.map((r) => {
                const file = snapshot.files.find((f) => f.id === r.fileId && f.trashedAt === null);
                let host = r.relay;
                try {
                  host = new URL(r.relay).host;
                } catch {
                  /* shown as typed */
                }
                return (
                  <li key={r.room} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <Radio size={16} aria-hidden className="text-accent" />
                    <div className="min-w-0 flex-1">
                      {file ? (
                        <Link href={fileHref(file.id)} className="block text-sm font-medium text-ink hover:underline">
                          <NameText name={file.name} />
                        </Link>
                      ) : (
                        <span className="text-sm font-medium text-ink-2">{r.name} (no longer in your library)</span>
                      )}
                      <div className="text-xs text-ink-3">
                        {roleLabel[r.role]} · {r.via ? "Edit link" : `relay ${host}`} · since {new Date(r.since).toLocaleDateString()}
                        {r.expires ? (
                          <span className="font-medium text-danger">
                            {" · "}
                            {r.expires < openedAt ? "link ended, nobody can edit with it" : `nobody can edit with the link after ${new Date(r.expires).toLocaleDateString(undefined, { dateStyle: "medium" })}`}
                          </span>
                        ) : r.via ? null : (
                          <span className="font-medium text-danger"> · works only while the owner has it open</span>
                        )}
                      </div>
                    </div>
                    {file ? (
                      <Button size="sm" variant="ghost" onClick={() => (r.via ? ui.openShare(file) : ui.openLive(file))}>
                        {r.role === "owner" ? "Links and sharing" : "Links"}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-6 space-y-2 text-xs text-ink-2">
            <p className="font-medium text-ink">How it works</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>A live file can be joined while its owner has it open. For changes at any time, send an Edit link from Share instead.</li>
              <li>Starting live editing gives you an edit link and a view link. The relay refuses changes from a view link: they aren&apos;t signed with the file&apos;s edit key.</li>
              <li>The keys sit after the # in the link, which browsers never send to a server, so the relay passes on only encrypted data.</li>
              <li>Everyone keeps their own copy in their library. Offline edits are kept and merge when you reconnect, without conflicts.</li>
              <li>Live editing covers Crate and Word documents, spreadsheets, PDFs (the marks on them), Markdown, text and code.</li>
              <li>Anyone holding a link can join, and links can&apos;t be narrowed to one person. Stopping sharing ends every link; copies people already have stay with them.</li>
            </ul>
          </div>
        </section>

        <aside className="space-y-6">
          <section aria-labelledby="you" className="space-y-3">
            <h3 id="you" className="text-md font-semibold text-ink">
              You
            </h3>
            <TextField label="Your name" hint={prefs.liveName.trim() || profile?.display_name.trim() ? "Shown to others beside your cursor." : "Shown to others beside your cursor. Until you add it, they see “Guest”."} value={prefs.liveName} maxLength={60} placeholder={profile?.display_name.trim() || "Add your name"} onChange={(e) => setPrefs({ liveName: e.target.value })} onBlur={(e) => setPrefs({ liveName: e.target.value.trim() })} />
            <div>
              <div className="mb-1.5 text-sm font-medium text-ink">Your colour</div>
              <div role="radiogroup" aria-label="Your colour" className="flex flex-wrap gap-2">
                {COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={prefs.liveColor === c}
                    aria-label={c}
                    onClick={() => setPrefs({ liveColor: c })}
                    className={cx("flex size-7 items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-surface focus-visible:shadow-focus", prefs.liveColor === c && "ring-2 ring-ink")}
                    style={{ background: c }}
                  >
                    {prefs.liveColor === c ? <Check size={14} aria-hidden className="text-white" /> : null}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section aria-labelledby="relay" className="space-y-3">
            <h3 id="relay" className="text-md font-semibold text-ink">
              Relay
            </h3>
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void saveRelay();
              }}
            >
              <TextField
                label="Relay address"
                hint="Used for files you start sharing. People you invite don't need to set it: it's in the link."
                value={relay}
                spellCheck={false}
                placeholder="wss://relay.example.com"
                onChange={(e) => {
                  setRelay(e.target.value);
                  setCheck(null);
                }}
                error={check === "invalid" ? "Use wss://… (or ws://localhost for a relay on this computer)." : check === "bad" ? "The relay didn't answer." : null}
              />
              <div className="flex items-center gap-3">
                <Button size="sm" type="submit" disabled={check === "checking"}>
                  {check === "checking" ? "Checking…" : "Check and save"}
                </Button>
                {check === "ok" ? (
                  <span role="status" className="text-xs text-ok">
                    Connected and saved
                  </span>
                ) : null}
              </div>
            </form>
            <div className="space-y-1.5 text-xs text-ink-2">
              {defaultRelay ? (
                <p>
                  Crate&apos;s shared relay is filled in for you. It runs on a free plan, so after a quiet spell the first connection can take up to a minute. It can&apos;t read your files. To use your own instead, run this in the Crate folder and use ws://localhost:8787, or host it and use its wss:// address:
                </p>
              ) : (
                <p>Crate doesn&apos;t run a relay for you yet. To try it on this computer, run this in the Crate folder, then use ws://localhost:8787:</p>
              )}
              <pre className="rounded-sm bg-sunken px-2 py-1.5 font-mono text-2xs text-ink">npm run relay</pre>
              <p>For a team, run the same relay on any host that supports Node and WebSockets and use its wss:// address. It needs no database; set RELAY_DATA to a folder to keep files across restarts.</p>
            </div>
          </section>
        </aside>
      </div>
  );
}
