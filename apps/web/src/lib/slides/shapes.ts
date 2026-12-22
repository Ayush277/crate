/**
 * Outlines of PowerPoint's preset shapes, as points in a 100 × 100 box, for the ones the preview
 * library can't draw. The file itself always holds the real preset.
 */
const ring = (n: number, r = 50, turn = -90) => Array.from({ length: n }, (_, i) => [50 + r * Math.cos(((turn + (i * 360) / n) * Math.PI) / 180), 50 + r * Math.sin(((turn + (i * 360) / n) * Math.PI) / 180)]);
const star = (n: number, inner: number) => ring(n).flatMap((p, i) => [p, ring(n, inner, -90 + 180 / n)[i]!]);
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
const heart = Array.from({ length: 40 }, (_, i) => {
  const t = (i / 40) * 2 * Math.PI;
  return [50 + (50 / 16) * 16 * Math.sin(t) ** 3, 42 - 3.1 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
});

const POINTS: Record<string, number[][]> = {
  diamond: [[50, 0], [100, 50], [50, 100], [0, 50]],
  rtTriangle: [[0, 0], [100, 100], [0, 100]],
  parallelogram: [[25, 0], [100, 0], [75, 100], [0, 100]],
  trapezoid: [[25, 0], [75, 0], [100, 100], [0, 100]],
  pentagon: [[50, 0], [100, 38], [81, 100], [19, 100], [0, 38]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  octagon: [[29, 0], [71, 0], [100, 29], [100, 71], [71, 100], [29, 100], [0, 71], [0, 29]],
  homePlate: [[0, 0], [70, 0], [100, 50], [70, 100], [0, 100]],
  chevron: [[0, 0], [70, 0], [100, 50], [70, 100], [0, 100], [30, 50]],
  plus: [[25, 0], [75, 0], [75, 25], [100, 25], [100, 75], [75, 75], [75, 100], [25, 100], [25, 75], [0, 75], [0, 25], [25, 25]],
  upArrow: [[50, 0], [100, 50], [75, 50], [75, 100], [25, 100], [25, 50], [0, 50]],
  downArrow: [[25, 0], [75, 0], [75, 50], [100, 50], [50, 100], [0, 50], [25, 50]],
  leftRightArrow: [[0, 50], [25, 0], [25, 25], [75, 25], [75, 0], [100, 50], [75, 100], [75, 75], [25, 75], [25, 100]],
  star4: star(4, 19),
  star6: star(6, 29),
  star8: star(8, 37),
  heart,
  cloud: [...arc(25, 60, 25, 25, 90, 260), ...arc(45, 32, 24, 30, 190, 330), ...arc(75, 50, 25, 28, 270, 440), [70, 85], [30, 85]],
  wedgeRectCallout: [[0, 0], [100, 0], [100, 75], [42, 75], [25, 100], [17, 75], [0, 75]],
  wedgeRoundRectCallout: [...arc(8, 8, 8, 8, 180, 270, 4), ...arc(92, 8, 8, 8, 270, 360, 4), ...arc(92, 67, 8, 8, 0, 90, 4), [42, 75], [25, 100], [17, 75], ...arc(8, 67, 8, 8, 90, 180, 4)],
  wedgeEllipseCallout: [...arc(50, 40, 50, 40, 130, 465, 36), [21, 100]],
  flowChartTerminator: [...arc(20, 50, 20, 50, 90, 270), ...arc(80, 50, 20, 50, 270, 450)],
  flowChartDecision: [[50, 0], [100, 50], [50, 100], [0, 50]],
  flowChartInputOutput: [[20, 0], [100, 0], [80, 100], [0, 100]],
  flowChartDocument: [[0, 0], [100, 0], [100, 84], [80, 82], [60, 87], [40, 96], [20, 100], [0, 95]],
  teardrop: [...arc(50, 50, 50, 50, 0, 270, 30), [100, 0]],
};

const text = new Map(Object.entries(POINTS).map(([k, v]) => [k, v.map(([x, y]) => `${Math.round(x! * 10) / 10},${Math.round(y! * 10) / 10}`).join(" ")]));

/** The library's own five-pointed star, which stands in for the shapes above and is then swapped out. */
export const STAND_IN = "star5";
const STAND_IN_POINTS = "50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35";
export const outlineOf = (preset: string) => (preset === STAND_IN ? STAND_IN_POINTS : (text.get(preset) ?? null));

/** Puts the real outlines where stand-in stars were drawn; both lists run in the slide's order. */
export function drawOutlines(html: string, outlines: string[]): string {
  let i = 0;
  return html.split(STAND_IN_POINTS).reduce((out, piece) => `${out}${outlines[i++] ?? STAND_IN_POINTS}${piece}`);
}
