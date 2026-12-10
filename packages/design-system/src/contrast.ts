/** WCAG 2.x contrast helpers. Alpha colours are composited over the given background. */

type RGB = readonly [number, number, number];

export function parseHex(hex: string): { rgb: RGB; alpha: number } {
  const h = hex.replace("#", "");
  if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(h)) throw new Error(`Unsupported colour: ${hex}`);
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { rgb: [n(0), n(2), n(4)], alpha: h.length === 8 ? n(6) / 255 : 1 };
}

function composite(fg: string, bg: string): RGB {
  const f = parseHex(fg);
  const b = parseHex(bg).rgb;
  return [0, 1, 2].map((i) => Math.round(f.rgb[i]! * f.alpha + b[i]! * (1 - f.alpha))) as unknown as RGB;
}

function luminance([r, g, b]: RGB): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(composite(fg, bg));
  const b = luminance(parseHex(bg).rgb);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}
