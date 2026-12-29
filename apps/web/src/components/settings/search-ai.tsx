"use client";

import { recognitionCtor, setVoiceLang, voiceLang, VOICE_LANGS } from "@/lib/voice";
import { canOwnVoice, getOwnVoice, NO_OWN_VOICE, OWN_VOICE_MB, ownVoice, removeOwnVoice, watchOwnVoice } from "@/lib/voice-own";
import { Button, Segmented, TextField, useToast } from "@crate/ui";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useShell } from "@/components/shell/shell-context";
import { useTextIndex } from "@/components/search/text-index";
import { onDesktop } from "@/lib/desktop/native";
import { toolHref } from "@/lib/tools/list";
import { OtherApps } from "./other-apps";
import { AiChoices } from "@/components/ai/connect-ai";
import { chat, providerLabel } from "@/lib/ai/ai";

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
        <h3 className="mb-1 text-md font-semibold text-ink">AI</h3>
        <p className="mb-4 max-w-[64ch] text-xs text-ink-2">Crate has no AI of its own and charges nothing for this. Connect a free one, use your own key, or run one on this computer. Your files are sent only when you ask something about them, and only the parts that are needed.</p>
        <Row label="Choose your AI" hint={prefs.aiProvider === "none" ? "Off. Nothing is sent anywhere." : `On, using ${providerLabel(prefs)}.`}>
          {prefs.aiProvider === "none" ? null : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void runTest()} disabled={testing} icon={testing ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : undefined}>
                Test it
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPrefs({ aiProvider: "none" });
                  setTest(null);
                }}
              >
                Turn off
              </Button>
            </div>
          )}
        </Row>
        {test ? (
          <p role="status" className={`py-3 text-xs ${test.ok ? "text-ink-2" : "text-warn"}`}>
            {test.text}
          </p>
        ) : null}
        <div className="max-w-[560px] pt-4">
          <AiChoices onReady={() => setTest(null)} />
        </div>
        {prefs.aiProvider === "ollama" ? (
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
        ) : null}
      </section>
      <OtherApps />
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
  const own = useSyncExternalStore(watchOwnVoice, ownVoice, () => NO_OWN_VOICE);
  const canOwn = useSyncExternalStore(() => () => {}, () => canOwnVoice() && !onDesktop(), () => false);
  const toast = useToast();
  return (
    <section aria-label="Voice typing">
      <h3 className="mb-4 text-md font-semibold text-ink">Voice typing</h3>
      <Row
        label="Language"
        hint={
          <>
            Used by every microphone button (Ask, documents, notes, comments, the planner and meeting notes). It listens only while the button is red. {own.at === "ready" ? "Your words are made out on this device, and the sound never leaves it." : supported ? "Your browser does the recognition: Chrome and Edge send the audio to their speech service, Safari to Apple's. Crate never keeps audio." : "This browser has no speech service, so it needs the download below."}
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
      {canOwn ? (
        <Row label="Listen on this device" hint={`Works in every browser and without internet, and your voice never leaves this device. One free download, ${OWN_VOICE_MB} MB, from Hugging Face: OpenAI's Whisper.`}>
          <Button
            disabled={own.at === "loading"}
            onClick={() =>
              void (own.at === "ready" ? removeOwnVoice() : getOwnVoice()).catch(() => toast.show({ message: "The voice couldn't be downloaded. Check the internet and try again.", tone: "danger" }))
            }
          >
            {own.at === "ready" ? "Remove" : own.at === "loading" ? `Downloading, ${Math.round(own.part * 100)}%` : "Download"}
          </Button>
        </Row>
      ) : null}
    </section>
  );
}
