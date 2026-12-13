import { describe, expect, it } from "vitest";
import { isMeetingFile, meetingFileName, meetingMarkdown, stamp, structurePrompt } from "./meetings";

const start = new Date(2026, 11, 13, 14, 5).getTime();
const m = { title: "Weekly: sync/review", platform: "Google Meet" as const, attendees: "Asha, Ben", startedAt: start, endedAt: start + 30 * 60_000, notes: "Ship Friday", transcript: [{ t: 64_000, text: "We agreed to ship Friday" }] };

describe("meeting notes", () => {
  it("names files consistently and recognises them", () => {
    expect(meetingFileName(m.title, start)).toBe("Weekly sync review — 2026-12-13 — 14-05.md");
    expect(isMeetingFile("Weekly sync review — 2026-12-13 — 14-05.md")).toBe(true);
    expect(stamp(64_000)).toBe("01:04");
    expect(stamp(3_725_000)).toBe("1:02:05");
  });
  it("writes metadata, labels AI and transcript content", () => {
    const md = meetingMarkdown(m, "## Summary\nShipping Friday.", true);
    expect(md).toContain('platform: "Google Meet"');
    expect(md).toContain("end: 14:35");
    expect(md).toContain("Structured by AI");
    expect(md).toContain("- `01:04` We agreed to ship Friday");
    expect(meetingMarkdown(m, "", false)).not.toContain("Transcript");
    expect(structurePrompt(m)).toContain("[01:04] We agreed to ship Friday");
  });
});
