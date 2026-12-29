"use client";

import { Button, Segmented, useToast } from "@crate/ui";
import { Copy } from "lucide-react";
import { useState } from "react";
import { useOnDesktop } from "@/lib/desktop/native";
import { SITE_URL } from "@/lib/share";

const GET = `mkdir -p ~/.crate && curl -fsSL ${SITE_URL}/vendor/crate.mjs -o ~/.crate/crate.mjs`;
const APPS = {
  claude: { label: "Claude Code", line: `${GET} && claude mcp add --scope user crate -- node ~/.crate/crate.mjs mcp`, after: "Then ask it something like “Find the rent agreement in Crate and tell me the notice period.”" },
  codex: { label: "Codex", line: `${GET} && codex mcp add crate -- node ~/.crate/crate.mjs mcp`, after: "Then ask it something like “Look through my Crate files for unpaid bills.”" },
  terminal: { label: "Terminal", line: `${GET} && echo 'alias crate="node ~/.crate/crate.mjs"' >> ~/.zshrc && source ~/.zshrc`, after: "Then type crate search rent, crate read “Rent agreement.pdf” or crate add bill.pdf." },
} as const;
type App = keyof typeof APPS;

/** How Claude Code, Codex and the Terminal reach the Mac app's files (src/cli). */
export function OtherApps() {
  const [app, setApp] = useState<App>("claude");
  const toast = useToast();
  const mac = useOnDesktop();
  const { line, after, label } = APPS[app];
  return (
    <section aria-label="Claude Code and Codex">
      <h3 className="mb-1 text-md font-semibold text-ink">Claude Code and Codex</h3>
      <p className="mb-4 max-w-[64ch] text-xs text-ink-2">
        They can search and read the files in the Crate Mac app, and suggest changes. A suggestion waits on the file until you press Accept, and the old version is kept. They never see the Trash, Archived, locked files or anything you tag “private”.{mac ? "" : " Files kept only in this browser can't be reached this way."}
      </p>
      <div data-setting="Claude Code and Codex" className="max-w-[640px] space-y-3">
        <Segmented<App> label="Which app" value={app} onValueChange={setApp} options={(Object.keys(APPS) as App[]).map((k) => ({ value: k, label: APPS[k].label }))} />
        <p className="text-sm text-ink">Paste this line in Terminal, once:</p>
        <div className="flex items-start gap-2 rounded-lg bg-sunken p-3">
          <code className="min-w-0 flex-1 select-all whitespace-pre-wrap font-mono text-xs leading-relaxed text-ink [overflow-wrap:anywhere]">{line}</code>
          <Button
            size="sm"
            icon={<Copy size={13} aria-hidden />}
            onClick={() =>
              void navigator.clipboard.writeText(line).then(
                () => toast.show({ message: `Copied. Paste it in Terminal${app === "terminal" ? "" : `, then open ${label}`}.` }),
                () => toast.show({ message: "It couldn't be copied. Select the line instead.", tone: "danger" }),
              )
            }
          >
            Copy
          </Button>
        </div>
        <p className="text-xs text-ink-2">
          {after} It needs Node 22.13 or newer. {app === "terminal" ? "Nothing leaves this Mac." : `What ${label} reads goes to the company behind it, the same as anything else you show it.`}
        </p>
      </div>
    </section>
  );
}
