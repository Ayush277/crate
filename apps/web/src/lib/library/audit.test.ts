import { describe, expect, it } from "vitest";
import { makeEntry, verifyChain, type AuditEntry } from "./audit";

async function chain(n: number): Promise<AuditEntry[]> {
  const out: AuditEntry[] = [];
  for (let i = 0; i < n; i++) out.push(await makeEntry(out.at(-1) ?? null, { at: 1000 + i, action: "trash", target: `file ${i}`, detail: "" }));
  return out;
}

describe("activity log", () => {
  it("verifies an untouched chain, including one whose oldest entries were trimmed", async () => {
    const c = await chain(5);
    expect(await verifyChain(c)).toEqual({ ok: true, count: 5 });
    expect(await verifyChain(c.slice(2))).toEqual({ ok: true, count: 3 });
  });

  it("finds an edited, removed or re-ordered entry", async () => {
    const c = await chain(5);
    const edited = c.map((e) => (e.seq === 3 ? { ...e, target: "something else" } : e));
    expect(await verifyChain(edited)).toMatchObject({ ok: false, at: 3 });
    expect(await verifyChain([...c.slice(0, 2), ...c.slice(3)])).toMatchObject({ ok: false, at: 4, reason: "Entries are missing before #4." });
    const forgedFirst = await makeEntry({ seq: 0, hash: "f".repeat(64) }, { at: 1, action: "trash", target: "x", detail: "" });
    expect(await verifyChain([forgedFirst])).toMatchObject({ ok: false, at: 1 });
  });
});
