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
  { name: "pptxgenjs", licence: "MIT", url: "https://github.com/gitbrent/PptxGenJS", use: "Making PowerPoint files from documents and templates" },
  { name: "@cantoo/pdf-lib", licence: "MIT", url: "https://github.com/cantoo-scribe/pdf-lib", use: "Exporting annotated PDF copies, filling PDF forms, making PDFs smaller" },
  { name: "@codemirror/*", licence: "MIT", url: "https://github.com/codemirror", use: "Text and code viewing" },
  { name: "@lezer/highlight", licence: "MIT", url: "https://github.com/lezer-parser/highlight", use: "Syntax highlighting" },
  { name: "react-markdown", licence: "MIT", url: "https://github.com/remarkjs/react-markdown", use: "Markdown preview" },
  { name: "remark-gfm", licence: "MIT", url: "https://github.com/remarkjs/remark-gfm", use: "Tables and task lists in Markdown" },
  { name: "yaml", licence: "ISC", url: "https://github.com/eemeli/yaml", use: "YAML parsing" },
  { name: "papaparse", licence: "MIT", url: "https://github.com/mholt/PapaParse", use: "CSV parsing" },
  { name: "@tanstack/react-virtual", licence: "MIT", url: "https://github.com/TanStack/virtual", use: "Large table scrolling" },
  { name: "xlsx", licence: "Apache-2.0", url: "https://git.sheetjs.com/sheetjs/sheetjs", use: "Spreadsheet reading and writing (SheetJS Community Edition)" },
  { name: "@tiptap/*", licence: "MIT", url: "https://github.com/ueberdosis/tiptap", use: "Document editor, including text style, highlight and text alignment" },
  { name: "mammoth", licence: "BSD-2-Clause", url: "https://github.com/mwilliamson/mammoth.js", use: "Word document import" },
  { name: "docx", licence: "MIT", url: "https://github.com/dolanmiu/docx", use: "Word document export" },
  { name: "turndown", licence: "MIT", url: "https://github.com/mixmark-io/turndown", use: "Markdown export" },
  { name: "turndown-plugin-gfm", licence: "MIT", url: "https://github.com/mixmark-io/turndown-plugin-gfm", use: "Tables in Markdown export" },
  { name: "jszip", licence: "MIT (dual-licensed MIT or GPL-3.0; used under MIT)", url: "https://github.com/Stuk/jszip", use: "Inspecting Word and PowerPoint files" },
  { name: "@jvmr/pptx-to-html", licence: "MIT", url: "https://github.com/javier-mora/pptx-to-html", use: "Approximate PowerPoint slide preview" },
  { name: "fflate", licence: "MIT", url: "https://github.com/101arrowz/fflate", use: "Decompressing ZIP entries; packing files into share links" },
  { name: "tesseract.js", licence: "Apache-2.0", url: "https://github.com/naptha/tesseract.js", use: "Reading text in scans and photos (OCR), on this device" },
  { name: "@tesseract.js-data/eng", licence: "MIT", url: "https://github.com/naptha/tessdata", use: "English language data for OCR" },
  { name: "qrcode-generator", licence: "MIT", url: "https://github.com/kazuhikoarase/qrcode-generator", use: "Making QR codes" },
  { name: "jsqr", licence: "Apache-2.0", url: "https://github.com/cozmo/jsQR", use: "Reading QR codes" },
  { name: "libheif-js", licence: "LGPL-3.0", url: "https://github.com/catdad-experiments/libheif-js", use: "Opening iPhone photos (HEIC). An unchanged, separate file, loaded only when a photo needs it" },
  { name: "@anthropic-ai/sdk", licence: "Apache-2.0", url: "https://github.com/anthropics/anthropic-sdk-typescript", use: "Ask and Extract with Claude, only when you add your own API key" },
  { name: "yjs", licence: "MIT", url: "https://github.com/yjs/yjs", use: "Live editing: merges everyone's changes without conflicts" },
  { name: "y-protocols", licence: "MIT", url: "https://github.com/yjs/y-protocols", use: "Live editing: who's here and where their cursor is" },
  { name: "@tiptap/extension-collaboration", licence: "MIT", url: "https://github.com/ueberdosis/tiptap", use: "Live editing in documents" },
  { name: "@tiptap/extension-collaboration-caret", licence: "MIT", url: "https://github.com/ueberdosis/tiptap", use: "Other people's cursors in live documents" },
  { name: "@tiptap/y-tiptap", licence: "MIT", url: "https://github.com/ueberdosis/y-tiptap", use: "Connects documents to the shared live copy" },
  { name: "y-codemirror.next", licence: "MIT", url: "https://github.com/yjs/y-codemirror.next", use: "Live editing in Markdown and text files" },
  { name: "@supabase/supabase-js", licence: "MIT", url: "https://github.com/supabase/supabase-js", use: "Optional sign-in with Google, profiles and feedback, only in builds with an account service" },
  { name: "@vercel/analytics", licence: "MIT", url: "https://github.com/vercel/analytics", use: "Counting page visits on the website (no cookies; paths only)" },
  { name: "@tauri-apps/api", licence: "MIT or Apache-2.0", url: "https://github.com/tauri-apps/tauri", use: "Mac app: talking to the native side" },
  // Rust crates compiled into the Mac app (apps/desktop/src-tauri/Cargo.toml).
  { name: "tauri", licence: "MIT or Apache-2.0", url: "https://github.com/tauri-apps/tauri", use: "Mac app: window, menus and web view" },
  { name: "tauri-plugin-dialog", licence: "MIT or Apache-2.0", url: "https://github.com/tauri-apps/plugins-workspace", use: "Mac app: Open and Save dialogs" },
  { name: "rusqlite", licence: "MIT (bundles SQLite, public domain)", url: "https://github.com/rusqlite/rusqlite", use: "Mac app: library database" },
  { name: "objc2, block2 and Apple framework bindings", licence: "Zlib, MIT or Apache-2.0", url: "https://github.com/madsmtm/objc2", use: "Mac app: asking macOS which app opens each file type" },
  { name: "tar", licence: "MIT or Apache-2.0", url: "https://github.com/alexcrichton/tar-rs", use: "Mac app: unpacking updates" },
  { name: "flate2", licence: "MIT or Apache-2.0", url: "https://github.com/rust-lang/flate2-rs", use: "Mac app: unpacking updates" },
  { name: "sha2", licence: "MIT or Apache-2.0", url: "https://github.com/RustCrypto/hashes", use: "Mac app: checking updates" },
  { name: "base64", licence: "MIT or Apache-2.0", url: "https://github.com/marshallpierce/rust-base64", use: "Mac app: checking updates" },
  { name: "serde", licence: "MIT or Apache-2.0", url: "https://github.com/serde-rs/serde", use: "Mac app: reading and writing records" },
  { name: "serde_json", licence: "MIT or Apache-2.0", url: "https://github.com/serde-rs/json", use: "Mac app: reading and writing records" },
];
