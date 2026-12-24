"use client";

import { recognitionCtor, setVoiceLang, voiceLang, VOICE_LANGS } from "@/lib/voice";
import { Button, Segmented, TextField, useToast } from "@crate/ui";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useShell } from "@/components/shell/shell-context";
import { useTextIndex } from "@/components/search/text-index";
import { toolHref } from "@/lib/tools/list";
import { chat, getClaudeKey, providerLabel, setClaudeKey } from "@/lib/ai/ai";

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div data-setting={label} className="flex flex-col gap-2 border-b border-line-subtle py-4 first:pt-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        {hint ? <div className="mt-0.5 max-w-[52ch] text-xs text-ink-2">{hint}</div> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const onOff = (v: boolean) => (v ? "on" : "off");

export function SearchAndAi() {
  const { prefs, setPrefs } = useShell();
  const index = useTextIndex();
  const toast = useToast();
  const [key, setKey] = useState(getClaudeKey);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const s = index.status;

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const reply = await chat(prefs, "Reply with the single word OK.", [{ role: "user", content: "Are you there?" }], () => {});
      setTest({ ok: true, text: `Connected to ${providerLabel(prefs)}. It replied: “${reply.trim().slice(0, 60)}”` });
    } catch (e) {
      setTest({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-10">
      <section aria-label="Search inside files">
        <h3 className="mb-4 text-md font-semibold text-ink">Search inside files</h3>
        <Row label="Read text inside files" hint="Crate reads the words in your PDFs, Word files, sheets, slides and notes on this device, so ⌘K and Library search find files by what they say. Nothing is uploaded.">
          <Segmented<"on" | "off">
            label="Read text inside files"
            value={onOff(prefs.readText)}
            onValueChange={(v) => setPrefs({ readText: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
        <Row label="Read scanned pages and pictures" hint="Uses OCR (Tesseract, built into Crate) for PDF pages without text and for photos of receipts or notes. Slower: a few seconds a page, up to 30 pages per PDF. English only for now.">
          <Segmented<"on" | "off">
            label="Read scanned pages and pictures"
            value={onOff(prefs.ocr)}
            onValueChange={(v) => setPrefs({ ocr: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
        <Row label="Name new files by what's inside" hint="A file you add as 94856.xlsx or document (3).pdf gets a name from the words in it, such as Shortlisted candidates. Names that already say something are left alone, and there's an Undo. Needs the text inside files to be read.">
          <Segmented<"on" | "off">
            label="Name new files by what's inside"
            value={onOff(prefs.autoName)}
            onValueChange={(v) => setPrefs({ autoName: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
        <Row label="Sort new files into folders" hint={<>A file you add to the top of your library goes into the folder it belongs in, such as Bills and receipts or College. There&apos;s an Undo. Choose the folders and add your own rules in <Link href={toolHref("sort")} className="font-medium text-accent hover:underline">Sort into folders</Link>.</>}>
          <Segmented<"on" | "off">
            label="Sort new files into folders"
            value={onOff(prefs.autoSort)}
            onValueChange={(v) => setPrefs({ autoSort: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
        <Row label="Look for dates in files" hint={<>Finds due dates, last dates and expiry dates in your files, shows them on Home and says when one is close. See them all in <Link href={toolHref("dates")} className="font-medium text-accent hover:underline">Important dates</Link>. Needs the text inside files to be read.</>}>
          <Segmented<"on" | "off">
            label="Look for dates in files"
            value={onOff(prefs.fileDates)}
            onValueChange={(v) => setPrefs({ fileDates: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
        <div className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm" role="status">
          <span className="flex items-center gap-2 text-ink-2">
            {s.current ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : null}
            {prefs.readText
              ? `${s.ready} of ${s.total} files read${s.ocrPages ? ` · ${s.ocrPages} scanned ${s.ocrPages === 1 ? "page" : "pages"} read with OCR` : ""}${s.failed ? ` · ${s.failed} couldn't be read` : ""}${s.current ? ` · reading ${s.current}` : ""}`
              : "Off: search looks at file names only."}
          </span>
          <Button
            size="sm"
            disabled={!prefs.readText}
            onClick={() => {
              void index.rebuild().then(() => toast.show({ message: "Reading every file again." }));
            }}
          >
            Read all files again
          </Button>
        </div>
      </section>

      <section aria-label="AI">
        <h3 className="mb-1 text-md font-semibold text-ink">AI for Ask and Extract</h3>
        <p className="mb-4 max-w-[64ch] text-xs text-ink-2">
          Crate has no AI service of its own and charges nothing for this. Choose one: Claude with your own Anthropic API key (Anthropic bills you), or a model running on this computer with Ollama (free, nothing leaves the device). When you ask, Crate sends your question and the passages it shows you under it; when you extract, it sends the text of the files you picked. Its button in Name by what's inside sends those files' names and first words.
        </p>
        <Row label="AI">
          <Segmented<"none" | "claude" | "ollama">
            label="AI"
            value={prefs.aiProvider}
            onValueChange={(aiProvider) => {
              setPrefs({ aiProvider });
              setTest(null);
            }}
            options={[
              { value: "none", label: "None" },
              { value: "claude", label: "Claude" },
              { value: "ollama", label: "Ollama" },
            ]}
          />
        </Row>
        {prefs.aiProvider === "claude" ? (
          <>
            <Row
              label="Anthropic API key"
              hint={
                <>
                  Create one at platform.claude.com under API keys. It is kept in this browser only and sent only to api.anthropic.com. Anyone using this browser profile can use it, so remove it on shared computers.
                </>
              }
            >
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setClaudeKey(key);
                  setTest(null);
                  toast.show({ message: key.trim() ? "API key saved in this browser." : "API key removed." });
                }}
              >
                <TextField label="Anthropic API key" hideLabel type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} className="w-64" />
                <Button size="sm" type="submit">
                  Save
                </Button>
              </form>
            </Row>
            <Row label="Model" hint="Claude Opus 5.5 by default. Any model id your key can use works here.">
              <TextField label="Claude model" hideLabel defaultValue={prefs.claudeModel} spellCheck={false} onBlur={(e) => e.target.value.trim() && setPrefs({ claudeModel: e.target.value.trim() })} className="w-64" />
            </Row>
          </>
        ) : null}
        {prefs.aiProvider === "ollama" ? (
          <>
            <Row
              label="Model"
              hint={
                <>
                  Install Ollama from ollama.com, then run <code className="rounded-xs bg-sunken px-1">ollama pull {prefs.ollamaModel}</code>. The Mac app can reach it as it is; for the website, start Ollama with OLLAMA_ORIGINS set to this site&apos;s address.
                </>
              }
            >
              <TextField label="Ollama model" hideLabel defaultValue={prefs.ollamaModel} spellCheck={false} onBlur={(e) => e.target.value.trim() && setPrefs({ ollamaModel: e.target.value.trim() })} className="w-64" />
            </Row>
            <Row label="Address" hint="Where Ollama listens on this computer.">
              <TextField
                label="Ollama address"
                hideLabel
                defaultValue={prefs.ollamaUrl}
                spellCheck={false}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(v)) setPrefs({ ollamaUrl: v.replace(/\/$/, "") });
                  else toast.show({ message: "Use an address on this computer, like http://localhost:11434." });
                }}
                className="w-64"
              />
            </Row>
          </>
        ) : null}
        {prefs.aiProvider !== "none" ? (
          <div className="flex flex-wrap items-center gap-3 py-4">
            <Button size="sm" onClick={() => void runTest()} disabled={testing} icon={testing ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : undefined}>
              Test connection
            </Button>
            {test ? (
              <p role="status" className={test.ok ? "text-xs text-ink-2" : "text-xs text-warn"}>
                {test.text}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
      <VoiceSettings />
    </div>
  );
}

function VoiceSettings() {
  const [lang, setLang] = useState(voiceLang);
  const supported = useSyncExternalStore(
    () => () => {},
    () => recognitionCtor() !== null,
    () => true,
  );
  return (
    <section aria-label="Voice typing">
      <h3 className="mb-4 text-md font-semibold text-ink">Voice typing</h3>
      <Row
        label="Language"
        hint={
          <>
            Used by every microphone button (Ask, documents, notes, comments, the planner and meeting notes). It listens only while the button is red. {supported ? "Your browser does the recognition: Chrome and Edge send the audio to their speech service, Safari to Apple's. Crate never keeps audio." : "This browser doesn't offer speech recognition; use Chrome, Edge or Safari."}
          </>
        }
      >
        <select
          aria-label="Voice typing language"
          value={lang}
          onChange={(e) => (setVoiceLang(e.target.value), setLang(e.target.value))}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink outline-none focus-visible:shadow-focus"
        >
          {VOICE_LANGS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </Row>
    </section>
  );
}
