/**
 * Third-party packages shipped in the app bundle, shown in Settings → About and on /open-source.
 * A unit test fails if a runtime dependency is added to any workspace package without an entry here.
 */
export interface LicenceEntry {
  name: string;
  licence: string;
  url: string;
  use: string;
}

export const licences: readonly LicenceEntry[] = [
  { name: "next", licence: "MIT", url: "https://github.com/vercel/next.js", use: "Web framework, static export" },
  { name: "react", licence: "MIT", url: "https://github.com/facebook/react", use: "UI" },
  { name: "react-dom", licence: "MIT", url: "https://github.com/facebook/react", use: "UI" },
  { name: "geist", licence: "SIL OFL 1.1", url: "https://github.com/vercel/geist-font", use: "Geist and Geist Mono typefaces" },
  { name: "lucide-react", licence: "ISC", url: "https://github.com/lucide-icons/lucide", use: "Icons" },
  { name: "idb", licence: "ISC", url: "https://github.com/jakearchibald/idb", use: "IndexedDB storage" },
  { name: "zod", licence: "MIT", url: "https://github.com/colinhacks/zod", use: "Validating stored settings" },
  { name: "cmdk", licence: "MIT", url: "https://github.com/pacocoursey/cmdk", use: "Command palette" },
  { name: "@radix-ui/react-dialog", licence: "MIT", url: "https://github.com/radix-ui/primitives", use: "Dialogs" },
  { name: "@radix-ui/react-dropdown-menu", licence: "MIT", url: "https://github.com/radix-ui/primitives", use: "Menus" },
  { name: "@radix-ui/react-tooltip", licence: "MIT", url: "https://github.com/radix-ui/primitives", use: "Tooltips" },
  { name: "@radix-ui/react-visually-hidden", licence: "MIT", url: "https://github.com/radix-ui/primitives", use: "Screen-reader labels" },
  { name: "pdfjs-dist", licence: "Apache-2.0", url: "https://github.com/mozilla/pdf.js", use: "PDF viewing" },
  { name: "@codemirror/*", licence: "MIT", url: "https://github.com/codemirror", use: "Text and code viewing" },
  { name: "@lezer/highlight", licence: "MIT", url: "https://github.com/lezer-parser/highlight", use: "Syntax highlighting" },
  { name: "react-markdown", licence: "MIT", url: "https://github.com/remarkjs/react-markdown", use: "Markdown preview" },
  { name: "remark-gfm", licence: "MIT", url: "https://github.com/remarkjs/remark-gfm", use: "Tables and task lists in Markdown" },
  { name: "yaml", licence: "ISC", url: "https://github.com/eemeli/yaml", use: "YAML parsing" },
  { name: "papaparse", licence: "MIT", url: "https://github.com/mholt/PapaParse", use: "CSV parsing" },
  { name: "@tanstack/react-virtual", licence: "MIT", url: "https://github.com/TanStack/virtual", use: "Large table scrolling" },
];
