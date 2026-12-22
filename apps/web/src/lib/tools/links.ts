/** Links saved to read later, kept as a Markdown to-do list that reads well anywhere. */
export interface SavedLink {
  url: string;
  title: string;
  note: string;
  day: string;
  done: boolean;
  line: number;
}

export const LINKS_HEAD = "# Saved links\n\n";
const LINE = /^\s*[-*]\s+\[([ xX])\]\s+\[((?:\\.|[^\]\\])*)\]\(<?([^)>\s]+)>?\)(?:\s+—\s*(.*))?$/;

/** A web address typed or pasted, made whole. Null if it isn't one. */
export function toUrl(s: string): string | null {
  const t = s.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]*\.[^/]*:\d/.test(t) ? t : `https://${t}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
}

/** A readable stand-in for a title: Crate doesn't fetch the page, so it only has the address. */
export function titleOf(url: string): string {
  const u = new URL(url);
  const last = decodeURIComponentSafe(u.pathname.split("/").filter(Boolean).at(-1) ?? "").replace(/\.\w{2,5}$/, "").replace(/[-_+]+/g, " ").trim();
  const host = u.hostname.replace(/^www\./, "");
  return /[a-z]{3}/i.test(last) && last.length > 4 ? `${last[0]!.toUpperCase()}${last.slice(1)} (${host})` : host;
}
function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function readLinks(text: string): SavedLink[] {
  return text.split("\n").flatMap((l, line) => {
    const m = LINE.exec(l);
    if (!m || !toUrl(m[3]!)) return [];
    const rest = (m[4] ?? "").trim();
    const day = /(?:^|· )(\d{4}-\d{2}-\d{2})$/.exec(rest)?.[1] ?? "";
    return [{ url: m[3]!, title: m[2]!.replace(/\\(.)/g, "$1"), note: (day ? rest.slice(0, -day.length).replace(/ · $/, "") : rest).trim(), day, done: m[1] !== " ", line }];
  });
}

const inMarkdown = (url: string) => url.replace(/\(/g, "%28").replace(/\)/g, "%29");
const write = (l: Omit<SavedLink, "line">) => `- [${l.done ? "x" : " "}] [${l.title.replace(/\s+/g, " ").replace(/[[\]\\]/g, "\\$&")}](${inMarkdown(l.url)}) — ${[l.note.replace(/\s+/g, " ").trim(), l.day].filter(Boolean).join(" · ")}`;

/** Newest first. A link already on the list moves to the top and is marked unread again. */
export function addLink(text: string, link: Omit<SavedLink, "line" | "done">): string {
  const clean = text.trim() ? text : LINKS_HEAD;
  const same = readLinks(clean).filter((l) => l.url === inMarkdown(link.url)).map((l) => l.line);
  const lines = clean.split("\n").filter((_, i) => !same.includes(i));
  const first = lines.findIndex((l) => LINE.test(l));
  const at = first >= 0 ? first : lines.findLastIndex((l) => l.trim()) + 1;
  if (first < 0 && at > 0 && lines[at - 1]!.startsWith("#")) lines.splice(at, lines.length - at, "", write({ ...link, done: false }));
  else lines.splice(at, 0, write({ ...link, done: false }));
  return `${lines.join("\n").replace(/\s*$/, "")}\n`;
}

/** Ticks, unticks or (with null) takes out one link. */
export function setLink(text: string, link: SavedLink, done: boolean | null): string {
  const lines = text.split("\n");
  const now = readLinks(text).find((l) => l.line === link.line && l.url === link.url) ?? readLinks(text).find((l) => l.url === link.url);
  if (!now) throw new Error("The list changed since it was shown. Try again.");
  if (done === null) lines.splice(now.line, 1);
  else lines[now.line] = lines[now.line]!.replace(/\[[ xX]\]/, done ? "[x]" : "[ ]");
  return lines.join("\n");
}
