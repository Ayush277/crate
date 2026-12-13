import { describe, expect, it } from "vitest";
import { fillInstructions, findMentions, makeSkill, placeholders, readSkills, searchSkills, skillPrompt, slugify, STARTER_SKILLS, stripMentions } from "./skills";

describe("skills", () => {
  it("names skills safely and uniquely", () => {
    expect(slugify("Meeting Notes → Résumé!")).toBe("meeting-notes-resume");
    expect(slugify("!!!")).toBe("skill");
    const a = makeSkill({ title: "Summarise", description: "", instructions: "Do it" }, STARTER_SKILLS);
    expect(a.name).toBe("summarise-2");
  });

  it("only treats real @mentions of saved skills as skills", () => {
    const found = findMentions("Please @summarise this, and email bob@summarise.com about @nothing", STARTER_SKILLS);
    expect(found.map((s) => s.name)).toEqual(["summarise"]);
    expect(stripMentions("@summarise the notes @nothing", STARTER_SKILLS)).toBe("the notes @nothing");
    expect(searchSkills(STARTER_SKILLS, "tr").map((s) => s.name)).toEqual(["translate"]);
  });

  it("turns {{placeholders}} into inputs and fills them", () => {
    const s = makeSkill({ title: "Tone", description: "", instructions: "Write in a {{tone}} tone for {{audience}}. {{tone}} again." }, []);
    expect(s.inputs.map((i) => i.key)).toEqual(["tone", "audience"]);
    expect(placeholders("{{a}} {{ b }}")).toEqual(["a", "b"]);
    expect(fillInstructions("Into {{language}}.", {})).toBe("Into (no language given).");
    const p = skillPrompt(STARTER_SKILLS[3]!, { language: "Hindi" }, "Hello");
    expect(p.prompt).toContain("Translate the text into Hindi.");
    expect(p.prompt).toContain("<<<\nHello\n>>>");
  });

  it("falls back to the starters when nothing is stored or the store is damaged", () => {
    expect(readSkills(null)).toBe(STARTER_SKILLS);
    expect(readSkills("{oops")).toBe(STARTER_SKILLS);
    expect(readSkills(JSON.stringify([STARTER_SKILLS[0], { name: "BAD NAME" }]))).toEqual([STARTER_SKILLS[0]]);
    expect(readSkills("[]")).toEqual([]);
  });
});
