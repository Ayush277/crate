import { describe, expect, it } from "vitest";
import { idOf, lockFor, newIdentity, openFrom, readTeamLink, signAs, signedBy, teamLink } from "./keys";
import { answerWords, approvalState, loads, mondayOf, plainReport, weekFacts, type Approval, type TeamData, type TeamTask } from "./model";

const pub = { box: "a", sign: "b" };
const person = (id: string, name: string) => ({ id, name, color: "#000000", phone: "", pub, joined: 1, left: false });
const task = (id: string, who: string | null, date: string | null, done: number | null = null): TeamTask => ({ id, title: `Task ${id}`, who, date, note: "", by: "o", at: 1, done, doneBy: done ? who : null });
const team = (tasks: TeamTask[], approvals: Approval[] = []): TeamData => ({ name: "Shop", owner: "o", people: [person("o", "Asha"), person("r", "Ravi")], tasks, folders: [], approvals, reports: [] });
const ask = (over: Partial<Approval> = {}): Approval => ({ id: "x", title: "Rent bill", note: "", by: "o", at: new Date(2026, 11, 22).getTime(), due: null, to: ["r"], folder: "f", file: { key: "k", name: "rent.pdf", sha: "one" }, check: null, answers: {}, closed: false, ...over });

describe("team keys", () => {
  it("opens only for the person it was locked for, from the person who locked it", async () => {
    const [owner, ravi, other] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
    const box = await lockFor(owner, ravi.pub, "folder", { key: "secret" });
    expect(await openFrom(ravi, owner.pub, "folder", box)).toEqual({ key: "secret" });
    expect(await openFrom(other, owner.pub, "folder", box)).toBeNull();
    expect(await openFrom(ravi, other.pub, "folder", box)).toBeNull();
    expect(await openFrom(ravi, owner.pub, "move", box)).toBeNull();
    expect(await idOf(ravi.pub)).toBe(ravi.id);
  });
  it("signs an answer for one version of one file", async () => {
    const me = await newIdentity();
    const r = { yes: true, note: "", at: 5, sha: "one" };
    const sig = await signAs(me, answerWords({ id: "x" }, r));
    expect(await signedBy(me.pub, answerWords({ id: "x" }, r), sig)).toBe(true);
    expect(await signedBy(me.pub, answerWords({ id: "x" }, { ...r, sha: "two" }), sig)).toBe(false);
  });
  it("reads its own link and nothing else", () => {
    const room = { relay: "ws://localhost:8787", room: "a".repeat(22), key: "A".repeat(43), sign: "abc" };
    expect(readTeamLink(teamLink("https://x.y", room, "b".repeat(22)))).toEqual({ room, owner: "b".repeat(22) });
    expect(readTeamLink("https://x.y/app/live/#v1.a.b")).toBeNull();
  });
});

describe("team work", () => {
  it("says who is late and who has too much", () => {
    const l = loads(team([...["1", "2", "3", "4", "5", "6"].map((n) => task(n, "r", "2026-12-28")), task("7", "o", "2026-12-30"), task("8", null, null)]), "2026-12-29");
    expect(l.map((x) => [x.person?.name ?? "-", x.open.length, x.late, x.week, x.heavy])).toEqual([["Asha", 1, 0, 1, false], ["Ravi", 6, 6, 0, true], ["-", 1, 0, 0, false]]);
  });
  it("counts a Yes only for the version that was asked about, and only when signed", () => {
    const yes = ask({ answers: { r: { yes: true, note: "", at: 1, sha: "one", sig: "" } } });
    const good = new Set(["x:r"]);
    expect(approvalState(ask(), "one", good)).toBe("waiting");
    expect(approvalState(yes, "one", good)).toBe("yes");
    expect(approvalState(yes, "one", new Set())).toBe("waiting");
    expect(approvalState(yes, "two", good)).toBe("changed");
  });
  it("writes the week from facts", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    const t = team([task("1", "r", "2026-12-23", new Date(2026, 11, 23, 12).getTime()), task("2", "o", "2026-12-24"), task("3", "o", "2026-12-30")], [ask()]);
    const f = weekFacts(t, "2026-12-21", [{ name: "a.pdf", by: "r", at: new Date(2026, 11, 25).getTime(), fresh: true }], () => "waiting", "2026-12-29");
    expect(f.done).toEqual(["Ravi: Task 1"]);
    expect(f.late).toEqual(["Asha: Task 2, for 24 Dec"]);
    expect(f.next).toEqual(["Asha: Task 3, for 30 Dec"]);
    expect(f.files).toEqual(["a.pdf (added by Ravi)"]);
    expect(plainReport("Shop", "2026-12-21", f)).toContain("1 task finished, 1 task is late, 1 file added or changed.");
  });
});
