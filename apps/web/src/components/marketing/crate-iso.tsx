import { FileTypeIcon } from "@crate/ui";
import type { FileFamily } from "@crate/design-system";
import type { CSSProperties } from "react";

/* Drawn at 2:1, the way Crate's logo is: a step along either floor axis moves twice as far across as down. */
const W = 620;
const H = 560;
/** The middle of the lid. */
const MID = { x: 310, y: 176 };
const HALF = 92;
const TALL = 176;

interface Around {
  ext: string;
  family: FileFamily;
  name: string;
  does: string;
  x: number;
  y: number;
}
const AROUND: Around[] = [
  { ext: "xlsx", family: "sheet", name: "Excel", does: "Formulas and charts", x: 98, y: 262 },
  { ext: "docx", family: "doc", name: "Word", does: "Write and comment", x: 522, y: 262 },
  { ext: "pdf", family: "pdf", name: "PDF", does: "Mark up and sign", x: 142, y: 452 },
  { ext: "pptx", family: "slide", name: "PowerPoint", does: "Edit and present", x: 478, y: 452 },
];

const top = (x: number, y: number, w: number) => `M${x} ${y - w / 2} ${x + w} ${y} ${x} ${y + w / 2} ${x - w} ${y}Z`;
const left = (x: number, y: number, w: number, h: number) => `M${x - w} ${y} ${x} ${y + w / 2}V${y + w / 2 + h}L${x - w} ${y + h}Z`;
const right = (x: number, y: number, w: number, h: number) => `M${x + w} ${y} ${x} ${y + w / 2}V${y + w / 2 + h}L${x + w} ${y + h}Z`;

/** From a file's stand to the crate, along the floor: first one axis, then the other. */
function way(a: Around): string {
  const floor = MID.y + TALL;
  const [dx, dy] = [MID.x - a.x, floor - a.y];
  // Solve a.x + 2p - 2q = mid.x and a.y + p + q = floor.
  const p = (dx / 2 + dy) / 2;
  const q = dy - p;
  const first = a.y > floor ? { x: a.x - 2 * q, y: a.y + q } : { x: a.x + 2 * p, y: a.y + p };
  return `M${a.x} ${a.y}L${first.x} ${first.y}L${MID.x} ${floor}`;
}

/** Crate's box made of light, with the four kinds of file people have most running into it. A picture; the words beside it say the same. */
export function CrateIso() {
  const { x, y } = MID;
  const lines = Array.from({ length: 9 }, (_, i) => i - 4);
  return (
    <div aria-hidden className="iso">
      <svg viewBox={`0 0 ${W} ${H}`} fill="none">
        <defs>
          <radialGradient id="iso-floor" cx="310" cy="372" r="300" gradientUnits="userSpaceOnUse" gradientTransform="matrix(1 0 0 0.62 0 141)">
            <stop offset="0" stopColor="#2F5BFF" stopOpacity="0.62" />
            <stop offset="0.5" stopColor="#1A34D8" stopOpacity="0.2" />
            <stop offset="1" stopColor="#1A34D8" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="iso-fade" cx="310" cy="370" r="300" gradientUnits="userSpaceOnUse" gradientTransform="matrix(1 0 0 0.62 0 141)">
            <stop offset="0.35" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <mask id="iso-mask">
            <rect width={W} height={H} fill="url(#iso-fade)" />
          </mask>
          <linearGradient id="iso-left" x1="0" x2="0" y1={y} y2={y + TALL + HALF / 2} gradientUnits="userSpaceOnUse">
            <stop stopColor="#7FA6FF" stopOpacity="0.9" />
            <stop offset="0.45" stopColor="#2F5BFF" stopOpacity="0.72" />
            <stop offset="1" stopColor="#0A1690" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="iso-right" x1="0" x2="0" y1={y} y2={y + TALL + HALF / 2} gradientUnits="userSpaceOnUse">
            <stop stopColor="#4B78FF" stopOpacity="0.85" />
            <stop offset="0.5" stopColor="#1B3BF0" stopOpacity="0.7" />
            <stop offset="1" stopColor="#060D5C" stopOpacity="0.6" />
          </linearGradient>
          <linearGradient id="iso-top" x1={x - HALF} x2={x + HALF} y1={y} y2={y} gradientUnits="userSpaceOnUse">
            <stop stopColor="#DCE8FF" />
            <stop offset="1" stopColor="#86ADFF" />
          </linearGradient>
          <pattern id="iso-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M.5 0V6" stroke="#BCD2FF" strokeOpacity="0.34" />
          </pattern>
          <linearGradient id="iso-stand" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#5E8CFF" stopOpacity="0.55" />
            <stop offset="1" stopColor="#101C6E" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        <rect width={W} height={H} fill="url(#iso-floor)" className="iso-core" />
        <g mask="url(#iso-mask)" stroke="#A9C2FF" strokeOpacity="0.3" strokeDasharray="3 5">
          {lines.map((i) => (
            <path key={`a${i}`} d={`M${310 + i * 76 - 304} ${372 + i * 38 + 152}L${310 + i * 76 + 304} ${372 + i * 38 - 152}`} />
          ))}
          {lines.map((i) => (
            <path key={`b${i}`} d={`M${310 + i * 76 - 304} ${372 - i * 38 - 152}L${310 + i * 76 + 304} ${372 - i * 38 + 152}`} />
          ))}
        </g>

        {AROUND.map((a, i) => (
          <g key={a.name}>
            <path d={way(a)} stroke="#7FA6FF" strokeOpacity="0.5" strokeWidth="1.5" />
            <path d={way(a)} pathLength={100} className="iso-run" style={{ "--i": i } as CSSProperties} stroke="#F2F6FF" strokeWidth="3" strokeLinecap="round" />
          </g>
        ))}

        {/* The crate. */}
        <ellipse cx={x} cy={y + TALL + 30} rx="158" ry="70" fill="#02041A" fillOpacity="0.72" />
        <path d={left(x, y, HALF, TALL)} fill="url(#iso-left)" />
        <path d={right(x, y, HALF, TALL)} fill="url(#iso-right)" />
        <path d={left(x, y, HALF, TALL)} fill="url(#iso-hatch)" />
        <path d={top(x, y, HALF)} fill="url(#iso-top)" />
        {/* The logo's tape across the lid, in Crate's own blue. */}
        <path d={`M${x - HALF / 2} ${y - HALF / 4}L${x + HALF / 2} ${y + HALF / 4}`} stroke="#3F5FF0" strokeWidth="13" />
        <g stroke="#E6EEFF" strokeWidth="2" strokeLinejoin="round">
          <path d={left(x, y, HALF, TALL)} />
          <path d={right(x, y, HALF, TALL)} />
          <path d={top(x, y, HALF)} />
        </g>

        {AROUND.map((a) => (
          <g key={a.name} stroke="#A9C6FF" strokeWidth="1.4" strokeLinejoin="round">
            <path d={left(a.x, a.y, 58, 20)} fill="#0C1A78" fillOpacity="0.85" />
            <path d={right(a.x, a.y, 58, 20)} fill="#070F4C" fillOpacity="0.9" />
            <path d={top(a.x, a.y, 58)} fill="#0A1250" />
            <path d={top(a.x, a.y, 58)} fill="url(#iso-stand)" />
          </g>
        ))}
      </svg>
      {AROUND.map((a, i) => (
        <span key={a.name} className="iso-tag" style={{ left: `${(a.x / W) * 100}%`, top: `${((a.y + 10) / H) * 100}%`, "--i": i } as CSSProperties}>
          <span className="text-[14px] font-semibold text-white">{a.name}</span>
          <span className="mb-2 whitespace-nowrap text-[12px] text-white/70 max-sm:hidden">{a.does}</span>
          <FileTypeIcon ext={a.ext} family={a.family} size={46} />
        </span>
      ))}
    </div>
  );
}
