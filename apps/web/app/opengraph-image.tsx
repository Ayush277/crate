import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const alt = "Crate: open and edit Excel, Word, PDF and PowerPoint files in your browser";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CHIPS: [string, string][] = [
  ["XLSX", "#1F8A55"],
  ["DOCX", "#2747D9"],
  ["PDF", "#C2362B"],
  ["PPTX", "#D2602A"],
  ["CSV", "#1F8A55"],
  ["MD", "#8E4EC6"],
];

/** The picture shown when a Crate link is shared or appears in search results. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg,#F7F6F2 0%,#E9EDFF 100%)", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: "#2747D9", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 38, fontWeight: 700 }}>C</div>
          <div style={{ fontSize: 44, fontWeight: 700, color: "#0A0A0A", letterSpacing: -1 }}>Crate</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 68, fontWeight: 700, color: "#0A0A0A", letterSpacing: -2.5, lineHeight: 1.04 }}>Every file, open in your browser.</div>
          <div style={{ fontSize: 30, color: "#525252" }}>Open and edit Excel, Word, PDF and PowerPoint. Free, and your files stay on your device.</div>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {CHIPS.map(([label, color]) => (
            <div key={label} style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: "white", border: `2px solid ${color}`, color, fontSize: 26, fontWeight: 700 }}>
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
