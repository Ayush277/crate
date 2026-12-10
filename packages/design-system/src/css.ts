import { colors, densities, fileFamilies, scalars, shadows, type Theme } from "./tokens.ts";

const HEADER =
  "/* Generated from src/tokens.ts by `npm run tokens -w @crate/design-system`. Do not edit by hand. */";

function themedBlock(theme: Theme): string {
  const lines: string[] = [];
  for (const [name, v] of Object.entries(colors)) lines.push(`  --${name}: ${v[theme]};`);
  for (const [name, v] of Object.entries(fileFamilies)) lines.push(`  --ff-${name}: ${v[theme]};`);
  for (const [name, v] of Object.entries(shadows)) lines.push(`  --${name}: ${v[theme]};`);
  lines.push(`  --focus-ring: 0 0 0 2px var(--bg-surface), 0 0 0 4px var(--accent);`);
  lines.push(`  color-scheme: ${theme};`);
  return lines.join("\n");
}

/** Builds the tokens stylesheet. Pure, so the test can compare it with the checked-in file. */
export function buildTokensCss(): string {
  const scalarLines = Object.entries(scalars)
    .map(([k, v]) => `  --${k}: ${v};`)
    .join("\n");
  const density = Object.entries(densities)
    .sort(([a], [b]) => (a === "default" ? -1 : b === "default" ? 1 : 0))
    .map(([name, vars]) => {
      const body = Object.entries(vars)
        .map(([k, v]) => `  --${k}: ${v};`)
        .join("\n");
      const sel = name === "default" ? `:root,\n[data-density="default"]` : `[data-density="${name}"]`;
      return `${sel} {\n${body}\n}`;
    })
    .join("\n\n");

  return `${HEADER}

:root {
${scalarLines}
}

${density}

:root,
[data-theme="light"] {
${themedBlock("light")}
}

[data-theme="dark"] {
${themedBlock("dark")}
}

/* No-JS fallback: follow the OS unless a theme was chosen explicitly. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
${themedBlock("dark")
  .split("\n")
  .map((l) => "  " + l)
  .join("\n")}
  }
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --motion-fast: 0ms;
    --motion-base: 80ms;
    --motion-slow: 80ms;
  }
}
`;
}
