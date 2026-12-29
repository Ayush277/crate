"use client";

import { Button, cx, Dialog, inputClass, useToast } from "@crate/ui";
import { QrCode } from "lucide-react";
import { useState } from "react";
import { Qr } from "@/components/send/qr";
import { useShell } from "@/components/shell/shell-context";
import { Message } from "@/components/work/message";
import { describeError } from "@/lib/library/import";
import { moveTeam, put } from "@/lib/team/hub";
import { teamLink } from "@/lib/team/keys";
import { here, type Person } from "@/lib/team/model";
import { Face, isOwner, type TeamProps } from "./common";
import { useTeams } from "./use-teams";

export function TeamPeople(props: TeamProps & { onInvite: () => void }) {
  const { team, me, onInvite } = props;
  const { edit } = useTeams();
  const { prefs, setPrefs } = useShell();
  const toast = useToast();
  const owner = isOwner(props);
  const [out, setOut] = useState<Person | "link" | null>(null);
  const [busy, setBusy] = useState(false);
  const people = here(team.data);
  const change = (p: Person, x: Partial<Person>) => put(team.id, "people", p.id, { ...p, ...x });

  const move = async (without: string | null) => {
    setBusy(true);
    try {
      const room = await moveTeam(team.id, me, without);
      await edit(team.id, (t) => ({ ...t, room }));
      toast.show({ message: without ? "They're out of the team." : "The old link has stopped working. Send the new one." });
      if (!without) onInvite();
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
    setBusy(false);
    setOut(null);
  };

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Face person={p} online={team.online.has(p.id)} size={36} />
            <span className="min-w-40 flex-1">
              {p.id === me.id ? (
                <input defaultValue={p.name} key={p.name} maxLength={60} aria-label="Your name" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== prefs.liveName && setPrefs({ liveName: e.target.value.trim() })} className={cx(inputClass, "h-8 w-48 text-sm")} />
              ) : (
                <span className="block text-sm font-medium text-ink">{p.name}</span>
              )}
              <span className="mt-0.5 block text-xs text-ink-2">
                {p.id === team.data.owner ? "Owner" : "In the team"}
                {p.id === me.id ? ", you" : team.online.has(p.id) ? ", has Crate open" : ""}
              </span>
            </span>
            <input defaultValue={p.phone} key={`${p.id}:${p.phone}`} type="tel" maxLength={20} aria-label={`WhatsApp number of ${p.name}`} placeholder="WhatsApp number" onBlur={(e) => e.target.value.trim() !== p.phone && change(p, { phone: e.target.value.trim() })} className={cx(inputClass, "h-8 w-40 text-sm")} />
            {owner && p.id !== me.id ? (
              <Button size="sm" variant="ghost" onClick={() => setOut(p)}>
                Take out
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onInvite}>
          Invite someone
        </Button>
        {owner ? <Button onClick={() => setOut("link")}>Make a new invite link…</Button> : null}
      </div>
      <p className="max-w-[72ch] text-xs text-ink-3">There are no team accounts and no team server. What the team shares is sealed on each device with a key that&apos;s only in the invite link. Everyone keeps their own copy, and the relay that passes it on can&apos;t read it. So keep the link among yourselves: whoever has it can join.</p>
      {out ? (
        <Dialog
          open
          onOpenChange={(o) => !o && !busy && setOut(null)}
          title={out === "link" ? "Make a new invite link?" : `Take ${out.name} out?`}
          width={440}
          footer={
            <>
              <Button disabled={busy} onClick={() => setOut(null)}>
                Cancel
              </Button>
              <Button variant={out === "link" ? "primary" : "danger"} disabled={busy} onClick={() => void move(out === "link" ? null : out.id)}>
                {out === "link" ? "Make a new link" : "Take out"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">
            {out === "link" ? "The old link stops working. Everyone who is in the team stays in it." : "The team and its folders get new keys, so they see nothing new from now on. Files they already have stay with them. The invite link changes too."} Leave Crate open for a minute, so the others can follow.
          </p>
        </Dialog>
      ) : null}
    </div>
  );
}

export function InviteDialog({ team, onClose }: TeamProps & { onClose: () => void }) {
  const toast = useToast();
  const link = teamLink(location.origin, team.room, team.data.owner);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Invite to ${team.data.name}`} description="Send this only to the people you want in the team. Whoever has the link can join." width={480}>
      <Message
        text={`Join ${team.data.name} in Crate. Open this link and write your name:\n${link}`}
        onCopy={(t) => void navigator.clipboard.writeText(t).then(() => (toast.show({ message: "Invite copied." }), onClose()))}
        onSend={(t) => (window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, "_blank", "noopener,noreferrer"), onClose())}
      />
      <details className="mt-3 text-sm text-ink-2">
        <summary className="flex cursor-pointer items-center gap-1.5">
          <QrCode size={14} aria-hidden /> Show it as a code to scan
        </summary>
        <Qr text={link} label={`Code to join ${team.data.name}`} className="mx-auto mt-2 aspect-square w-full max-w-[260px] rounded-lg bg-white" />
      </details>
    </Dialog>
  );
}
