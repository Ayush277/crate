import { ConnectClaude } from "@/components/ai/connect-ai";
import { GUEST_TABS, GUEST_UPLOADS } from "@/lib/account/guest";

/** Who can use what today. Paid plans aren't on sale, so nothing is kept back from a free account. */
const WHO = [
  { who: "No account", gets: `${GUEST_TABS} tabs and ${GUEST_UPLOADS} files, to read only`, ai: "None" },
  { who: "Free account", gets: "Everything in Crate", ai: "Their own" },
  { who: "Admin (you)", gets: "Everything, every extra turned on, and feedback to hide or delete", ai: "Your own" },
] as const;

/** Only admins see this: what their account opens, and what everyone else gets. */
export function AdminAccess() {
  return (
    <>
      <p className="mb-3 max-w-[68ch] text-sm text-ink-2">Everything in Crate is open to you, with nothing locked. You can&apos;t see anyone&apos;s files: they stay on each person&apos;s own device.</p>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-ink-3">
          <tr>
            <th className="pb-2 pr-4 font-medium">Who</th>
            <th className="pb-2 pr-4 font-medium">What they can use</th>
            <th className="pb-2 font-medium">AI</th>
          </tr>
        </thead>
        <tbody>
          {WHO.map((r) => (
            <tr key={r.who} className="border-t border-line-subtle align-top">
              <th scope="row" className="py-2.5 pr-4 font-medium text-ink">
                {r.who}
              </th>
              <td className="py-2.5 pr-4 text-ink-2">{r.gets}</td>
              <td className="py-2.5 text-ink-2">{r.ai}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mb-1 mt-6 text-sm font-semibold text-ink">Claude, for you only</h3>
      <p className="mb-3 max-w-[68ch] text-sm text-ink-2">
        Your key stays in this browser, so nobody else&apos;s Crate can use it. A claude.ai login can&apos;t be used inside other apps, but Claude Max, Ultra and Team plans include monthly credit for a key: claim it on claude.ai, under Settings, Billing.
      </p>
      <div className="max-w-[560px]">
        <ConnectClaude />
      </div>
    </>
  );
}
