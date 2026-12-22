/** Ready-made decks: real, editable slides with a theme, shapes and charts. Every word and number is a placeholder to replace. */
import { BLANK_DECK } from "./blank";
import type { ChartSpec } from "./charts";
import { DeckStudio, PPTX_MIME, THEMES, type Box } from "./studio";

type Area = Omit<Box, "rot">;
type Part =
  | { text: string; at: Area; size?: number; bold?: boolean; color?: string; align?: "l" | "ctr" | "r"; bullets?: boolean; middle?: boolean }
  | { shape: string; at: Area; fill?: string; text?: string; size?: number; color?: string }
  | { chart: ChartSpec; at: Area }
  | { table: string[][]; at: Area };
interface Page {
  parts: Part[];
  notes?: string;
  back?: string;
}

/** Slides are 1280 × 720 here, whatever the deck's own size. */
async function build(theme: string, pages: Page[]): Promise<Blob> {
  const deck = await DeckStudio.open(Uint8Array.from(atob(BLANK_DECK), (c) => c.charCodeAt(0)));
  await deck.setTheme(THEMES.find((t) => t.id === theme) ?? THEMES[0]!);
  const { width } = await deck.size();
  const k = width / 1280;
  const fit = (a: Area) => ({ x: a.x * k, y: a.y * k, w: a.w * k, h: a.h * k });
  const blank = (await deck.layouts()).find((l) => /title only/i.test(l.name)) ?? (await deck.layouts())[0]!;
  for (const [i, page] of pages.entries()) {
    const at = await deck.addSlide(i, blank.part);
    const slide = (await deck.slides())[at]!.part;
    const title = (await deck.objects(slide)).find((o) => o.kind === "text");
    const [first, ...rest] = page.parts;
    if (page.back) await deck.setBackground([slide], page.back);
    // The first words are the slide's real title, so outlines and screen readers have one.
    if (title && first && "text" in first && "at" in first && !("shape" in first)) {
      await deck.setBoxes(slide, { [title.id]: { ...fit(first.at), rot: 0 } });
      await deck.setText(slide, title.id, first.text ?? "");
      await deck.style(slide, [title.id], { size: (first.size ?? 34) * k, bold: first.bold ?? true, align: first.align ?? "l", anchor: "ctr", ...(first.color ? { color: first.color } : {}) });
    }
    for (const p of rest) {
      if ("chart" in p) await deck.addChart(slide, p.chart, fit(p.at));
      else if ("table" in p) {
        const id = await deck.addTable(slide, p.table.length, p.table[0]!.length, fit(p.at));
        await deck.setTableCells(slide, id, p.table);
      } else if ("shape" in p) {
        const id = await deck.addShape(slide, p.shape, fit(p.at));
        if (p.text) await deck.setText(slide, id, p.text);
        await deck.style(slide, [id], { ...(p.fill ? { fill: p.fill } : {}), ...(p.text ? { size: (p.size ?? 20) * k, bold: true } : {}), ...(p.color ? { color: p.color } : {}) });
      } else {
        const id = await deck.addText(slide, fit(p.at), "x");
        await deck.setText(slide, id, p.text);
        await deck.style(slide, [id], { size: (p.size ?? 20) * k, bold: p.bold ?? false, align: p.align ?? "l", ...(p.middle ? { anchor: "ctr" as const } : {}), ...(p.color ? { color: p.color } : {}), ...(p.bullets ? { bullets: "disc" as const } : {}) });
      }
    }
    if (page.notes) await deck.setNotes(slide, page.notes);
  }
  // The blank deck's own first slide.
  await deck.changeSlides({ kind: "delete", index: 0 });
  return new Blob([await deck.save()], { type: PPTX_MIME });
}

const TITLE: Area = { x: 80, y: 48, w: 1120, h: 80 };
const colour = (theme: string, i: number) => `#${THEMES.find((t) => t.id === theme)!.colors[i]}`;
const cards = (theme: string, items: [string, string][], y = 190, h = 380): Part[] => {
  const w = (1120 - 32 * (items.length - 1)) / items.length;
  return items.flatMap(([head, body], i): Part[] => {
    const x = 80 + i * (w + 32);
    return [
      { shape: "rect", at: { x, y, w, h }, fill: colour(theme, 3) },
      { shape: "rect", at: { x, y, w, h: 8 }, fill: colour(theme, 4 + (i % 6)) },
      { text: head, at: { x: x + 16, y: y + 28, w: w - 32, h: 44 }, size: 24, bold: true },
      { text: body, at: { x: x + 16, y: y + 84, w: w - 32, h: h - 110 }, size: 18 },
    ];
  });
};
const cover = (theme: string, title: string, line: string): Page => ({
  back: colour(theme, 2),
  parts: [
    { text: title, at: { x: 80, y: 230, w: 900, h: 150 }, size: 60, color: "#FFFFFF" },
    { shape: "rect", at: { x: 92, y: 396, w: 120, h: 8 }, fill: colour(theme, 5) },
    { text: line, at: { x: 80, y: 424, w: 900, h: 60 }, size: 24, color: "#FFFFFF" },
  ],
});
const steps = (theme: string, items: string[]): Part[] => {
  const w = 1120 / items.length;
  return items.map((text, i): Part => ({ shape: i ? "chevron" : "homePlate", at: { x: 80 + i * w - (i ? 14 : 0), y: 200, w: w + 6, h: 110 }, fill: colour(theme, 4 + (i % 6)), text, size: 17, color: "#FFFFFF" }));
};

export const quarterlyResults = () =>
  build("ocean", [
    cover("ocean", "Quarterly results", "Quarter · Team · Date"),
    { parts: [{ text: "The quarter in three numbers", at: TITLE }, ...cards("ocean", [["Revenue", "00\n\nHow it compares with last quarter, and why."], ["Customers", "00\n\nNew, lost and total at the end of the quarter."], ["Costs", "00\n\nWhat changed most, and whether it will last."]])] },
    { parts: [{ text: "Revenue by month", at: TITLE }, { chart: { kind: "column", title: "", labels: ["Month 1", "Month 2", "Month 3"], series: [{ name: "This year", values: [10, 12, 15] }, { name: "Last year", values: [8, 9, 11] }] }, at: { x: 80, y: 160, w: 720, h: 470 } }, { text: "Example numbers\nDouble-click the chart to put in yours.\nSay what drove the change.", at: { x: 850, y: 200, w: 350, h: 300 }, size: 20, bullets: true }], notes: "Pause here: this is the slide people will ask about." },
    { parts: [{ text: "Where it came from", at: TITLE }, { chart: { kind: "doughnut", title: "", labels: ["Product A", "Product B", "Product C"], series: [{ name: "Share", values: [50, 30, 20] }] }, at: { x: 80, y: 160, w: 560, h: 470 } }, { table: [["Product", "Share", "Change"], ["Product A", "", ""], ["Product B", "", ""], ["Product C", "", ""]], at: { x: 700, y: 220, w: 500, h: 240 } }] },
    { parts: [{ text: "What we do next", at: TITLE }, ...steps("ocean", ["Now", "Next month", "Next quarter"]), { text: "Action, owner, date\nAction, owner, date\nAction, owner, date", at: { x: 80, y: 370, w: 1120, h: 200 }, size: 22, bullets: true }] },
  ]);

export const collegeProject = () =>
  build("forest", [
    cover("forest", "Project title", "Names · Course · Guide · Date"),
    { parts: [{ text: "What we'll cover", at: TITLE }, { text: "The problem\nWhat others have done\nHow we did it\nWhat we found\nWhat comes next", at: { x: 80, y: 170, w: 1000, h: 380 }, size: 26, bullets: true }] },
    { parts: [{ text: "The problem", at: TITLE }, { shape: "rect", at: { x: 80, y: 180, w: 12, h: 160 }, fill: colour("forest", 6) }, { text: "Say the problem in one sentence.", at: { x: 116, y: 180, w: 1060, h: 160 }, size: 32, bold: true, middle: true }, { text: "Who has it\nWhy it matters\nWhat happens if nothing changes", at: { x: 80, y: 390, w: 1100, h: 200 }, size: 22, bullets: true }] },
    { parts: [{ text: "What others have done", at: TITLE }, { table: [["Paper", "Method", "Result", "Gap"], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""]], at: { x: 80, y: 180, w: 1120, h: 300 } }] },
    { parts: [{ text: "How we did it", at: TITLE }, ...steps("forest", ["Collect", "Prepare", "Build", "Test"]), { text: "Tools and data\nHow you measured it\nWhat you decided not to do, and why", at: { x: 80, y: 370, w: 1120, h: 200 }, size: 22, bullets: true }], notes: "Explain one step in detail rather than all four quickly." },
    { parts: [{ text: "What we found", at: TITLE }, { chart: { kind: "bar", title: "", labels: ["Option A", "Option B", "Ours"], series: [{ name: "Score", values: [5, 6, 8] }] }, at: { x: 80, y: 160, w: 700, h: 460 } }, { text: "Example numbers\nDouble-click the chart to put in yours.", at: { x: 830, y: 220, w: 370, h: 260 }, size: 20, bullets: true }] },
    { parts: [{ text: "Conclusion and next steps", at: TITLE }, ...cards("forest", [["We showed", "The main result, in one or two sentences."], ["It's limited by", "Be honest: data, time, assumptions."], ["Next", "What you'd do with another month."]])] },
    { parts: [{ text: "Thank you", at: { x: 80, y: 250, w: 1120, h: 110 }, size: 60, align: "ctr" }, { text: "Questions?", at: { x: 80, y: 370, w: 1120, h: 60 }, size: 28, align: "ctr" }] },
  ]);

export const businessPlan = () =>
  build("plain", [
    cover("plain", "Business name", "What you do, in one line"),
    { parts: [{ text: "The idea", at: TITLE }, ...cards("plain", [["Problem", "Who has it and what it costs them today."], ["Solution", "What you offer and why it's better."], ["Customer", "The first people who will pay for it."]])] },
    { parts: [{ text: "How we make money", at: TITLE }, { table: [["What we sell", "Price", "Cost", "Left over"], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""]], at: { x: 80, y: 180, w: 1120, h: 240 } }, { text: "How often people buy\nWhat could make the price go up or down", at: { x: 80, y: 470, w: 1120, h: 140 }, size: 22, bullets: true }] },
    { parts: [{ text: "First year", at: TITLE }, { chart: { kind: "line", title: "", labels: ["Q1", "Q2", "Q3", "Q4"], series: [{ name: "Income", values: [2, 5, 9, 14] }, { name: "Spending", values: [6, 7, 8, 9] }] }, at: { x: 80, y: 160, w: 740, h: 470 } }, { text: "Example numbers\nDouble-click the chart to put in yours.\nMark when income passes spending.", at: { x: 870, y: 200, w: 330, h: 300 }, size: 20, bullets: true }] },
    { parts: [{ text: "Risks", at: TITLE }, { table: [["Risk", "How likely", "What we'll do"], ["", "", ""], ["", "", ""], ["", "", ""]], at: { x: 80, y: 180, w: 1120, h: 240 } }] },
    { parts: [{ text: "The first 90 days", at: TITLE }, ...steps("plain", ["Days 1–30", "Days 31–60", "Days 61–90"]), { text: "What must be true by day 90\nWhat we need to get there", at: { x: 80, y: 370, w: 1120, h: 200 }, size: 22, bullets: true }] },
  ]);

export const portfolio = () =>
  build("berry", [
    cover("berry", "Your name", "What you do · City · Contact"),
    { parts: [{ text: "About me", at: TITLE }, { shape: "ellipse", at: { x: 80, y: 200, w: 300, h: 300 }, fill: colour("berry", 3), text: "Your photo", size: 20, color: colour("berry", 0) }, { text: "Two or three sentences on who you are, what you care about and what you're looking for.", at: { x: 440, y: 220, w: 740, h: 260 }, size: 26, middle: true }] },
    { parts: [{ text: "What I'm good at", at: TITLE }, ...cards("berry", [["Skill one", "Where you used it, and the result."], ["Skill two", "Where you used it, and the result."], ["Skill three", "Where you used it, and the result."]])] },
    ...["Project one", "Project two"].map((name): Page => ({ parts: [{ text: name, at: TITLE }, { shape: "rect", at: { x: 80, y: 170, w: 600, h: 420 }, fill: colour("berry", 3), text: "A picture of the work", size: 20, color: colour("berry", 0) }, { text: "What it was for\nWhat you did yourself\nWhat changed because of it", at: { x: 730, y: 190, w: 470, h: 360 }, size: 22, bullets: true }] })),
    { parts: [{ text: "Let's talk", at: { x: 80, y: 230, w: 1120, h: 110 }, size: 60, align: "ctr" }, { text: "Email · Phone · Website", at: { x: 80, y: 360, w: 1120, h: 60 }, size: 26, align: "ctr" }] },
  ]);
