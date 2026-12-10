# Marketing sitemap and application information architecture

## Marketing website

The site is honest by construction: no pricing page (there is nothing to buy), no testimonials or
logo strips until real ones exist, and every format claim links to the format matrix.

```
/                     Home
/formats              Format support matrix (View / Edit / Import / Export / Coming later / Unsupported)
/studios              Overview of the five studios
  /studios/sheets     Spreadsheet Studio
  /studios/docs       Document Studio
  /studios/slides     Presentation Studio
  /studios/pdf-media  PDF & Media Studio
  /studios/developer  Developer Studio
/privacy              Local-first: where files live, what never leaves the device, how deletion works
/download             macOS app (shown as "Coming later" until Phase 6 ships a build)
/shortcuts            Keyboard reference (generated from the app's shortcut registry)
/changelog            Release notes
/open-source          Licences and third-party credits (generated from the dependency list)
→ /app                "Open Crate" — the web app itself
```

### Home page sections

1. **Nav**: wordmark, Formats, Studios, Privacy, Download; primary button "Open Crate". Compacts on scroll.
2. **Hero**: headline ("Everything in one workspace."), one-sentence lead naming the real formats, "Open Crate" + "See supported formats".
3. **Live workspace frame**: a real, scaled-down Crate shell with sample files (rendered from the same components, not a screenshot).
4. **Try a file**: drop any file; Crate's real detector reports format, family, what Crate can do with it, and confirms nothing was uploaded. Local-only.
5. **Five studios**: sticky list on the left, a working fragment of each studio on the right.
6. **Format matrix preview**: top formats with honest labels and "Full matrix →".
7. **Local-first**: where files live, offline, no account; storage indicator explained.
8. **Keyboard**: the ⌘K palette and the six shortcuts people use most.
9. **macOS**: same app, native file dialogs and Finder drag-and-drop (status shown honestly).
10. **FAQ** (real questions: Is it free? Where are my files stored? Can it replace Office? What happens if I clear browser data?).
11. **Footer**: links, licences, source repository.

## Application

### Shell regions

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Title bar: ◀ ▶  breadcrumb             ⌘K Search…          ☾  ⚙         │
├────────────┬────────────────────────────────────────────────┬───────────┤
│ Sidebar    │ Tab strip: Home │ Q3 invoices.xlsx ● │ Lease.pdf │           │
│            ├────────────────────────────────────────────────┤ Inspector │
│ Home       │ Toolbar (context: library or studio)           │ (⌘I)      │
│ Recent     ├────────────────────────────────────────────────┤ details,   │
│ Starred    │                                                │ format     │
│ Library    │ Main: library view or file workspace           │ support,   │
│ ─ Types ─  │                                                │ limits     │
│ Folders    │                                                │           │
│ Trash      ├────────────────────────────────────────────────┤           │
│ Storage ▮▮ │ Status: Saved · 1,204 rows · UTF-8 · Local      │           │
└────────────┴────────────────────────────────────────────────┴───────────┘
```

### Routes (client-side; Next.js static export so the same build runs in Tauri)

| Route | Screen |
|---|---|
| `/app` | Home: drop zone, recent, starred, continue-where-you-left-off |
| `/app/recent` | Recently opened |
| `/app/starred` | Starred |
| `/app/library?type=&q=&sort=&view=` | All files with filters, search, sort, list/grid |
| `/app/folder/[id]` | Folder contents |
| `/app/trash` | Trash (restore / delete forever) |
| `/app/file/[id]` | File workspace; studio chosen by the format registry |
| `/app/settings/[section]` | Appearance, Storage, Shortcuts, Formats, About & licences |

Open tabs are part of app state (persisted), not routes; the active tab's file id is in the URL.

### Navigation model

- **Sidebar** for places (Home, Recent, Starred, Library, Folders, Trash) and type filters (Spreadsheets,
  Documents, Presentations, PDFs, Code & data, Media, Archives). Counts are real.
- **Tabs** for open files. Unsaved = dot; failed save = red dot with tooltip. Middle-click/⌘W closes; ⌘⇧T reopens.
- **⌘K palette** for everything: open file by name, run command, switch theme, go to setting.
- **Inspector** for details of the selected file (format, size, dates, location, support labels, known limitations).

### Core objects

| Object | Key fields |
|---|---|
| `FileRecord` | id, name, extension, detectedFormatId, mime, size, sha256, createdAt, modifiedAt, openedAt, starred, folderId, trashedAt, storage: `opfs` \| `fs-handle` \| `native-path`, revision |
| `Folder` | id, name, parentId, createdAt |
| `FormatDescriptor` | id, extensions, mimes, signature test, family, viewer, editor?, import, export, limitations[], maxSize, processing: `local` |
| `OpenTab` | fileId, studio state (scroll, selection, zoom), dirty, saveState |
| `Settings` | theme, density, rowHeight, shortcuts overrides |

### Storage (local-first)

- **Web:** metadata in IndexedDB; file bytes in the Origin Private File System (OPFS). Optional
  "Link a folder" via File System Access API in Chromium browsers only, clearly labelled.
  Call `navigator.storage.persist()` and show the real quota from `navigator.storage.estimate()`.
  The UI states plainly: "Stored in this browser. Clearing site data deletes these files."
- **macOS (Tauri):** metadata in SQLite; files stay where they are on disk (paths + bookmarks), opened
  through native dialogs with scoped permissions. "Import a copy" is an explicit alternative.
