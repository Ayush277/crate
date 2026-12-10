# Crate --- Product, Design & Engineering Master Brief

> **Product:** Crate\
> **Tagline:** Everything in one workspace.\
> **Platforms:** Web browser + macOS desktop\
> **Primary visual reference:** https://accretion.framer.ai/\
> **Budget constraint:** ₹0 mandatory spend for initial development and
> local-first release\
> **Purpose:** Source of truth for Claude across product discovery,
> design, implementation, testing and documentation.

------------------------------------------------------------------------

## 1. Product definition

Crate is a unified productivity and file workspace. It brings file
management, office-style tools, document management, and universal file
viewing/editing into one consistent product experience.

Users should be able to open, organize, view, create and edit supported
files through one workspace, instead of switching between unrelated
applications.

Crate covers all five product categories:

1.  **Productivity Software**
2.  **Office Suite**
3.  **Document Management System (DMS)**
4.  **Universal File Viewer and Editor**
5.  **Cross-platform SaaS Application**

Initial target platforms:

-   **Web:** Modern desktop browsers first, with responsive layouts for
    smaller screens.
-   **macOS:** Desktop application using Tauri and the shared frontend.

The initial release must be useful without paid services, paid APIs,
mandatory accounts or cloud infrastructure. Cloud features can be added
later as optional capabilities.

Do not describe Crate as a complete replacement for Microsoft Office or
Google Workspace until feature parity and file compatibility have
actually been achieved. Be precise about supported formats and editing
capabilities.

## 2. Product vision

Create a polished, dependable workspace where a person can bring
different kinds of files and work with them in a coherent environment.

The experience should feel like a carefully designed commercial product,
not a collection of unrelated demos.

Core principles:

-   One consistent workspace, with purpose-built experiences for each
    file type.
-   Fast file discovery and opening.
-   Strong preview and editing experiences.
-   Local-first file access and processing wherever practical.
-   Optional cloud workspace, sync and sharing later.
-   Predictable file import and export.
-   Keyboard-friendly navigation.
-   Accessibility and responsive behaviour.
-   Privacy, security and clear handling of untrusted files.
-   Zero mandatory operating cost for the initial local-first release.

## 3. Budget and licensing constraints

**Initial development and local-first release budget: ₹0.**

Do not introduce: - Paid APIs. - Paid UI kits or templates. - Paid
software libraries. - Mandatory subscriptions. - Paid cloud hosting or
storage. - Paid authentication providers. - Paid analytics services. -
Services that require a credit card or paid plan to keep core local
features working.

Prefer free and open-source tools, local processing and browser-native
APIs.

Before selecting a dependency, verify: - Current maintenance status. -
Licence and commercial-use permissions. - Free-tier restrictions, if
any. - Browser and Tauri compatibility. - Bundle size and performance. -
File format fidelity and known limitations.

Do not assume that a product is free for commercial use just because its
source code is visible. Review the exact licence and any dual-licensing
terms.

Do not make purchases, activate paid services or create paid
infrastructure without explicit user approval.

## 4. Design reference and design direction

### Primary reference

https://accretion.framer.ai/

Use Accretion as the primary visual and interaction reference for both:

1.  Crate's public marketing website.
2.  Crate's actual application interface.

Study the reference directly before making design decisions. Inspect its
page structure, typography, spacing, alignment, navigation, product
presentation, responsive behaviour, transitions and interaction details.

Accretion is a reference, not a template to copy. Do not reproduce its
branding, text, illustrations, exact layouts or
project-management-specific product concepts. Translate the design
principles into Crate's own identity and workflows.

### Design goals

-   Premium, minimal, modern SaaS quality.
-   Strong typography and deliberate hierarchy.
-   Clear information density: efficient without feeling crowded.
-   Restrained use of colour.
-   Consistent spacing, alignment and component behaviour.
-   Subtle, purposeful motion.
-   Carefully designed empty, loading, error and success states.
-   Light and dark themes.
-   Responsive web experience.
-   A native-feeling macOS desktop experience.

### Avoid generic AI-generated UI

Do not default to: - A generic dashboard with a row of statistic
cards. - Unnecessary gradients, glassmorphism or glowing effects. -
Excessive rounded cards and pill-shaped controls. - Decorative charts
that do not represent useful data. - Oversized headings inside
application screens. - Random icon styles or inconsistent spacing. -
Fake buttons, fake menus or non-functional interactions. - Repeated
feature cards as a substitute for product design.

Every element must serve a real user task. Use realistic sample data and
realistic file names in prototypes.

### Design inspiration by product area

Use these products as secondary references for specific interaction
patterns. Do not copy their complete interfaces.

-   Linear --- hierarchy, navigation, keyboard shortcuts and polished
    interactions.
-   Raycast --- command palette, search and keyboard-first workflows.
-   Arc --- workspace and tab organization.
-   Craft --- document reading and typography.
-   Microsoft Excel --- spreadsheet interaction patterns and information
    density.
-   Finder --- file navigation and macOS conventions.
-   Notion --- flexible content organization and databases.

Research resources: - Mobbin: https://www.mobbin.com/ - Refero:
https://refero.design/ - Awwwards: https://www.awwwards.com/ - Godly:
https://godly.website/ - Lapa Ninja: https://www.lapa.ninja/ - Behance:
https://www.behance.net/ - Laws of UX: https://lawsofux.com/ - Nielsen
Norman Group: https://www.nngroup.com/articles/ - Refactoring UI:
https://www.refactoringui.com/ - Figma Learn:
https://help.figma.com/hc/en-us/categories/360002042553-Learn-design

### Design process --- before implementation

1.  Analyse Accretion and document its design principles.
2.  Propose three distinct visual directions for Crate.
3.  Compare the directions and recommend one.
4.  Define Crate's visual identity and design tokens.
5.  Create a component inventory and interaction rules.
6.  Design the marketing website.
7.  Design the application shell and file manager.
8.  Design each file-specific workspace.
9.  Review desktop, responsive web and macOS behaviour.
10. Only then begin full implementation.

Do not silently skip this process. Ask for approval at major design
checkpoints rather than making large irreversible design decisions.

## 5. Product architecture and modules

Crate has one application shell and multiple specialised workspaces.

### 5.1 Workspace and file manager

Purpose: help users find, organize and open files.

Initial capabilities: - Home / overview. - Recent files. - Starred or
favourites. - Folder navigation. - File-type filters. - Search by file
name and metadata. - Sort by name, type, size and modified date. - Grid
and list views. - Drag-and-drop import. - Multi-select and bulk
actions. - Rename, move, duplicate and delete where supported. - File
details and metadata. - Multi-tab file opening. - Empty, loading,
permission and error states.

Do not imply that a file is safely backed up or synced unless the
operation has succeeded.

### 5.2 Spreadsheet Studio

Initial formats: - XLSX - CSV - XLS, subject to library support - ODS,
subject to library support

Initial capabilities: - Render worksheets and tab navigation where
supported. - Display rows, columns and cell values. - Search within a
sheet. - Sort and filter tabular data. - Resize columns and rows. -
Freeze panes if supported. - Basic cell editing. - Import and export. -
Clear indication of unsupported formulas, formatting or features.

Later capabilities: - Formula bar and formula evaluation. - Cell
formatting. - Multiple chart types. - Pivot-table-like analysis. -
Collaboration and version history.

Potential free-first libraries: - **SheetJS Community Edition** for
spreadsheet parsing and export; verify the current licence and feature
limits. - **Univer Community Edition** for a richer spreadsheet
interface; verify current licence, edition boundaries and commercial-use
terms. - **PapaParse** for CSV parsing.

Important: parsing a workbook is not the same as faithfully editing and
round-tripping it. Test formula, formatting, merged-cell, date, chart
and workbook compatibility. Never claim full Excel compatibility without
evidence.

### 5.3 Document Studio

Initial formats: - DOCX - ODT, subject to library support - TXT -
Markdown

Initial capabilities: - Rich-text editing for Crate-native documents. -
Headings, paragraphs, lists, links and tables. - Undo and redo. -
Autosave with visible save state. - Export to supported formats. -
Reading and previewing imported documents.

Potential libraries: - **Tiptap Community** for the rich-text editor. -
**Mammoth.js** for DOCX-to-HTML extraction/preview; understand that this
is not a full-fidelity DOCX editor. - Browser-native APIs for text files
and downloads.

Important: DOCX import/export fidelity is difficult. Preserve formatting
where supported and disclose unsupported features. Do not silently
discard content or formatting during conversion.

### 5.4 Presentation Studio

Initial formats: - PPTX viewing. - ODP viewing, subject to library
support.

Initial capabilities: - Slide thumbnails and navigation. - Slide canvas
rendering. - Full-screen presentation mode. - Text and image extraction
where practical.

Later: - Native Crate slide creation. - Slide editing. - Export to PPTX.

PptxGenJS is primarily for generating presentations, not a complete PPTX
renderer. Evaluate a suitable rendering or conversion approach for
viewing. Do not claim complete PPTX editing until implemented and
tested.

### 5.5 Developer Studio

Formats: - JSON - XML - YAML - SQL - TXT - LOG - Markdown - Source-code
files, based on supported language list

Capabilities: - Syntax highlighting. - Tree view and raw text view for
structured data. - Search and replace. - Format / prettify. - Validation
with useful errors. - Line numbers. - Copy selected values or paths. -
Large-file handling and virtualisation where necessary.

Potential libraries: - **Monaco Editor** or **CodeMirror** for
editing. - Native JSON parsing. - A maintained YAML parser such as
`yaml`. - A maintained XML parser with safe configuration.

Never execute uploaded code, SQL or scripts automatically.

### 5.6 PDF and Media Studio

Initial capabilities: - PDF rendering and page navigation. - Text search
where available. - Zoom and fit modes. - Page thumbnails. - Image
viewing. - SVG preview with sanitisation. - Audio and video playback for
supported browser codecs. - ZIP archive listing and safe extraction only
if implemented.

Potential libraries: - **PDF.js** for PDF rendering. - **JSZip** for ZIP
inspection and extraction, with resource limits. - Browser-native image,
audio and video APIs.

Later: - PDF annotations and highlights. - Bookmarks. - Media
metadata. - More archive formats.

Do not render unsafe embedded content as trusted HTML.

## 6. File support policy

Maintain a central file-format registry. Each format must declare:

-   Extension and MIME types.
-   Detection rules.
-   Viewer component.
-   Editor component, if available.
-   Import support.
-   Export support.
-   Known limitations.
-   Maximum supported file size.
-   Whether processing is local or server-side.

Use honest support labels: - **View** - **Edit** - **Import** -
**Export** - **Coming later** - **Unsupported**

Do not show a format as editable just because a library can parse it.

File detection should use more than the extension where feasible.
Validate MIME type and file signatures where practical. Treat uploaded
files as untrusted.

## 7. Platforms and shared experience

### Web

-   Next.js application.
-   Modern desktop browsers first.
-   Responsive layouts for tablet and mobile.
-   Browser-based local file opening where supported.
-   Optional cloud account and workspace features later.
-   Clear distinction between local files and cloud files.
-   No required account for local file workflows.

### macOS

-   Tauri desktop shell.
-   Reuse the web frontend and shared components.
-   Native file picker and save dialogs.
-   Drag-and-drop from Finder.
-   Native menu and keyboard shortcut conventions where practical.
-   Clear local-file permissions.
-   App signing and packaging to be addressed before distribution.

Do not fork the product into two independent implementations. Share
business logic, design tokens and UI components wherever practical. Use
platform adapters for native capabilities.

## 8. Recommended zero-cost-first technology stack

  -----------------------------------------------------------------------
  Area                    Preferred technology    Purpose
  ----------------------- ----------------------- -----------------------
  Web framework           Next.js                 Web application and
                                                  routing

  UI                      React + TypeScript      Shared frontend

  Styling                 Tailwind CSS            Design system
                                                  implementation

  Components              Radix UI / shadcn/ui    Accessible primitives,
                                                  customised to Crate

  Desktop                 Tauri                   macOS desktop packaging

  Backend                 Node.js + Express.js    Optional local/API
                                                  service; do not require
                                                  it for every local
                                                  workflow

  Initial database        SQLite                  Local metadata and
                                                  settings

  Database layer          Drizzle or Prisma       Typed data access;
                                                  choose one

  Optional cloud database PostgreSQL              Later hosted workspaces

  Optional cache/jobs     Redis                   Only when
                                                  cloud/background
                                                  workflows require it

  Optional object storage AWS S3                  Later cloud file
                                                  storage

  Spreadsheet             SheetJS Community /     Parsing and spreadsheet
                          Univer Community        UI; verify licences

  CSV                     PapaParse               CSV parsing

  Document editing        Tiptap Community        Crate-native rich-text
                                                  editor

  DOCX preview            Mammoth.js              DOCX
                                                  extraction/preview, not
                                                  full fidelity

  PDF                     PDF.js                  PDF rendering

  Code editor             Monaco Editor or        Code and structured
                          CodeMirror              text editing

  ZIP                     JSZip                   ZIP inspection and
                                                  extraction with limits

  Validation              Zod                     Runtime input
                                                  validation

  Testing                 Vitest, Playwright      Unit and end-to-end
                                                  testing

  Containers              Docker                  Optional reproducible
                                                  services

  Infrastructure          Terraform               Later infrastructure as
                                                  code

  CI/CD                   GitHub Actions          Automated checks and
                                                  builds

  Icons                   Lucide                  Consistent icon system
  -----------------------------------------------------------------------

Use free/open-source dependencies and local storage first. Verify
current licences, especially for libraries with community, enterprise or
dual-licensed editions.

Do not introduce every technology just to increase the stack list. In
particular, PostgreSQL, Redis, S3, Docker and Terraform are not required
for a local-first MVP. Add them only when a real feature needs them.

## 9. Zero-cost-first architecture

### Initial local-first architecture

``` text
                 CRATE
        ┌──────────────────────┐
        │ Web Browser          │
        │ Next.js + React      │
        └──────────┬───────────┘
                   │
        ┌──────────┴───────────┐
        │ Shared UI / Domain   │
        │ Logic / Design       │
        └──────────┬───────────┘
                   │
        ┌──────────┴───────────┐
        │ Tauri macOS Shell    │
        │ Native File Access   │
        └──────────────────────┘

 Local browser file APIs / Native macOS filesystem
             │
      Local metadata store
        (IndexedDB / SQLite)
```

For browser-only local workflows, use browser-supported file APIs such
as file input, drag-and-drop, and File System Access API where
supported. Provide a fallback for browsers without the same
capabilities.

For macOS, use Tauri's native file-system capabilities with explicit
permissions and safe path handling.

### Optional future cloud architecture

``` text
Web / Tauri clients
        │
   Express API
   ┌────┼──────────┐
   │    │          │
Postgres Redis   AWS S3
```

Cloud architecture is a later optional phase. Do not make local file
viewing or editing depend on a hosted API.

## 10. UX requirements

-   Global search should be easy to find.
-   Command palette should support common actions.
-   Keyboard shortcuts should be documented and discoverable.
-   Tabs should make it clear which files are open.
-   Unsaved changes must be visible.
-   Autosave must show saving, saved and failed states.
-   Destructive actions require confirmation or a reliable undo path.
-   Long-running tasks need progress and cancellation where possible.
-   Errors should explain what happened and what the user can do.
-   Empty states should guide users to a useful first action.
-   Use accessible contrast, focus states and semantic controls.
-   Respect reduced-motion preferences.
-   Support both light and dark themes.
-   Clearly indicate whether a file is local or stored in a cloud
    workspace.

## 11. Security, privacy and reliability

Files are untrusted input. Build security into the design from the
beginning.

-   Validate file size, type and signature.
-   Use safe parsing libraries and keep dependencies updated.
-   Never execute uploaded code, macros or scripts.
-   Avoid rendering unsanitised HTML or SVG.
-   Apply safe handling for archive extraction to prevent path traversal
    and archive bombs.
-   Enforce authentication and workspace-level authorisation on future
    server routes.
-   Use short-lived signed URLs for private object storage if cloud
    storage is added.
-   Do not expose AWS credentials in the frontend.
-   Avoid logging file contents or secrets.
-   Provide clear local versus cloud storage indicators.
-   Use secure session and CSRF protections appropriate to the chosen
    architecture.
-   Add rate limits and upload limits if server uploads are implemented.
-   Test malformed and oversized files.
-   Explain retention and deletion behaviour to users.

## 12. Suggested repository structure

Start with a maintainable structure. Adjust it only when there is a
clear reason.

``` text
crate/
├── apps/
│   ├── web/                  # Next.js web app
│   ├── desktop/              # Tauri shell and desktop config
│   └── api/                  # Optional Express API, later
├── packages/
│   ├── ui/                   # Shared UI components
│   ├── design-system/        # Tokens, themes and primitives
│   ├── file-core/            # File detection and shared contracts
│   ├── file-adapters/        # Format-specific adapters
│   ├── editor-spreadsheet/   # Spreadsheet workspace
│   ├── editor-document/     # Document workspace
│   ├── editor-presentation/  # Presentation workspace
│   ├── viewer-pdf/           # PDF viewer
│   ├── editor-code/          # Developer workspace
│   ├── config/               # Shared lint and TypeScript config
│   └── types/                # Shared types and schemas
├── docs/
│   ├── product/
│   ├── design/
│   ├── architecture/
│   └── decisions/
├── scripts/
├── .env.example
├── README.md
└── package.json
```

A monorepo tool such as pnpm workspaces with Turborepo can be
considered. Do not create empty packages just to match this tree;
introduce modules as they are needed.

## 13. Development roadmap

Build in verified milestones. Keep the app runnable after every
milestone.

### Phase 0 --- Product and design discovery

-   Inspect Accretion and document design observations.
-   Propose three Crate design directions.
-   Choose one direction.
-   Define typography, colour, spacing, borders, radii, shadows and
    motion.
-   Create Figma-quality screen specifications or equivalent design
    artefacts.
-   Define responsive behaviour and accessibility rules.

**Exit criteria:** approved design system and core screen designs.

### Phase 1 --- Application foundation

-   Repository and workspace setup.
-   Next.js and TypeScript.
-   Shared design system.
-   Routing and application shell.
-   Theme support.
-   Testing and linting.
-   No paid dependencies.

**Exit criteria:** polished, responsive shell with working navigation
and no placeholder controls.

### Phase 2 --- Local file manager

-   File import and drag-and-drop.
-   File registry and detection.
-   Recent files and favourites.
-   Folder and list/grid views.
-   Search and sorting.
-   File details.
-   Local file handling and metadata persistence.
-   Rename, move and delete where supported by the platform.

**Exit criteria:** users can import, discover, open and manage supported
local files.

### Phase 3 --- Initial local viewers

Implement reliable previews for: - PDF. - Images. - Markdown and text. -
JSON, XML and YAML. - CSV.

**Exit criteria:** supported sample files open correctly, errors are
handled and limitations are documented.

### Phase 4 --- Local editing workspaces

-   Spreadsheet editing for selected supported features.
-   Crate-native rich-text documents.
-   Import/export for selected Office formats.
-   Save-state and recovery behaviour.
-   Explicit warning for unsupported format features.

**Exit criteria:** editing, saving, reopening and exporting are tested
for supported features.

### Phase 5 --- Presentation and additional formats

-   PPTX viewing.
-   Additional document and spreadsheet compatibility.
-   ZIP listing and safe extraction.
-   Audio/video previews.
-   Large-file performance.

### Phase 6 --- macOS application

-   Tauri integration.
-   Native file open/save dialogs.
-   Finder drag-and-drop.
-   Platform-specific menus and shortcuts.
-   App packaging and signing preparation.

### Phase 7 --- Optional cloud workspace

Only after the local-first product is useful: - Accounts and
workspaces. - S3 storage or another verified free/low-cost option. -
PostgreSQL metadata. - Permissions and sharing. - Upload/download
progress. - Version history and deletion rules. - Background jobs if
needed.

Do not add cloud infrastructure if it creates unavoidable costs without
user approval.

### Phase 8 --- Quality and release

-   Automated tests.
-   Security review.
-   Accessibility review.
-   Performance profiling.
-   Browser compatibility.
-   macOS testing.
-   Documentation and release process.

## 14. Testing requirements

Create a test corpus of real sample files for each supported format,
including: - Small and large files. - Empty files. - Malformed files. -
Unicode file names and content. - Different date and number formats. -
Multiple spreadsheet sheets. - Documents with tables and images. - PDFs
with many pages. - Nested JSON and XML. - Files with unsupported
features.

Test: - Correct detection. - Correct rendering. - Editing and save
behaviour. - Import/export round trips. - Data preservation. - Error
messages. - Large-file responsiveness. - Local file permission
boundaries. - Keyboard and accessibility behaviour.

Never claim a format is supported based only on one successful demo
file.

## 15. Product quality bar: real software, not a fake demo

Crate must be a genuinely functional application, even when some
advanced features are not yet implemented.

Every visible primary action must work.

Examples: - Upload must actually read and register the selected file. -
Open must render the real file contents. - Search must search actual
file metadata or document content as specified. - Sorting and filtering
must change the displayed results. - Rename and delete must update the
actual local metadata or file where permission is granted. - Editing
must update a real document model or workbook. - Save must persist
changes. - Export must produce a valid downloadable file. - Theme
switching must change the actual interface. - Tabs must open and close
real workspaces.

Do not: - Use fake file counts or fake analytics. - Display fabricated
cloud-sync status. - Add non-functional buttons. - Use static
screenshots in place of interactive editors. - Pretend a file was saved
when it was not. - Claim a feature is complete when only its UI exists.

If a feature is not implemented, omit it from the active UI or label it
clearly as **Coming soon**. Do not disguise a placeholder as a working
feature.

A feature is complete when: - It has a real user workflow. - Its primary
and failure states work. - It handles realistic data. - It is keyboard
accessible. - It has tests. - It does not silently lose user data. - It
has documented format limitations. - It works in the target browser and
macOS environment.

## 16. Free development and deployment

Initial development should run locally.

-   Development: localhost.
-   Source control: Git and GitHub free tier.
-   Web deployment: optional free-tier provider such as Cloudflare Pages
    or Vercel, after checking current plan limits and terms.
-   Desktop: local Tauri build.
-   Initial persistence: IndexedDB in browser and SQLite/native local
    storage in desktop where appropriate.
-   Testing: Vitest and Playwright.
-   Design: Figma free tier or another free design tool.

Do not assume free hosting includes unlimited storage, bandwidth, build
minutes, server functions or commercial usage. Verify current limits
before deployment.

The local-first app must remain usable without deployment or an online
account.

## 17. Resume and portfolio positioning

Suggested project title:

**Crate --- Cross-Platform Productivity & Document Workspace**

Relevant engineering categories: - Full-stack software engineering. -
Product engineering. - Productivity software. - Office suite
development. - Document management. - Universal file viewing and
editing. - Desktop application development. - Cloud and DevOps
engineering, once cloud features are implemented. - Systems design.

Only include features, technologies, performance figures and adoption
metrics that have actually been implemented and measured. Do not invent
user counts, scale, performance improvements or production adoption.

## 18. Instructions for Claude

Work as a senior product designer and senior full-stack engineer. Be
methodical and keep this brief as the source of truth.

### Before coding

1.  Inspect the existing repository. Do not overwrite or restructure
    existing work without understanding it.
2.  Inspect the Accretion reference website.
3.  Summarise the design observations.
4.  Present three distinct design directions for Crate.
5.  Recommend one direction with reasons.
6.  Define the design system and core application screens.
7.  Identify technical risks, especially Office file compatibility and
    dependency licensing.
8.  Propose an implementation plan with testable milestones.
9.  Identify any dependency that may incur a cost and propose a free
    alternative.

### During implementation

-   Build one milestone at a time.
-   Keep the project runnable.
-   Use TypeScript strictly.
-   Prefer small, composable components.
-   Separate file-format adapters from UI.
-   Use realistic data.
-   Implement interactions rather than drawing static controls.
-   Add loading, empty, error and success states.
-   Test before marking a milestone complete.
-   Update documentation and decisions.
-   Explain important trade-offs.
-   Ask before major product or architecture changes.
-   Keep the initial product usable without accounts, paid APIs or cloud
    services.

### Never

-   Generate a generic SaaS dashboard and call it finished.
-   Copy Accretion's branding or exact page.
-   Claim support for a format without testing it.
-   Use fake buttons or non-functional controls.
-   Silently discard unsupported file content.
-   Put secrets in client-side code.
-   Execute untrusted file content.
-   Invent project metrics or user adoption.
-   Introduce paid services or subscriptions without explicit approval.

### First task

Do not start by generating the entire application.

Start with **Phase 0: Product and design discovery**. Inspect the
Accretion reference, study the product requirements in this brief, and
return:

1.  Design analysis of Accretion.
2.  Three original visual directions for Crate.
3.  A recommended direction.
4.  A draft design token system.
5.  Marketing website sitemap.
6.  Application information architecture.
7.  Core screen specifications.
8.  Technical risks and free/open-source library evaluation plan.
9.  A phased implementation plan that respects the ₹0 initial budget.

Wait for design approval before implementing the full frontend.

------------------------------------------------------------------------

## 19. Definition of success

Crate succeeds as an initial release when a user can open the web app or
macOS app, bring in supported local files, find them in a coherent
workspace, preview them in a polished format-specific interface, and
edit/save/export the formats explicitly supported by that release ---
without requiring a paid API, subscription, cloud service or online
account.

The product should feel like one cohesive application across web and
macOS, while respecting the distinct interaction patterns of each file
type and platform.
