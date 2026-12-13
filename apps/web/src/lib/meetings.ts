/**
 * Meeting notes: a title, who was there, your own notes, and optionally a transcript of what your
 * microphone heard, turned into structured notes by your chosen AI and saved as Markdown. Capture
 * is always started by you, visible while on, and only uses your microphone; Crate can't see or
 * join Meet, Teams or Zoom calls in other tabs.
 */

export const MEETING_FOLDER_KEY = "crate.meetings.folder";
export const PLATFORMS = ["Google Meet", "Microsoft Teams", "Zoom", "In person", "Phone", "Other"] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface TranscriptLine {
  /** Milliseconds since capture started. */
  t: number;
  text: string;
}

export interface Meeting {
  title: string;
  platform: Platform;
  attendees: string;
  startedAt: number;
  endedAt: number | null;
  notes: string;
  transcript: TranscriptLine[];
}

const pad = (n: number) => String(n).padStart(2, "0");

export function stamp(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

/** “Weekly sync — 2026-12-13 — 14-30.md”: same meeting, same name, so reopening doesn't duplicate it. */
export function meetingFileName(title: string, startedAt: number): string {
  const d = new Date(startedAt);
  const clean = title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Meeting";
  return `${clean} — ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} — ${pad(d.getHours())}-${pad(d.getMinutes())}.md`;
}

export const isMeetingFile = (name: string) => / — \d{4}-\d{2}-\d{2} — \d{2}-\d{2}\.md$/.test(name);

export const transcriptText = (lines: readonly TranscriptLine[]) => lines.map((l) => `[${stamp(l.t)}] ${l.text}`).join("\n");

export const STRUCTURE_SYSTEM = `You turn meeting material into clear, accurate meeting notes in Markdown. Use only what is in the material: never invent names, owners, dates or decisions. Where an owner or deadline isn't stated, write "not stated". When a point comes from the transcript, add its timestamp in square brackets, like [12:04]. The transcript comes from one person's microphone and speech recognition, so it may be incomplete or contain mistakes; say so if something is unclear. Reply with only these sections, as level-2 headings, in this order: Summary, Key discussion points, Decisions, Action items (a checklist: "- [ ] Owner: task (deadline)"), Open questions. Leave a section with "None noted." if empty.`;

export function structurePrompt(m: Meeting): string {
  return [
    `Meeting: ${m.title || "Untitled"}`,
    `Platform: ${m.platform}`,
    m.attendees.trim() ? `Attendees: ${m.attendees.trim()}` : "",
    m.notes.trim() ? `My own notes:\n${m.notes.trim()}` : "",
    m.transcript.length ? `Transcript (from my microphone):\n${transcriptText(m.transcript).slice(-60_000)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const yaml = (v: string) => JSON.stringify(v);

/** The saved note: metadata first (date, times, platform), then the notes, then optional transcript. */
export function meetingMarkdown(m: Meeting, structured: string, includeTranscript: boolean): string {
  const d = new Date(m.startedAt);
  const time = (t: number) => `${pad(new Date(t).getHours())}:${pad(new Date(t).getMinutes())}`;
  const meta = [
    "---",
    `title: ${yaml(m.title || "Meeting")}`,
    `date: ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    `start: ${time(m.startedAt)}`,
    m.endedAt ? `end: ${time(m.endedAt)}` : "",
    `platform: ${yaml(m.platform)}`,
    m.attendees.trim() ? `attendees: ${yaml(m.attendees.trim())}` : "",
    `source: ${yaml(m.transcript.length ? (structured.trim() ? "my notes + microphone transcript, structured by AI" : "my notes + microphone transcript") : structured.trim() ? "my notes, structured by AI" : "my notes")}`,
    "---",
  ].filter(Boolean);
  const parts = [meta.join("\n"), `# ${m.title || "Meeting"}`];
  if (structured.trim()) parts.push(structured.trim(), "> Structured by AI from the notes and transcript below; check names, owners and dates.");
  if (m.notes.trim()) parts.push(`## My notes\n\n${m.notes.trim()}`);
  if (includeTranscript && m.transcript.length) parts.push(`## Transcript\n\n_From my microphone through speech recognition, so it may have mistakes and misses other people's audio._\n\n${m.transcript.map((l) => `- \`${stamp(l.t)}\` ${l.text}`).join("\n")}`);
  return `${parts.join("\n\n")}\n`;
}
