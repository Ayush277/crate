import { describe, expect, it } from "vitest";
import { editGuestNote, editNote, viewNote } from "./link-note";

const t = new Date(2027, 0, 8, 12).getTime();
const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(t);

describe("the red note beside a link", () => {
  it("gives the day a link stops and what stops with it", () => {
    expect(viewNote(t, true)).toContain(`After ${day}, nobody can view`);
    expect(editNote(t)).toContain(`After ${day}, nobody can open or edit`);
    expect(editGuestNote(t)).toContain(`until ${day}`);
  });
  it("says so when a View link never ends, and whether it can be taken back", () => {
    expect(viewNote(null, true)).toContain("until you delete the link");
    expect(viewNote(null, false)).toContain("can't be deleted");
  });
});
