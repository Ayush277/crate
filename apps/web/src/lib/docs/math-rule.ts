import { Extension, InputRule } from "@tiptap/core";
import { calculate, formatResult, trailingExpression } from "./math";

/** Type a sum then "=" (e.g. "1250 × 12 =") and the answer is written after it. ⌘Z takes it back. */
export const MathAnswer = Extension.create({
  name: "mathAnswer",
  addInputRules() {
    return [
      new InputRule({
        find: /([\d.(][^=\n]*[\d)])\s*=$/,
        handler: ({ state, range, match }) => {
          const expr = trailingExpression(match[1] ?? "");
          if (!expr) return null;
          const v = calculate(expr);
          if (v === null) return null;
          const spaced = / =$/.test(match[0] ?? "");
          // The typed "=" isn't in the document yet: write it and the answer at the cursor.
          state.tr.insertText(spaced ? `= ${formatResult(v)}` : `=${formatResult(v)}`, range.to, range.to);
        },
      }),
    ];
  },
});
