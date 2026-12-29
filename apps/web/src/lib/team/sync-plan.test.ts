import { describe, expect, it } from "vitest";
import { planSync, wasOf, type Local, type Row } from "./sync-plan";

const row = (over: Partial<Row> = {}): Row => ({ key: "k", name: "a.txt", sha: "1", size: 1, at: 1, by: "x", first: 1, from: "x", gone: false, ...over });
const file = (over: Partial<Local> = {}): Local => ({ id: "f", name: "a.txt", sha: "1", size: 1, ...over });
const link = { k: { fileId: "f", sha: "1", name: "a.txt" } };
const does = (...a: Parameters<typeof planSync>) => planSync(...a).map((s) => s.do);

describe("planSync", () => {
  it("does nothing when both agree", () => expect(does([row()], link, [], [file()])).toEqual([]));
  it("adds mine, gets theirs, and joins the same file", () => {
    expect(does([], {}, [], [file()])).toEqual(["add"]);
    expect(does([row()], {}, [], [])).toEqual(["get"]);
    expect(does([row()], {}, [], [file()])).toEqual(["link"]);
  });
  it("tells a change, gets a change, and keeps both when two changed it", () => {
    expect(does([row()], link, [], [file({ sha: "2" })])).toEqual(["tell"]);
    expect(does([row({ sha: "3" })], link, [], [file()])).toEqual(["get"]);
    expect(does([row({ sha: "3" })], link, [], [file({ sha: "2" })])).toEqual(["keepMine"]);
    expect(does([row({ sha: "2" })], link, [], [file({ sha: "2" })])).toEqual(["agree"]);
  });
  it("keeps mine beside theirs when they had not seen it", () => {
    const told = { k: { fileId: "f", sha: "2", name: "a.txt", mine: true } };
    const mine = [file({ sha: "2" })];
    expect(does([row({ sha: "3", was: ["1"] })], told, [], mine)).toEqual(["keepMine"]);
    expect(does([row({ sha: "3", was: ["1", "2"] })], told, [], mine)).toEqual(["get"]);
    expect(does([row({ sha: "1", gone: true })], told, [], mine)).toEqual(["forget"]);
    expect(does([row({ sha: "2", gone: true })], told, [], mine)).toEqual(["trash"]);
    expect(wasOf(row({ sha: "3", was: ["1", "2"] }))).toEqual(["1", "2", "3"]);
  });
  it("never takes a file out of the team because one person removed their copy", () => {
    expect(planSync([row()], link, [], [])).toEqual([{ do: "forget", key: "k", skip: true }]);
    expect(does([row()], {}, ["k"], [])).toEqual([]);
  });
  it("only trashes an unchanged copy of a file taken out of the team", () => {
    expect(does([row({ gone: true })], link, [], [file()])).toEqual(["trash"]);
    expect(does([row({ gone: true })], link, [], [file({ sha: "2" })])).toEqual(["forget"]);
  });
  it("follows names both ways", () => {
    expect(does([row()], link, [], [file({ name: "b.txt" })])).toEqual(["renameThere"]);
    expect(does([row({ name: "c.txt" })], link, [], [file()])).toEqual(["renameHere"]);
  });
  it("leaves files over the limit alone", () => expect(does([], {}, [], [file({ size: 60 * 1024 * 1024 })])).toEqual([]));
});
