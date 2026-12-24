import { addDays } from "@/lib/planner/model";

const plain = (day: string) => day.replace(/-/g, "");
const escape = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** Lines may be 75 bytes long at most; a longer one carries on after a space. */
function fold(line: string): string {
  const out: string[] = [];
  let now = "";
  let bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > 73) {
      out.push(now);
      now = " ";
      bytes = 1;
    }
    now += ch;
    bytes += n;
  }
  return [...out, now].join("\r\n");
}

/** A calendar file: each date as an all-day event, with an alert at nine the morning before. */
export function calendarFile(list: { key: string; day: string; title: string; note: string }[], now = new Date()): Blob {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Crate//Important dates//EN",
    ...list.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.key.replace(/[^\w-]/g, "-")}@crate`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${plain(e.day)}`,
      `DTEND;VALUE=DATE:${plain(addDays(e.day, 1))}`,
      `SUMMARY:${escape(e.title)}`,
      `DESCRIPTION:${escape(e.note)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escape(e.title)}`,
      "TRIGGER:-PT15H",
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return new Blob([lines.map(fold).join("\r\n"), "\r\n"], { type: "text/calendar" });
}
