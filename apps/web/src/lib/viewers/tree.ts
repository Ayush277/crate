/** A lazily expanded tree over parsed JSON/YAML values and XML documents. */

export type NodeKind = "object" | "array" | "string" | "number" | "boolean" | "null" | "element" | "text" | "other";

export interface TreeNode {
  id: string;
  /** Key, index or tag name. */
  label: string;
  kind: NodeKind;
  /** Short one-line preview of the value. */
  summary: string;
  childCount: number;
  children: () => TreeNode[];
}

const MAX_PREVIEW = 120;
const clip = (s: string) => (s.length > MAX_PREVIEW ? `${s.slice(0, MAX_PREVIEW)}…` : s);

function kindOf(v: unknown): NodeKind {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return "array";
  const t = typeof v;
  if (t === "object") return v instanceof Date ? "string" : "object";
  if (t === "string" || t === "number" || t === "boolean") return t;
  if (t === "bigint") return "number";
  return "other";
}

export function valueNode(label: string, v: unknown, id = "$"): TreeNode {
  const kind = kindOf(v);
  if (kind === "array") {
    const a = v as unknown[];
    return { id, label, kind, summary: `${a.length} ${a.length === 1 ? "item" : "items"}`, childCount: a.length, children: () => a.map((x, i) => valueNode(String(i), x, `${id}.${i}`)) };
  }
  if (kind === "object" && !(v instanceof Date)) {
    const entries = v instanceof Map ? [...v.entries()].map(([k, x]) => [String(k), x] as const) : Object.entries(v as Record<string, unknown>);
    return { id, label, kind, summary: `${entries.length} ${entries.length === 1 ? "key" : "keys"}`, childCount: entries.length, children: () => entries.map(([k, x], i) => valueNode(k, x, `${id}.${i}`)) };
  }
  const summary = kind === "string" ? JSON.stringify(v instanceof Date ? v.toISOString() : v) : kind === "null" ? "null" : String(v);
  return { id, label, kind, summary: clip(summary), childCount: 0, children: () => [] };
}

export function xmlNode(el: Element, id = "$"): TreeNode {
  const attrs = [...el.attributes].map((a) => `${a.name}="${a.value}"`).join(" ");
  const kids = [...el.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.textContent?.trim()) || n.nodeType === 4);
  const onlyText = kids.length === 1 && kids[0]!.nodeType !== 1;
  const text = onlyText ? (kids[0]!.textContent ?? "").trim() : "";
  return {
    id,
    label: el.tagName,
    kind: "element",
    summary: clip([attrs, text && JSON.stringify(text)].filter(Boolean).join("  ")),
    childCount: onlyText ? 0 : kids.length,
    children: () =>
      onlyText
        ? []
        : kids.map((n, i) =>
            n.nodeType === 1
              ? xmlNode(n as Element, `${id}.${i}`)
              : { id: `${id}.${i}`, label: n.nodeType === 4 ? "#cdata" : "#text", kind: "text" as const, summary: clip(JSON.stringify((n.textContent ?? "").trim())), childCount: 0, children: () => [] },
          ),
  };
}
