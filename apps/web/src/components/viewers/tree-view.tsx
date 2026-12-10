"use client";

import { cx } from "@crate/ui";
import { ChevronRight } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { NodeKind, TreeNode } from "@/lib/viewers/tree";

const PAGE = 500;

/** Children are built once per node, on first expand. */
const childCache = new WeakMap<TreeNode, TreeNode[]>();
function childrenOf(n: TreeNode): TreeNode[] {
  let c = childCache.get(n);
  if (!c) {
    c = n.children();
    childCache.set(n, c);
  }
  return c;
}

interface Row {
  node: TreeNode;
  level: number;
  parent: string | null;
  /** "more" rows load the next page of a large parent's children. */
  more?: { parentId: string; remaining: number };
}

const kindColor: Partial<Record<NodeKind, string>> = {
  string: "text-[color:var(--syntax-string)]",
  number: "text-[color:var(--syntax-number)]",
  boolean: "text-[color:var(--syntax-number)]",
  null: "text-ink-3",
  element: "text-ink-2",
  text: "text-[color:var(--syntax-string)]",
};

/**
 * WAI-ARIA tree: one tab stop; ↑/↓ move, → expands or enters, ← collapses or goes to the parent,
 * Home/End jump, * expands siblings. Children are built only when expanded, 500 at a time.
 */
export function TreeView({ root, label }: { root: TreeNode; label: string }) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([root.id]));
  const [limits, setLimits] = useState<Map<string, number>>(new Map());
  const [focusId, setFocusId] = useState(root.id);
  const refs = useRef(new Map<string, HTMLDivElement>());

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (n: TreeNode, level: number, parent: string | null) => {
      out.push({ node: n, level, parent });
      if (n.childCount && expanded.has(n.id)) {
        const kids = childrenOf(n);
        const limit = limits.get(n.id) ?? PAGE;
        for (const k of kids.slice(0, limit)) walk(k, level + 1, n.id);
        if (kids.length > limit) out.push({ node: { ...n, id: `${n.id}#more` }, level: level + 1, parent: n.id, more: { parentId: n.id, remaining: kids.length - limit } });
      }
    };
    walk(root, 1, null);
    return out;
  }, [root, expanded, limits]);

  const index = Math.max(0, rows.findIndex((r) => r.node.id === focusId));

  const focus = (i: number) => {
    const r = rows[Math.max(0, Math.min(rows.length - 1, i))];
    if (!r) return;
    setFocusId(r.node.id);
    refs.current.get(r.node.id)?.focus();
  };

  const toggle = (id: string, open?: boolean) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (open ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  const showMore = (parentId: string) => setLimits((m) => new Map(m).set(parentId, (m.get(parentId) ?? PAGE) + PAGE));

  const onKey = (e: KeyboardEvent, r: Row, i: number) => {
    const open = expanded.has(r.node.id);
    switch (e.key) {
      case "ArrowDown":
        focus(i + 1);
        break;
      case "ArrowUp":
        focus(i - 1);
        break;
      case "Home":
        focus(0);
        break;
      case "End":
        focus(rows.length - 1);
        break;
      case "ArrowRight":
        if (r.node.childCount && !r.more) {
          if (!open) toggle(r.node.id, true);
          else focus(i + 1);
        }
        break;
      case "ArrowLeft":
        if (r.node.childCount && open && !r.more) toggle(r.node.id, false);
        else if (r.parent) focus(rows.findIndex((x) => x.node.id === r.parent));
        break;
      case "Enter":
      case " ":
        if (r.more) showMore(r.more.parentId);
        else if (r.node.childCount) toggle(r.node.id);
        break;
      case "*": {
        const siblings = rows.filter((x) => x.parent === r.parent && x.node.childCount && !x.more);
        setExpanded((s) => new Set([...s, ...siblings.map((x) => x.node.id)]));
        break;
      }
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <div role="tree" aria-label={label} className="py-2 font-mono text-[13px] leading-[1.7]">
      {rows.map((r, i) => {
        const n = r.node;
        const open = expanded.has(n.id);
        const common = {
          ref: (el: HTMLDivElement | null) => {
            if (el) refs.current.set(n.id, el);
            else refs.current.delete(n.id);
          },
          tabIndex: i === index ? 0 : -1,
          onKeyDown: (e: KeyboardEvent) => onKey(e, r, i),
          onFocus: () => setFocusId(n.id),
          style: { paddingLeft: 8 + (r.level - 1) * 16 },
          className: "flex cursor-default items-center gap-1 whitespace-nowrap pr-4 outline-none hover:bg-hover focus-visible:bg-selected focus-visible:shadow-[inset_2px_0_0_var(--accent)]",
        };
        if (r.more) {
          return (
            <div key={n.id} role="treeitem" aria-level={r.level} aria-selected={false} {...common} onClick={() => showMore(r.more!.parentId)}>
              <span className="w-4" />
              <span className="font-sans text-xs font-medium text-accent">Show {Math.min(PAGE, r.more.remaining).toLocaleString()} more ({r.more.remaining.toLocaleString()} hidden)</span>
            </div>
          );
        }
        return (
          <div
            key={n.id}
            role="treeitem"
            aria-level={r.level}
            aria-selected={i === index}
            aria-expanded={n.childCount ? open : undefined}
            {...common}
            onClick={() => {
              setFocusId(n.id);
              if (n.childCount) toggle(n.id);
            }}
          >
            <span className="grid w-4 shrink-0 place-items-center text-ink-3">
              {n.childCount ? <ChevronRight size={13} aria-hidden className={cx("transition-transform duration-[var(--motion-fast)]", open && "rotate-90")} /> : null}
            </span>
            <span className={cx(n.kind === "element" ? "text-[color:var(--syntax-tag)]" : "text-[color:var(--syntax-property)]")}>{n.label}</span>
            {n.kind !== "element" ? <span className="text-ink-3">:</span> : null}
            <span className={cx("ml-1 truncate", n.childCount ? "font-sans text-xs text-ink-3" : kindColor[n.kind])}>
              {n.kind === "object" ? `{ ${n.summary} }` : n.kind === "array" ? `[ ${n.summary} ]` : n.summary}
            </span>
          </div>
        );
      })}
    </div>
  );
}
