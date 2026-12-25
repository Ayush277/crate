/** What a search in the graph can look at. */
export interface Findable {
  name: string;
  /** "PDF", "Spreadsheet" and so on. */
  kind: string;
  /** The folders it's in, from the top: "College / Notes". */
  path: string;
  tags: readonly string[];
}

/**
 * Plain words look in the name. `tag:`, `folder:`, `kind:` and `name:` look in one place, quotes keep
 * words together, and a minus leaves files out: `folder:college -tag:done "unit 2"`.
 */
export function finder(query: string): ((f: Findable) => boolean) | null {
  const tests: ((f: Findable) => boolean)[] = [];
  for (const m of query.toLowerCase().matchAll(/(-?)(?:(tag|folder|path|kind|type|name|file):)?(?:"([^"]*)"|(\S+))/g)) {
    const [, minus, field] = m;
    const word = (m[3] ?? m[4] ?? "").replace(/^#/, "").trim();
    if (!word) continue;
    const has = (f: Findable) => {
      if (field === "tag") return f.tags.some((t) => t.toLowerCase().includes(word));
      if (field === "folder" || field === "path") return f.path.toLowerCase().includes(word);
      const ext = f.name.toLowerCase().split(".").pop();
      if (field === "kind" || field === "type") return f.kind.toLowerCase().includes(word) || ext === word;
      return f.name.toLowerCase().includes(word);
    };
    tests.push(minus ? (f) => !has(f) : has);
  }
  return tests.length ? (f) => tests.every((t) => t(f)) : null;
}
