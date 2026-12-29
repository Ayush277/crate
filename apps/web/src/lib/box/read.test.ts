import { expect, it } from "vitest";
import { readBox } from "./read";

const T = "2026-12-29";
it.each([
  ["I ate burger 390 rupees at McDonald's", "money"],
  ["petrol 500", "money"],
  ["paid rent 5000", "money"],
  ["pay rent 5000 on friday", "plan"],
  ["call Rahul tomorrow 3pm", "plan"],
  ["buy milk", "plan"],
  ["what is due this month?", "ask"],
  ["example.com/article", "saved"],
  ["https://youtu.be/dQw4w9WgXcQ maths lecture", "saved"],
  ["meeting 4", "note"],
])("%s goes to %s", (text, place) => expect(readBox(text, T).best).toBe(place));

it("takes the time and the filler out of a task", () => {
  expect(readBox("remind me to submit the form by friday", T).task).toMatchObject({ title: "Submit the form", date: "2027-01-01" });
});
