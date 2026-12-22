import type { JSONContent } from "@tiptap/core";

/**
 * Crate's built-in templates. Each one makes an ordinary, editable file of a kind Crate can
 * create (a Crate document, an Excel workbook or Markdown); nothing here is preview-only.
 */

export type TemplateKind = "document" | "spreadsheet" | "markdown" | "presentation";

export const TEMPLATE_CATEGORIES = ["Planning", "Notes", "Work", "Presentations", "Money", "Study", "Personal"] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export interface Template {
  id: string;
  name: string;
  category: TemplateCategory;
  kind: TemplateKind;
  description: string;
  /** What's inside, shown before creating. */
  structure: string[];
  /** Plain-text outline for the preview card. */
  preview: string[];
  build: () => Promise<Blob>;
}

export const KIND_INFO: Record<TemplateKind, { label: string; ext: string }> = {
  document: { label: "Crate document", ext: "cratedoc" },
  spreadsheet: { label: "Excel workbook", ext: "xlsx" },
  markdown: { label: "Markdown", ext: "md" },
  presentation: { label: "PowerPoint", ext: "pptx" },
};

// ---- Document building blocks -------------------------------------------------------------

const text = (t: string, bold = false): JSONContent => ({ type: "text", text: t, ...(bold ? { marks: [{ type: "bold" }] } : {}) });
const p = (t = ""): JSONContent => (t ? { type: "paragraph", content: [text(t)] } : { type: "paragraph" });
const label = (name: string, rest = ""): JSONContent => ({ type: "paragraph", content: [text(name, true), ...(rest ? [text(` ${rest}`)] : [])] });
const h = (level: 1 | 2 | 3, t: string): JSONContent => ({ type: "heading", attrs: { level }, content: [text(t)] });
const bullets = (items: string[]): JSONContent => ({ type: "bulletList", content: items.map((i) => ({ type: "listItem", content: [p(i)] })) });
const tasks = (items: string[]): JSONContent => ({ type: "taskList", content: items.map((i) => ({ type: "taskItem", attrs: { checked: false }, content: [p(i)] })) });
const table = (head: string[], rows: string[][]): JSONContent => ({
  type: "table",
  content: [
    { type: "tableRow", content: head.map((c) => ({ type: "tableHeader", content: [p(c)] })) },
    ...rows.map((r) => ({ type: "tableRow", content: r.map((c) => ({ type: "tableCell", content: [p(c)] })) })),
  ],
});

async function doc(blocks: JSONContent[]): Promise<Blob> {
  const { serializeDoc } = await import("@/lib/docs/schema");
  return serializeDoc({ type: "doc", content: blocks });
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// ---- Spreadsheet building blocks ----------------------------------------------------------

type Value = string | number | null;
/** A formula cell: the formula (without "=") and the value it works out to, so the file reads right before any recalculation. */
type F = { f: string; v: number; z?: string };
type In = Value | F;

async function sheet(sheets: { name: string; rows: In[][] }[]): Promise<Blob> {
  const { writeBook, mimeFor } = await import("@/lib/sheets/book");
  const model = {
    source: "xlsx" as const,
    sheets: sheets.map((s) => ({
      name: s.name,
      merges: 0,
      rows: s.rows.map((r) => r.map((c) => (c === null ? null : typeof c === "object" ? { v: c.v, f: c.f, ...(c.z ? { z: c.z } : {}) } : { v: c }))),
    })),
  };
  return new Blob([writeBook(model, null)], { type: mimeFor.xlsx });
}

const sum = (range: string, values: number[], z?: string): F => ({ f: `SUM(${range})`, v: values.reduce((a, b) => a + b, 0), ...(z ? { z } : {}) });

function budget() {
  const income: [string, number][] = [
    ["Salary", 50000],
    ["Freelance", 8000],
    ["Other", 0],
  ];
  const costs: [string, number, number][] = [
    ["Rent", 15000, 15000],
    ["Groceries", 6000, 5400],
    ["Transport", 2500, 2900],
    ["Bills and phone", 3000, 2750],
    ["Eating out", 2500, 3100],
    ["Savings", 10000, 10000],
    ["Other", 2000, 900],
  ];
  const money = "#,##0";
  const rows: In[][] = [["Monthly budget"], [], ["Income", "Amount"]];
  income.forEach(([n, v]) => rows.push([n, v]));
  const incEnd = 3 + income.length; // last income row (1-based)
  rows.push(["Total income", sum(`B4:B${incEnd}`, income.map((i) => i[1]), money)]);
  rows.push([]);
  const head = rows.length + 1;
  rows.push(["Spending", "Planned", "Actual", "Difference"]);
  costs.forEach(([n, plan, act], i) => {
    const r = head + 1 + i;
    rows.push([n, plan, act, { f: `B${r}-C${r}`, v: plan - act, z: money }]);
  });
  const first = head + 1;
  const last = head + costs.length;
  const planned = costs.reduce((a, c) => a + c[1], 0);
  const actual = costs.reduce((a, c) => a + c[2], 0);
  rows.push(["Total spending", sum(`B${first}:B${last}`, costs.map((c) => c[1]), money), sum(`C${first}:C${last}`, costs.map((c) => c[2]), money), { f: `B${last + 1}-C${last + 1}`, v: planned - actual, z: money }]);
  rows.push([]);
  const totalInc = income.reduce((a, i) => a + i[1], 0);
  rows.push(["Left over (income minus actual spending)", { f: `B${incEnd + 1}-C${last + 1}`, v: totalInc - actual, z: money }]);
  return sheet([{ name: "Budget", rows }]);
}

function habits() {
  const list = ["Drink water", "Exercise", "Read 20 minutes", "Sleep by 11", "No phone after 10"];
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1));
  const lastCol = colName(days.length); // column of day 31 (B is day 1)
  const rows: In[][] = [["Habit tracker: put 1 in a day when you did it"], ["Habit", ...days, "Done", "Rate"]];
  list.forEach((name, i) => {
    const r = 3 + i;
    rows.push([name, ...days.map(() => null), { f: `SUM(B${r}:${lastCol}${r})`, v: 0 }, { f: `${colName(days.length + 1)}${r}/${days.length}`, v: 0, z: "0%" }]);
  });
  return sheet([{ name: "Habits", rows }]);
}

/** Column letters for a 0-based index offset from column B (0 → B). */
function colName(offset: number): string {
  let n = offset + 2; // 1-based column number, A = 1
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function projectTracker() {
  const tasksRows: [string, string, string, string, string, number][] = [
    ["Write the brief", "You", "Done", "High", "2026-01-05", 100],
    ["Collect requirements", "You", "In progress", "High", "2026-01-09", 60],
    ["First draft", "", "Not started", "Medium", "2026-01-16", 0],
    ["Review", "", "Not started", "Medium", "2026-01-21", 0],
    ["Launch", "", "Not started", "Low", "2026-01-28", 0],
  ];
  const rows: In[][] = [["Task", "Owner", "Status", "Priority", "Due", "Progress %"], ...tasksRows];
  const last = 1 + tasksRows.length;
  rows.push([]);
  rows.push(["Overall progress", null, null, null, null, { f: `AVERAGE(F2:F${last})`, v: tasksRows.reduce((a, t) => a + t[5], 0) / tasksRows.length, z: "0" }]);
  return sheet([{ name: "Tasks", rows }]);
}

function dashboard() {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const sales = [12000, 13500, 12800, 15200, 16100, 17400];
  const costs = [8000, 8200, 8100, 9000, 9400, 9800];
  const money = "#,##0";
  const data: In[][] = [["Month", "Sales", "Costs", "Profit"]];
  months.forEach((m, i) => data.push([m, sales[i]!, costs[i]!, { f: `B${i + 2}-C${i + 2}`, v: sales[i]! - costs[i]!, z: money }]));
  const end = months.length + 1;
  const profit = sales.map((s, i) => s - costs[i]!);
  const summary: In[][] = [
    ["Summary", "Value"],
    ["Total sales", { f: `SUM(Data!B2:B${end})`, v: sales.reduce((a, b) => a + b, 0), z: money }],
    ["Total costs", { f: `SUM(Data!C2:C${end})`, v: costs.reduce((a, b) => a + b, 0), z: money }],
    ["Total profit", { f: `SUM(Data!D2:D${end})`, v: profit.reduce((a, b) => a + b, 0), z: money }],
    ["Average monthly sales", { f: `AVERAGE(Data!B2:B${end})`, v: sales.reduce((a, b) => a + b, 0) / sales.length, z: money }],
    ["Best month's sales", { f: `MAX(Data!B2:B${end})`, v: Math.max(...sales), z: money }],
  ];
  return sheet([
    { name: "Summary", rows: summary },
    { name: "Data", rows: data },
  ]);
}

/** Slides from document blocks: each array is one slide, its first block the title. */
async function deck(title: string, slides: JSONContent[][]): Promise<Blob> {
  const { docToPptx } = await import("@/lib/docs/to-pptx");
  const content = slides.flatMap((s, i) => (i ? [{ type: "horizontalRule" }, ...s] : s));
  return (await docToPptx({ type: "doc", content }, title)).blob;
}

function md(lines: string[]): Promise<Blob> {
  return Promise.resolve(new Blob([lines.join("\n") + "\n"], { type: "text/markdown" }));
}

// ---- The catalogue ------------------------------------------------------------------------

export const TEMPLATES: Template[] = [
  {
    id: "pitch-deck",
    name: "Pitch deck",
    category: "Presentations",
    kind: "presentation",
    description: "Ten slides for pitching an idea: problem, solution, market, product, traction, team and the ask.",
    structure: ["Title", "Problem", "Solution", "Market", "Product", "Business model", "Traction table", "Competition", "Team", "The ask"],
    preview: ["Your company", "Problem · Solution", "Market · Traction", "The ask"],
    build: () =>
      deck("Pitch deck", [
        [h(1, "Your company"), p("One line on what you do and for whom.")],
        [h(2, "The problem"), bullets(["Who has it", "How they deal with it today", "Why that falls short"])],
        [h(2, "Our solution"), bullets(["What it does", "Why it's better", "What makes it hard to copy"])],
        [h(2, "Market"), bullets(["Who buys", "How many there are", "What they spend"])],
        [h(2, "Product"), p("A screenshot or short demo goes here.")],
        [h(2, "Business model"), bullets(["How you charge", "Typical customer value", "How you reach customers"])],
        [h(2, "Traction"), table(["Month", "Customers", "Revenue"], [["Jan", "", ""], ["Feb", "", ""], ["Mar", "", ""]])],
        [h(2, "Competition"), table(["", "Us", "Them"], [["Price", "", ""], ["Speed", "", ""], ["Ease", "", ""]])],
        [h(2, "Team"), bullets(["Name, role, why you", "Name, role, why you"])],
        [h(2, "The ask"), bullets(["How much", "What it pays for", "Milestones it reaches"])],
      ]),
  },
  {
    id: "project-update",
    name: "Project update",
    category: "Presentations",
    kind: "presentation",
    description: "A short status deck: where things stand, what's done, risks and next steps.",
    structure: ["Title", "Summary", "Done since last time", "Timeline table", "Risks and help needed", "Next steps"],
    preview: ["Project update", "Summary · Done", "Timeline", "Next steps"],
    build: () =>
      deck("Project update", [
        [h(1, "Project update"), p("Team · Date")],
        [h(2, "Summary"), bullets(["Overall status: on track / at risk / off track", "The one thing to know"])],
        [h(2, "Done since last time"), tasks(["", "", ""])],
        [h(2, "Timeline"), table(["Milestone", "Date", "Status"], [["", "", ""], ["", "", ""], ["", "", ""]])],
        [h(2, "Risks and help needed"), bullets(["Risk, and what we're doing about it", "Where we need a decision"])],
        [h(2, "Next steps"), tasks(["", "", ""])],
      ]),
  },
  {
    id: "lesson",
    name: "Lesson",
    category: "Presentations",
    kind: "presentation",
    description: "Teach a topic: goals, key ideas, an example, a quick check and a recap.",
    structure: ["Title", "Learning goals", "Three key ideas", "Worked example", "Quick check", "Recap"],
    preview: ["Lesson title", "Goals", "Key ideas", "Recap"],
    build: () =>
      deck("Lesson", [
        [h(1, "Lesson title"), p("Course · Week")],
        [h(2, "By the end you'll be able to"), bullets(["", "", ""])],
        [h(2, "Key idea 1"), p("")],
        [h(2, "Key idea 2"), p("")],
        [h(2, "Key idea 3"), p("")],
        [h(2, "Worked example"), p("")],
        [h(2, "Quick check"), bullets(["Question 1", "Question 2"])],
        [h(2, "Recap"), bullets(["", "", ""])],
      ]),
  },
  {
    id: "quarterly-results",
    name: "Quarterly results",
    category: "Presentations",
    kind: "presentation",
    description: "Five designed slides with charts for reporting a quarter: key numbers, revenue, where it came from and what's next.",
    structure: ["Cover", "Three key numbers", "Revenue chart", "Share chart and table", "Next steps"],
    preview: ["Quarterly results", "Three numbers", "Charts", "What we do next"],
    build: () => import("@/lib/slides/designs").then((m) => m.quarterlyResults()),
  },
  {
    id: "college-project",
    name: "College project",
    category: "Presentations",
    kind: "presentation",
    description: "Eight designed slides for a project review: problem, past work, method, results chart and conclusion.",
    structure: ["Cover", "Contents", "Problem", "Past work table", "Method steps", "Results chart", "Conclusion", "Thank you"],
    preview: ["Project title", "Problem · Past work", "Method · Results", "Thank you"],
    build: () => import("@/lib/slides/designs").then((m) => m.collegeProject()),
  },
  {
    id: "business-plan",
    name: "Business plan",
    category: "Presentations",
    kind: "presentation",
    description: "Six designed slides: the idea, how it makes money, a first-year chart, risks and the first 90 days.",
    structure: ["Cover", "The idea", "Prices table", "First-year chart", "Risks table", "First 90 days"],
    preview: ["Business name", "The idea", "First year", "First 90 days"],
    build: () => import("@/lib/slides/designs").then((m) => m.businessPlan()),
  },
  {
    id: "portfolio",
    name: "Portfolio",
    category: "Presentations",
    kind: "presentation",
    description: "Six designed slides to show who you are and your best work.",
    structure: ["Cover", "About me", "Skills", "Two projects", "Contact"],
    preview: ["Your name", "About me", "Projects", "Let's talk"],
    build: () => import("@/lib/slides/designs").then((m) => m.portfolio()),
  },
  {
    id: "todo",
    name: "To-do list",
    category: "Planning",
    kind: "document",
    description: "A checklist split into today, this week and later, with a spot for notes.",
    structure: ["Today, This week and Later checklists", "Notes section"],
    preview: ["To-do list", "☐ Today", "☐ This week", "☐ Later"],
    build: () => doc([h(1, "To-do list"), h(2, "Today"), tasks(["", "", ""]), h(2, "This week"), tasks(["", ""]), h(2, "Later"), tasks([""]), h(2, "Notes"), p()]),
  },
  {
    id: "daily-planner",
    name: "Daily planner",
    category: "Planning",
    kind: "document",
    description: "Plan one day: top three priorities, a time-blocked schedule, tasks and a short reflection.",
    structure: ["Top 3 priorities", "Schedule table from 8:00 to 20:00", "Task checklist", "Notes and reflection"],
    preview: ["Daily planner", "Top 3 priorities", "Schedule 8:00–20:00", "Reflection"],
    build: () =>
      doc([
        h(1, "Daily planner"),
        label("Date:"),
        h(2, "Top 3 priorities"),
        tasks(["", "", ""]),
        h(2, "Schedule"),
        table(["Time", "Plan"], Array.from({ length: 13 }, (_, i) => [`${8 + i}:00`, ""])),
        h(2, "Tasks"),
        tasks(["", "", ""]),
        h(2, "Notes"),
        p(),
        h(2, "End of day"),
        label("What went well:"),
        label("What to change tomorrow:"),
      ]),
  },
  {
    id: "weekly-planner",
    name: "Weekly planner",
    category: "Planning",
    kind: "document",
    description: "A week at a glance: goals for the week, a section per day and a review at the end.",
    structure: ["Goals for the week", "A checklist for each day, Monday to Sunday", "Weekly review"],
    preview: ["Weekly planner", "Goals", "Monday … Sunday", "Review"],
    build: () =>
      doc([
        h(1, "Weekly planner"),
        label("Week of:"),
        h(2, "Goals for the week"),
        tasks(["", "", ""]),
        ...WEEKDAYS.flatMap((d) => [h(3, d), tasks(["", ""])]),
        h(2, "Review"),
        label("Done:"),
        label("Carry over:"),
        label("Learned:"),
      ]),
  },
  {
    id: "monthly-planner",
    name: "Monthly planner",
    category: "Planning",
    kind: "document",
    description: "Goals, key dates and a week-by-week calendar table for one month.",
    structure: ["Monthly goals", "Key dates table", "Calendar table, Monday to Sunday", "Month-end review"],
    preview: ["Monthly planner", "Goals", "Calendar grid", "Review"],
    build: () =>
      doc([
        h(1, "Monthly planner"),
        label("Month:"),
        h(2, "Goals"),
        tasks(["", "", ""]),
        h(2, "Key dates"),
        table(["Date", "What"], [["", ""], ["", ""], ["", ""]]),
        h(2, "Calendar"),
        table(
          WEEKDAYS.map((d) => d.slice(0, 3)),
          Array.from({ length: 5 }, () => WEEKDAYS.map(() => "")),
        ),
        h(2, "Review"),
        label("Highlights:"),
        label("Next month:"),
      ]),
  },
  {
    id: "meeting-notes",
    name: "Meeting notes",
    category: "Work",
    kind: "document",
    description: "Who came, the agenda, what was decided and who does what next.",
    structure: ["Date, time and attendees", "Agenda", "Discussion notes", "Decisions", "Action items table with owner and due date"],
    preview: ["Meeting notes", "Agenda", "Decisions", "Action items"],
    build: () =>
      doc([
        h(1, "Meeting notes"),
        label("Date:"),
        label("Attendees:"),
        h(2, "Agenda"),
        bullets(["", ""]),
        h(2, "Notes"),
        p(),
        h(2, "Decisions"),
        bullets([""]),
        h(2, "Action items"),
        table(["Action", "Owner", "Due"], [["", "", ""], ["", "", ""], ["", "", ""]]),
      ]),
  },
  {
    id: "report",
    name: "Report",
    category: "Work",
    kind: "document",
    description: "A plain report outline: summary, background, findings, recommendations and next steps.",
    structure: ["Title and author", "Summary", "Background", "Findings", "Recommendations", "Next steps"],
    preview: ["Report title", "Summary", "Findings", "Recommendations"],
    build: () =>
      doc([
        h(1, "Report title"),
        label("Prepared by:"),
        label("Date:"),
        h(2, "Summary"),
        p("Two or three sentences: what this report covers and what it recommends."),
        h(2, "Background"),
        p(),
        h(2, "Findings"),
        bullets(["", ""]),
        h(2, "Recommendations"),
        bullets([""]),
        h(2, "Next steps"),
        tasks([""]),
      ]),
  },
  {
    id: "project-brief",
    name: "Project brief",
    category: "Work",
    kind: "document",
    description: "Set a project up: goal, scope, milestones, risks and who's involved.",
    structure: ["Goal and why it matters", "In scope and out of scope", "Milestones table", "Risks", "People"],
    preview: ["Project brief", "Goal", "Scope", "Milestones"],
    build: () =>
      doc([
        h(1, "Project brief"),
        h(2, "Goal"),
        p(),
        h(2, "Why it matters"),
        p(),
        h(2, "Scope"),
        label("In:"),
        label("Out:"),
        h(2, "Milestones"),
        table(["Milestone", "Date", "Owner"], [["", "", ""], ["", "", ""], ["", "", ""]]),
        h(2, "Risks"),
        bullets([""]),
        h(2, "People"),
        bullets([""]),
      ]),
  },
  {
    id: "project-tracker",
    name: "Project tracker",
    category: "Work",
    kind: "spreadsheet",
    description: "Tasks with owner, status, priority, due date and progress, plus an overall progress average.",
    structure: ["Columns: Task, Owner, Status, Priority, Due, Progress %", "Five example tasks to overwrite", "Overall progress (AVERAGE formula)"],
    preview: ["Task · Owner · Status · Due", "Write the brief · Done", "Overall progress"],
    build: projectTracker,
  },
  {
    id: "dashboard",
    name: "Sales dashboard",
    category: "Work",
    kind: "spreadsheet",
    description: "Monthly figures on one sheet and a summary with totals, averages and the best month on another.",
    structure: ["Summary sheet: totals, average and best month (SUM, AVERAGE, MAX)", "Data sheet: month, sales, costs and profit"],
    preview: ["Summary", "Total sales · Total profit", "Data: Jan–Jun"],
    build: dashboard,
  },
  {
    id: "budget",
    name: "Monthly budget",
    category: "Money",
    kind: "spreadsheet",
    description: "Income, planned and actual spending, the difference for each line and what's left over. Formulas work it out.",
    structure: ["Income lines and total", "Spending: planned, actual and difference", "Totals and money left over"],
    preview: ["Income · Spending", "Planned · Actual · Difference", "Left over"],
    build: budget,
  },
  {
    id: "habit-tracker",
    name: "Habit tracker",
    category: "Personal",
    kind: "spreadsheet",
    description: "Five habits across 31 days. Put 1 on the days you did it; the count and rate fill in.",
    structure: ["One row per habit, one column per day", "Done count (SUM) and rate (%)"],
    preview: ["Habit · 1 2 3 … 31", "Done · Rate"],
    build: habits,
  },
  {
    id: "journal",
    name: "Journal",
    category: "Personal",
    kind: "document",
    description: "A daily entry with prompts: gratitude, what happened, how you feel and one thing for tomorrow.",
    structure: ["Date", "Grateful for", "Today", "How I feel", "Tomorrow"],
    preview: ["Journal", "Grateful for", "Today", "Tomorrow"],
    build: () => doc([h(1, "Journal"), label("Date:"), h(2, "Grateful for"), bullets(["", "", ""]), h(2, "Today"), p(), h(2, "How I feel"), p(), h(2, "One thing for tomorrow"), p()]),
  },
  {
    id: "study-planner",
    name: "Study planner",
    category: "Study",
    kind: "document",
    description: "Subjects and exam dates, a weekly study timetable and a revision checklist.",
    structure: ["Subjects and exam dates table", "Weekly timetable", "Revision checklist", "Questions to ask"],
    preview: ["Study planner", "Exams", "Timetable", "Revision"],
    build: () =>
      doc([
        h(1, "Study planner"),
        h(2, "Subjects and exams"),
        table(["Subject", "Exam date", "Goal"], [["", "", ""], ["", "", ""], ["", "", ""]]),
        h(2, "This week"),
        table(["Day", "Subject", "Topic", "Time"], WEEKDAYS.map((d) => [d, "", "", ""])),
        h(2, "Revision checklist"),
        tasks(["", "", ""]),
        h(2, "Questions to ask"),
        bullets([""]),
      ]),
  },
  {
    id: "lecture-notes",
    name: "Lecture notes",
    category: "Study",
    kind: "markdown",
    description: "Cornell-style notes in Markdown: key questions, notes and a summary.",
    structure: ["Course, topic and date", "Key questions", "Notes", "Summary"],
    preview: ["# Topic", "## Key questions", "## Notes", "## Summary"],
    build: () => md(["# Topic", "", "Course:  ", "Date:  ", "", "## Key questions", "", "- ", "", "## Notes", "", "", "## Summary", "", ""]),
  },
  {
    id: "readme",
    name: "README",
    category: "Notes",
    kind: "markdown",
    description: "A README for a project or folder: what it is, how to use it and who to ask.",
    structure: ["Title and one-line description", "Getting started", "Usage", "Contact"],
    preview: ["# Project name", "## Getting started", "## Usage"],
    build: () => md(["# Project name", "", "One line on what this is.", "", "## Getting started", "", "1. ", "", "## Usage", "", "", "## Contact", "", ""]),
  },
  {
    id: "weekly-review",
    name: "Weekly review",
    category: "Notes",
    kind: "markdown",
    description: "A short Markdown check-in: wins, problems, lessons and next week's focus.",
    structure: ["Wins", "Problems", "Lessons", "Next week's focus"],
    preview: ["# Weekly review", "## Wins", "## Next week"],
    build: () => md(["# Weekly review", "", "## Wins", "", "- ", "", "## Problems", "", "- ", "", "## Lessons", "", "- ", "", "## Next week's focus", "", "- [ ] ", ""]),
  },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id) ?? null;

export function searchTemplates(list: readonly Template[], query: string, category: TemplateCategory | "All"): Template[] {
  const q = query.trim().toLowerCase();
  return list.filter((t) => (category === "All" || t.category === category) && (!q || `${t.name} ${t.description} ${t.category} ${KIND_INFO[t.kind].label}`.toLowerCase().includes(q)));
}

// ---- Recently used ------------------------------------------------------------------------

const RECENT_KEY = "crate.templates.recent.v1";

export function recentTemplateIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function noteTemplateUsed(id: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recentTemplateIds().filter((x) => x !== id)].slice(0, 6)));
  } catch {
    /* private mode */
  }
}
