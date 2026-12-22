/** Making and reading QR codes, on this device. */
export interface QrGrid {
  size: number;
  dark: (row: number, col: number) => boolean;
}

export async function makeQr(text: string): Promise<QrGrid> {
  const { default: qrcode } = await import("qrcode-generator");
  // Otherwise anything but English letters comes out as rubbish.
  qrcode.stringToBytes = (s: string) => [...new TextEncoder().encode(s)];
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  try {
    qr.make();
  } catch {
    throw new Error("That's too long for a QR code. Keep it under about 2,300 letters.");
  }
  return { size: qr.getModuleCount(), dark: (r, c) => qr.isDark(r, c) };
}

/** Four empty squares around the code, which scanners need. */
const EDGE = 4;

export function qrSvg(q: QrGrid): string {
  const n = q.size + EDGE * 2;
  let d = "";
  for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.dark(r, c)) d += `M${c + EDGE} ${r + EDGE}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * 10}" height="${n * 10}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${d}"/></svg>`;
}

export function qrCanvas(q: QrGrid, about = 1024): HTMLCanvasElement {
  const n = q.size + EDGE * 2;
  const k = Math.max(4, Math.round(about / n));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n * k;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, n * k, n * k);
  c.fillStyle = "#000";
  for (let r = 0; r < q.size; r++) for (let x = 0; x < q.size; x++) if (q.dark(r, x)) c.fillRect((x + EDGE) * k, (r + EDGE) * k, k, k);
  return canvas;
}

const special = (s: string) => s.replace(/([\\;,":])/g, "\\$1");
export const wifiText = (name: string, password: string, hidden: boolean) => `WIFI:T:${password ? "WPA" : "nopass"};S:${special(name)};${password ? `P:${special(password)};` : ""}${hidden ? "H:true;" : ""};`;

export async function readQr(img: ImageData): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  return jsQR(img.data, img.width, img.height)?.data ?? null;
}
