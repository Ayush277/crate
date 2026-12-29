import type { DeckPlan, SlidePlan } from "@/lib/ai/deck";
import { spotLabel } from "@/lib/spot";

/** Slides from a plan: real PowerPoint titles, bullets and charts you can edit, with each slide's source at the bottom. */
const W = 13.333;
const H = 7.5;
const M = 0.8;
export const LOOKS = {
  clean: { label: "Clean", bg: "FFFFFF", ink: "15161C", soft: "5B6070", accent: "1D2BD9", open: "15161C", openInk: "FFFFFF", series: ["1D2BD9", "7C89FF", "0E8A6B", "D98A1D", "8E4EC6"], line: "DFE2EC" },
  dark: { label: "Dark", bg: "111217", ink: "F4F5F8", soft: "A9AEBD", accent: "8B97FF", open: "111217", openInk: "FFFFFF", series: ["8B97FF", "4FC8A4", "F0B45B", "C79BEF", "F08A8A"], line: "2B2E39" },
  warm: { label: "Warm", bg: "FBF7F0", ink: "2A211A", soft: "766A5E", accent: "B4491F", open: "2A211A", openInk: "FBF7F0", series: ["B4491F", "E0A458", "4B7B6F", "6A6FA8", "8C5E58"], line: "E8DECF" },
} as const;
export type Look = keyof typeof LOOKS;
type Colours = (typeof LOOKS)[Look];

export async function planToPptx(plan: DeckPlan, look: Look, source: string): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  const c: Colours = LOOKS[look];
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = plan.title;
  pptx.company = "Crate";
  const title = (x: number, y: number, w: number, h: number) => ({ placeholder: { options: { name: "title", type: "title" as const, align: "left" as const, margin: 0, x, y, w, h }, text: "" } });
  pptx.defineSlideMaster({ title: "OPEN", background: { color: c.open }, objects: [{ rect: { x: M, y: 2.3, w: 0.9, h: 0.09, fill: { color: c.accent } } }, title(M, 2.6, W * 0.78, 1.9)] });
  pptx.defineSlideMaster({ title: "PAGE", background: { color: c.bg }, objects: [title(M, 0.55, W - M * 2, 1.15)] });

  const open = pptx.addSlide({ masterName: "OPEN" });
  open.addText(plan.title, { placeholder: "title", fontSize: plan.title.length > 42 ? 40 : 52, bold: true, color: c.openInk, align: "left", valign: "top", fit: "shrink", margin: 0 });
  if (plan.subtitle) open.addText(plan.subtitle, { x: M, y: 4.6, w: W * 0.7, h: 1, fontSize: 22, color: look === "warm" ? "D9CBB8" : "C9CCDA", valign: "top", fit: "shrink", margin: 0 });

  const chartOn = (slide: ReturnType<typeof pptx.addSlide>, s: SlidePlan, box: { x: number; y: number; w: number; h: number }) => {
    const ch = s.chart!;
    const pie = ch.kind === "pie";
    // One colour for one series; only the parts of a pie need their own.
    const money = /₹|\$|€|£/.test(ch.unit);
    const code = money ? `"${ch.unit}"#,##0` : ch.unit === "%" ? '0.#"%"' : ch.unit ? `#,##0.##" ${ch.unit.replace(/"/g, "")}"` : "#,##0.##";
    slide.addChart(pie ? pptx.ChartType.pie : ch.kind === "line" ? pptx.ChartType.line : pptx.ChartType.bar, [{ name: s.title.slice(0, 60), labels: ch.labels, values: ch.values }], {
      ...box,
      ...(ch.kind === "bar" ? { barDir: "bar" as const, catAxisOrientation: "maxMin" as "minMax" } : ch.kind === "column" ? { barDir: "col" as const } : {}),
      chartColors: pie ? [...c.series] : [c.series[0]],
      barGapWidthPct: 90,
      ...(ch.kind === "line" ? { lineSize: 3, lineDataSymbolSize: 8 } : {}),
      showLegend: pie,
      ...(pie ? { legendPos: "r" as const, legendColor: c.ink, legendFontSize: 14, dataLabelColor: "FFFFFF", showPercent: true, showValue: false } : { showValue: ch.values.length <= 12, dataLabelColor: c.ink, dataLabelPosition: ch.kind === "line" ? ("t" as const) : ("outEnd" as const) }),
      dataLabelFormatCode: pie ? "0%" : code,
      dataLabelFontSize: 13,
      catAxisLabelColor: c.soft,
      catAxisLabelFontSize: 13,
      catGridLine: { style: "none" },
      valAxisHidden: ch.values.length <= 12,
      valAxisLabelColor: c.soft,
      valAxisLabelFontSize: 12,
      valAxisLabelFormatCode: code,
      valGridLine: { color: c.line, size: 0.75 },
    });
  };

  for (const s of plan.slides) {
    const slide = pptx.addSlide({ masterName: "PAGE" });
    slide.addText(s.title, { placeholder: "title", fontSize: s.title.length > 70 ? 26 : s.title.length > 44 ? 30 : 36, bold: true, color: c.ink, align: "left", valign: "middle", fit: "shrink", margin: 0 });
    const area = { x: M, y: 1.95, w: W - M * 2, h: H - 1.95 - 0.85 };
    const words = s.points.length > 0;
    const left = { ...area, w: s.chart && (words || s.big) ? area.w * 0.36 : area.w };
    let y = left.y;
    if (s.big) {
      slide.addText(s.big, { x: left.x, y, w: left.w, h: 1.35, fontSize: s.big.length > 10 ? 48 : 66, bold: true, color: c.accent, valign: "middle", fit: "shrink", margin: 0 });
      y += 1.6;
    }
    if (words) {
      const long = s.points.join("").length * (s.chart ? 1.7 : 1);
      const size = long < 220 ? 24 : long < 420 ? 20 : 17;
      slide.addText(s.points.map((text, i) => ({ text, options: { bullet: { indent: 16 }, breakLine: i < s.points.length - 1 } })), { x: left.x, y, w: left.w, h: area.y + area.h - y, fontSize: size, color: c.ink, valign: "top", fit: "shrink", paraSpaceAfter: 10, lineSpacingMultiple: 1.08, margin: 0 });
    }
    if (s.chart) chartOn(slide, s, words || s.big ? { x: area.x + area.w * 0.4, y: area.y, w: area.w * 0.6, h: area.h } : area);
    const where = s.spot ? spotLabel(s.spot) : "";
    slide.addText(`Source: ${source}${where ? `, ${where}` : ""}`, { x: M, y: H - 0.62, w: W - M * 2, h: 0.35, fontSize: 11, color: c.soft, margin: 0 });
    if (s.say) slide.addNotes(s.say);
  }
  const blob = (await pptx.write({ outputType: "blob" })) as Blob;
  return new Blob([blob], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
