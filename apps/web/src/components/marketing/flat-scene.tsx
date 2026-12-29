/** One moment of the example's video, drawn: the cupboard under a kitchen sink, open, with water on the floor. */
export function FlatScene({ marked = false }: { marked?: boolean }) {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className="block size-full" role="img" aria-label="Water on the floor under a kitchen sink">
      <rect width="320" height="180" fill="#d9d2c5" />
      <path d="M0 0h320v78H0z" fill="#e9e4da" />
      <path d="M0 26h320M0 52h320M40 0v78M80 0v78M120 0v78M160 0v78M200 0v78M240 0v78M280 0v78" stroke="#d3ccbf" />
      <rect y="148" width="320" height="32" fill="#a98b6d" />
      <path d="M0 160h320M60 148v32M150 148v32M230 148v32" stroke="#94785c" />
      <path d="M152 78V46a13 13 0 0 1 26 0v8" fill="none" stroke="#8d949b" strokeWidth="6" strokeLinecap="round" />
      <rect x="30" y="76" width="260" height="10" rx="2" fill="#5b5f66" />
      <rect x="38" y="86" width="244" height="62" fill="#f4f1ea" />
      <rect x="112" y="90" width="96" height="58" fill="#3c3a38" />
      <path d="M160 88v22q0 12 12 12t12 12v14" fill="none" stroke="#b9bfc5" strokeWidth="7" />
      <path d="M208 90l30 6v58l-30-6z" fill="#e4dfd4" />
      <circle cx="231" cy="122" r="2.5" fill="#5b5f66" />
      <rect x="46" y="92" width="58" height="50" fill="none" stroke="#dcd6ca" />
      <circle cx="98" cy="117" r="2.5" fill="#5b5f66" />
      <path d="M176 128c-3 5-4 7-4 9a4 4 0 0 0 8 0c0-2-1-4-4-9z" fill="#6fb7e9" />
      <path d="M126 156c10-9 34-10 58-9s44 3 46 10-22 12-52 12-62-4-52-13z" fill="#6fb7e9" opacity="0.85" />
      <path d="M146 157c12-4 30-4 42-3" stroke="#d8efff" strokeWidth="2" strokeLinecap="round" fill="none" />
      {marked ? <ellipse cx="178" cy="150" rx="66" ry="25" fill="none" stroke="#ff5a4f" strokeWidth="3" /> : null}
    </svg>
  );
}
