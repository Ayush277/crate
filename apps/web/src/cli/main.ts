import "./dom";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
// @ts-expect-error It comes without types, and is only handed over whole.
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { Library } from "./library";
import { serve } from "./mcp";
import { read, search } from "./tools";

declare global {
  const __VERSION__: string;
}
// PDF.js finds its worker here instead of loading it from the website.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
// Its remarks would otherwise land among the answers.
Object.assign(console, { log: () => undefined, info: () => undefined, warn: () => undefined });

const HELP = `crate: your Crate files, from the Terminal

  crate search <words>       Files with these words in their name or inside them
  crate list                 The newest files
  crate read <file> [words]  The text of a file, by name or id. With words, the parts about them
  crate open <path>          Open a file from this Mac in Crate
  crate add <path> …         The same, for one or more files
  crate mcp                  For Claude Code and Codex. They start this themselves

Trash, Archived, locked files and anything tagged “private” are left out.`;

const out = (s: string) => void process.stdout.write(`${s}\n`);
const lib = (() => {
  let l: Library | null = null;
  return () => (l ??= new Library());
})();

async function run([cmd = "help", ...rest]: string[]): Promise<void> {
  switch (cmd) {
    case "mcp":
      return serve(lib);
    case "list":
    case "search": {
      const { found, unread } = await search(lib(), cmd === "list" ? "" : rest.join(" "), 25);
      if (!found.length) out("Nothing found.");
      for (const f of found) {
        out(`${f.name}  (${f.folder}, ${f.changed})\n  ${f.id}`);
        for (const h of f.hits ?? []) out(`  ${h.page ? `p${h.page}: ` : ""}${h.text}`);
      }
      if (unread) out(`\n${unread} files couldn't be looked into this time.`);
      return;
    }
    case "read":
      if (!rest[0]) throw new Error("Which file? For example: crate read “Rent agreement.pdf”");
      return out(await read(lib(), rest[0], rest.slice(1).join(" "), 200_000));
    case "open":
    case "add": {
      const paths = rest.map((p) => resolve(p));
      if (!paths.length) throw new Error(`Which file? For example: crate ${cmd} ~/Downloads/bill.pdf`);
      for (const p of paths) if (!existsSync(p)) throw new Error(`There's no file at ${p}`);
      // Crate itself takes them in, the same way as a double-click in Finder.
      execFileSync("/usr/bin/open", ["-b", "io.github.ayush277.crate", ...paths]);
      return out(`Opening ${paths.length === 1 ? "it" : `${paths.length} files`} in Crate.`);
    }
    case "--version":
      return out(__VERSION__);
    default:
      return out(HELP);
  }
}

run(process.argv.slice(2)).catch((e: unknown) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 1;
});
