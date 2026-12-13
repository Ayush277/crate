# Crate — Unified Product Feature & Implementation Roadmap

**Document purpose:** A consolidated feature specification for Crate. It combines the feature requests supplied in the conversation with the existing Word and Excel implementation checklist. Treat this as the master backlog: preserve existing working functionality, inspect the current codebase before changing it, and implement features incrementally without replacing stable application flows.

**Product direction:** Crate is a cross-platform workspace for opening, editing, organising, planning, and working with documents and data. It should work well in a browser, on macOS, iPad, phones, and other screen sizes.

## 1. Product-wide requirements

- [ ] Keep the existing application and its working features. Do not rewrite the application or remove existing functionality as a shortcut.
- [ ] Audit the current codebase, architecture, dependencies, data model, and existing editor capabilities before implementation.
- [ ] Build on existing components where practical; avoid creating duplicate editors, duplicate tabs, or competing sources of truth.
- [ ] Use a consistent design system for typography, spacing, buttons, menus, icons, dialogs, toolbars, hover states, focus states, and animations.
- [ ] Support accessible keyboard navigation, visible focus, screen-reader labels, adequate contrast, and reduced-motion preferences.
- [ ] Make features responsive and touch-friendly across desktop, tablet, and mobile.
- [ ] Provide clear empty, loading, error, offline, saving, saved, and conflict states.
- [ ] Add sensible limits and progressive loading for large files and datasets. Do not promise desktop-class capabilities on every mobile device.
- [ ] Keep user data private. Apply authentication, authorisation, secure file handling, validation, and safe rendering to imported content and embedded tools.
- [ ] Add automated tests for important workflows and regression tests before changing existing editor behaviour.
- [ ] Make advanced features discoverable without overcrowding the default interface. Use progressive disclosure and configurable toolbars.

## 2. Workspace, navigation, and Library

### 2.1 Compact navigation

- [ ] Replace an endlessly expanding page tree with a compact four-tab navigation rail:
  - Pages
  - AI Chats
  - Meetings
  - Notifications
- [ ] Provide a full-page **Library** for browsing all files, folders, recent items, favourites, pinned items, and shared content.
- [ ] Include search, sorting, filtering, breadcrumbs, and clear folder navigation in the Library.
- [ ] Allow users to switch between list, grid, and other useful library views.
- [ ] Keep navigation state and recently opened items consistent when moving between editors.

### 2.2 Files, folders, and organisation

- [ ] Support multiple text files in one workspace.
- [ ] Support nested folders, subcategories, and folder-level organisation.
- [ ] Allow users to create, rename, move, duplicate, pin, favourite, archive, and delete files and folders, subject to permissions.
- [ ] Add multi-select in the home and Library views so users can perform bulk actions such as move, archive, and delete.
- [ ] Support custom banners and cover images on files and folders.
- [ ] Support custom file and folder icons, including GIF, PNG, JPG, SVG, and other safe supported formats.
- [ ] Add pinned files that can be opened directly.
- [ ] Add recently opened and recently edited sections.
- [ ] Add an archive state that hides old documents from default views and search while retaining them and allowing restoration. Archiving must not delete content.
- [ ] Make archived content discoverable through an explicit archived filter or view.

### 2.3 Tabs, pinning, and groups

- [ ] Allow users to pin frequently used editor tabs.
- [ ] Support tab groups or clusters with custom names and colours.
- [ ] Allow tabs to be moved between groups.
- [ ] Allow groups to be collapsed and expanded.
- [ ] Preserve open tabs and groups across navigation and, where appropriate, across sessions.
- [ ] Prevent duplicate tabs for the same file unless the user explicitly requests another view.

## 3. Documents, pages, and Notion-inspired workspace features

### 3.1 Page structure and blocks

- [ ] Support block-based documents with text, headings, lists, tables, images, embeds, callouts, code, charts, and other supported blocks.
- [ ] Add collapsible section headings for Heading 1, Heading 2, and Heading 3.
- [ ] Allow users to fold and unfold the content beneath a heading.
- [ ] Support horizontal dividers as document section boundaries.
- [ ] Add inline tabs so one long document can be split into clickable horizontal tabs without requiring nested subpages.
- [ ] Allow blocks and sections to be reordered where the editor supports it.
- [ ] Support reusable blocks or synced content where feasible.
- [ ] Add page-level icons, covers, metadata, and configurable properties.

### 3.2 Performance and long documents

- [ ] Implement block virtualization for long documents: mount and render visible blocks plus a suitable buffer rather than every block at once.
- [ ] Preserve stable editing, selection, cursor position, and scroll position while virtualized blocks mount and unmount.
- [ ] Ensure Cmd/Ctrl + F can search the complete document, including blocks that are currently off-screen.
- [ ] Navigate to and render a matching off-screen block when a search result is selected.
- [ ] Avoid virtualization for short documents when its overhead would make editing worse.

### 3.3 Tables, properties, and views

- [ ] Support structured tables with configurable properties and field types.
- [ ] Add filtered table views and saved views.
- [ ] Add status filter chips above tables and lists, with live counts, for example: `All 24`, `In Progress 6`, `Done 18`.
- [ ] Make status chips perform immediate client-side filtering when the data is already loaded.
- [ ] Support sorting, filtering, grouping, and search in table views.
- [ ] Add up to three configurable summary KPI tiles above a document or table, using supported metrics such as numeric values, relation counts, or target dates.
- [ ] Add subtle one-click copy controls on hover or focus for cell values and metadata such as URLs, email addresses, IDs, and timestamps.
- [ ] Ensure copy controls are also accessible on touch devices through a menu or tap action.
- [ ] Support column-level visibility and permissions for sensitive fields, such as salary or private notes, without requiring users to split one table into multiple tables.
- [ ] Enforce column permissions in the data/API layer, not only by hiding values in the UI.
- [ ] Distinguish between hiding a column for personal view preferences and restricting access to its data.

### 3.4 Multi-widget dashboards

- [ ] Add dashboard pages that combine multiple widgets in a configurable grid.
- [ ] Support up to four widgets per row and up to twelve widgets per dashboard.
- [ ] Support KPI summary cards, live charts, and filtered table views as dashboard widgets.
- [ ] Add a single global filter bar at the top of the dashboard.
- [ ] Apply global filters to compatible widgets and clearly indicate widgets that do not support a selected filter.
- [ ] Allow widgets to be added, removed, resized, rearranged, configured, and saved.
- [ ] Provide useful empty and loading states for widgets.
- [ ] Make dashboard layouts responsive, reducing columns on tablet and mobile.

### 3.5 Interactive custom blocks

- [ ] Support securely embedded custom mini-apps inside pages.
- [ ] Example blocks include drag-and-drop time-boxers, interactive calculators, and small workflow tools.
- [ ] Allow custom blocks to read from and write to explicitly authorised underlying table data.
- [ ] Define a constrained block API for data access, events, permissions, and persistence.
- [ ] Sandbox custom code and validate all input and output.
- [ ] Show users which data a block can access and request permission before granting access.
- [ ] Provide failure isolation so a broken custom block cannot crash or corrupt the parent document.

## 4. AI assistant, reusable Skills, and assistant overlay

### 4.1 Reusable AI Skills

- [ ] Allow users to save recurring AI instructions as reusable Skills.
- [ ] A Skill can be stored as a standalone page or template with a name, description, instructions, and optional input fields.
- [ ] Allow Skills to be invoked through `@skill-name` mentions inside documents and AI chats.
- [ ] Provide a Skill picker, search, edit, duplicate, and delete controls.
- [ ] Show the Skill instructions or a preview before execution where appropriate.
- [ ] Apply access controls to private and shared Skills.
- [ ] Keep Skill execution explicit and transparent; do not silently run a Skill merely because similar text appears.

### 4.2 Built-in assistant overlay

- [ ] When a user selects ChatGPT/GPT or Gemini from Crate's Assistant, open the service in an overlay within Crate rather than creating a new browser tab.
- [ ] Keep the assistant overlay layered above the Crate interface while the user interacts with other parts of Crate.
- [ ] Prevent the overlay from unexpectedly moving behind the main Crate window when another area is clicked.
- [ ] Maintain the assistant session while navigating between files, editors, and sections.
- [ ] When the user selects the same assistant again, focus or reopen the existing instance instead of creating a duplicate tab or session.
- [ ] Reuse the existing assistant instance and preserve its conversation state.
- [ ] Allow the overlay to be minimised, maximised, resized, dragged, and closed.
- [ ] Ensure the overlay does not block normal Crate interactions outside its visible bounds.
- [ ] Provide clear controls for docking, restoring, and reopening the assistant.
- [ ] Handle authentication, third-party embedding restrictions, cookies, and cross-origin limitations honestly. If a provider prevents iframe embedding, provide a supported fallback rather than attempting to bypass provider security.
- [ ] Preserve the user's work if the overlay is closed or minimised.

## 5. Planner, calendar, and quick-creation workspace

- [ ] Add a dedicated Planner page where users can quickly create and manage planning content.
- [ ] Make creating a planner, checklist, schedule, or task list possible with minimal steps.
- [ ] Support daily, weekly, and monthly planning views.
- [ ] Support to-do lists, tasks, priorities, due dates, reminders, recurring tasks, status, and notes.
- [ ] Support drag-and-drop scheduling and time-blocking where practical.
- [ ] Add a simple doodle/freehand area for quick sketches, annotations, and visual notes.
- [ ] Allow users to attach or link relevant Crate files to tasks and planning entries.
- [ ] Provide templates for planners and allow users to create their own.
- [ ] Make Planner usable on touchscreens with tap targets and drag interactions that do not require a mouse.

## 6. Template Studio

- [ ] Create a dedicated Template Studio for all supported Crate file types.
- [ ] Include categories, search, filters, previews, and recently used templates.
- [ ] Allow users to create, edit, duplicate, save, and share custom templates.
- [ ] Provide templates for:
  - To-do lists and checklists
  - Daily planners
  - Weekly planners
  - Monthly planners
  - Journals
  - Habit trackers
  - Meeting notes
  - Study planners
  - Project trackers
  - Budgets
  - Presentations
  - Documents and reports
  - Spreadsheets and dashboards
- [ ] Use a clean, modern visual style inspired by contemporary productivity tools and Framer-like template galleries.
- [ ] Show a preview and explain the file type and included structure before creating from a template.
- [ ] Ensure templates create editable Crate files rather than static preview-only copies.

## 7. Text editor and notebook

- [ ] Support multiple `.txt` and text-based files in one workspace, with folders and subcategories.
- [ ] Upgrade the plain text editor with optional notebook-style rich-text capabilities.
- [ ] Support font family, font size, bold, italic, underline, strikethrough, text colour, and highlighting.
- [ ] Support headings, paragraphs, quotes, lists, numbered lists, and checklists.
- [ ] Support inserting images and tables.
- [ ] Support freehand scribbling, drawing, and annotations.
- [ ] Support links and code blocks where appropriate.
- [ ] Preserve plain-text compatibility when saving or exporting as `.txt`; explain which rich-text features cannot be represented in plain text.
- [ ] Provide a clear distinction between plain text and rich-text/notebook modes.

## 8. Microsoft Word-compatible document editor

### 8.1 Rich text and typography

- [ ] Support font families, including web fonts and safely embedded custom fonts.
- [ ] Support font sizes, bold, italic, underline, strikethrough, subscript, and superscript.
- [ ] Support text colour, highlight/background colour, text effects, and clear formatting.
- [ ] Support paragraph alignment: left, centre, right, and justify.
- [ ] Support line spacing and paragraph spacing before and after.
- [ ] Support first-line and hanging indents, an interactive ruler, and blockquotes.
- [ ] Provide a style gallery: Title, Subtitle, Heading 1–6, Normal, Quote, and custom reusable styles.
- [ ] Provide Format Painter for text and paragraph styles.
- [ ] Include spell checking and practical writing assistance.
- [ ] Include find and replace, with document-wide search.

### 8.2 Page layout and pagination

- [ ] Implement a document pagination engine with visible page boundaries in the browser.
- [ ] Support page sizes including A4, Letter, Legal, and custom dimensions.
- [ ] Support portrait and landscape orientation and custom margins.
- [ ] Support headers and footers.
- [ ] Support different first-page headers/footers and different odd/even page headers/footers.
- [ ] Support dynamic fields such as Page X of Y, date, and author.
- [ ] Support multi-column layouts and section breaks, including Next Page and Continuous.
- [ ] Generate tables of contents, lists of figures, and cross-references.
- [ ] Support footnotes, endnotes, and bibliography/citation management for APA, MLA, Chicago, and IEEE styles.
- [ ] Support watermarks, page borders, and page background colours.

### 8.3 Tables, lists, and rich media

- [ ] Support bulleted, numbered, multilevel nested lists, and interactive checklists.
- [ ] Support advanced tables: add/delete rows and columns, merge/split cells, repeating header rows across pages, borders, shading, auto-fit, and basic table formulas.
- [ ] Insert, crop, resize, rotate, and align images.
- [ ] Support image text wrapping and positioning: inline, square, tight, behind text, and in front of text.
- [ ] Support hyperlinks, bookmarks, and internal document anchors.
- [ ] Support embedded interactive blocks, including live charts linked to the spreadsheet engine, LaTeX/MathML equations, callouts, shapes, and diagrams.
- [ ] Support mail merge by binding document templates to spreadsheet or CSV datasets and batch-generating DOCX or PDF files.

### 8.4 Review, collaboration, and document history

- [ ] Support Track Changes for insertions, deletions, and formatting changes.
- [ ] Allow individual or all changes to be accepted or rejected.
- [ ] Provide Simple Markup and All Markup views.
- [ ] Support margin comments, threaded replies, resolve/reopen, and `@mentions`.
- [ ] Support real-time co-authoring and live cursors where the collaboration backend supports it.
- [ ] Provide Editing, Suggesting, and Viewing modes.
- [ ] Support side-by-side document comparison with redline differences.
- [ ] Provide version history and restore points.

## 9. Microsoft Excel-compatible spreadsheet editor

### 9.1 Core grid and performance

- [ ] Use virtualised grid rendering, with canvas/WebGL where appropriate, to support large worksheets efficiently.
- [ ] Evaluate Web Workers and WebAssembly for calculation work that should not block the UI.
- [ ] Support single-cell, range, and multi-range selection.
- [ ] Support a fill handle and drag-to-fill for numbers, dates, formulas, and recognised patterns; evaluate Flash Fill-style behaviour.
- [ ] Support freeze panes: top row, first column, and custom row/column intersections.
- [ ] Support split panes for independently scrolling regions.
- [ ] Hide and unhide rows, columns, and worksheet tabs.
- [ ] Support row and column resizing, auto-fit, manual resizing, and batch resizing.
- [ ] Provide undo/redo with granular state history.
- [ ] Provide advanced find and replace across values, formulas, and workbooks, including case-sensitive, whole-cell, and regex options where safe.

### 9.2 Formula and calculation engine

- [ ] Provide a formula bar with syntax highlighting, autocomplete, tooltips, and interactive cell-reference picking.
- [ ] Support arithmetic and comparison operators: `+`, `-`, `*`, `/`, `^`, `=`, `<>`, `<`, `>`, `<=`, `>=`.
- [ ] Support math and statistical functions: `SUM`, `AVERAGE`, `COUNT`, `COUNTA`, `MIN`, `MAX`, `ROUND`, `MEDIAN`, `STDEV`, `SUMIFS`, `COUNTIFS`.
- [ ] Support logical functions: `IF`, `IFS`, `AND`, `OR`, `NOT`, `IFERROR`, `SWITCH`.
- [ ] Support lookup and reference functions: `VLOOKUP`, `HLOOKUP`, `XLOOKUP`, `INDEX`, `MATCH`, `OFFSET`, `INDIRECT`.
- [ ] Support dynamic array functions: `FILTER`, `SORT`, `UNIQUE`, `SEQUENCE`, `LET`, `LAMBDA`.
- [ ] Support text and date functions: `CONCAT`, `TEXTJOIN`, `LEFT`, `RIGHT`, `MID`, `LEN`, `TRIM`, `TODAY`, `NOW`, `DATEDIF`, `EOMONTH`.
- [ ] Support financial functions: `NPV`, `IRR`, `PMT`, `FV`, `PV`, `RATE`.
- [ ] Build a dependency graph and incremental recalculation engine.
- [ ] Detect circular references and show understandable formula errors.
- [ ] Document compatibility differences between Crate formulas and Microsoft Excel formulas.

### 9.3 Formatting and styling

- [ ] Support General, Number, Currency, Accounting, Percentage, Fraction, Scientific, Date/Time, and custom number formats.
- [ ] Support font family, font size, bold, italic, underline, strikethrough, and text colour.
- [ ] Support cell fill colours, gradients, and borders with configurable style, thickness, colour, and diagonal borders.
- [ ] Support horizontal/vertical alignment, text rotation, indentation, and wrapping.
- [ ] Support merge/unmerge, including Merge & Centre and Merge Across.
- [ ] Provide Format Painter for cell and range formatting.
- [ ] Support conditional formatting: highlight rules, top/bottom rules, colour scales, data bars, icon sets, and custom formula rules.

### 9.4 Data tools, charts, and analysis

- [ ] Support single-column and multi-column custom sorting.
- [ ] Support auto-filters by value, colour, condition, and search.
- [ ] Support slicers where relevant.
- [ ] Support data validation: dropdowns, cascading dropdowns, whole numbers, decimals, dates, text length, and custom formulas.
- [ ] Support Text to Columns, Remove Duplicates, Goal Seek, and What-If Analysis.
- [ ] Support interactive charts: bar/column, line, pie/doughnut, area, scatter, combo, waterfall, and treemap.
- [ ] Bind charts to dynamic data ranges and update them when source data changes.
- [ ] Support pivot-table-style analysis with drag-and-drop Rows, Columns, Values, and Filters.
- [ ] Add grouping, calculated fields, and Pivot Charts where feasible.
- [ ] Support dashboard views that reuse spreadsheet charts, KPIs, and filtered table views.
- [ ] Consider data connectors for REST APIs, GraphQL, PostgreSQL/MySQL through a secure backend proxy, and CSV/JSON live feeds.
- [ ] Require explicit user authorisation for external data connections and protect credentials on the server.

### 9.5 Automation, collaboration, and file I/O

- [ ] Consider a sandboxed JavaScript/TypeScript macro and automation engine.
- [ ] Provide an Office Scripts-style recorder and code editor only with suitable permissions and execution limits.
- [ ] Consider a secure plugin/add-in SDK using isolated iframes and a constrained PostMessage API.
- [ ] Support real-time multi-user editing with presence indicators, live cursors, and CRDT/OT conflict resolution where supported.
- [ ] Support cell comments, threaded discussions, and `@mentions`.
- [ ] Provide version history, named snapshots, and cell-level edit audit logs.

## 10. PowerPoint editor and Canva-inspired presentation design

### 10.1 Presentation editing

- [ ] Improve the existing PowerPoint editor without replacing working functionality.
- [ ] Add more slide layouts and reusable slide templates.
- [ ] Support advanced text and object formatting.
- [ ] Support animations and slide transitions.
- [ ] Support slide backgrounds, shapes, icons, illustrations, and images.
- [ ] Support image editing, cropping, masking, and positioning.
- [ ] Support object grouping and ungrouping.
- [ ] Support layer ordering and a layer/object panel.
- [ ] Support speaker notes.
- [ ] Improve slide management, including duplicate, delete, reorder, and section organisation.
- [ ] Add slide-level and presentation-level settings.

### 10.2 Canva-inspired design tools

- [ ] Add drag-and-drop elements and direct-manipulation editing.
- [ ] Provide ready-made presentation templates.
- [ ] Provide illustrations, stickers, stock images, icons, and visual components, subject to licensing.
- [ ] Provide typography presets and reusable design styles.
- [ ] Support gradients, backgrounds, and visual effects.
- [ ] Add smart alignment, snapping, spacing guides, and distribution tools.
- [ ] Provide pre-designed slide layouts and editable design components.
- [ ] Support grouping, layers, locking, and multi-select.
- [ ] Make common design actions usable with touch and pointer input.

### 10.3 Instant presentation mode from documents

- [ ] Allow a standard Crate document to be opened in Presentation Mode.
- [ ] Interpret horizontal dividers (`---`) as slide boundaries.
- [ ] Convert document sections into slides without requiring a separate manual formatting pass.
- [ ] Render supported tables, charts, images, and content blocks inside slides.
- [ ] Provide a preview before entering presentation mode.
- [ ] Preserve the original document and its content; presentation mode must not destructively convert the source.
- [ ] Allow users to exit presentation mode and return to the original document.
- [ ] Provide controls for slide navigation and full-screen presentation.

### 10.4 PowerPoint/PDF opening flow

- [ ] When a user opens or transfers a PowerPoint file, ask whether to open it in the PowerPoint editor or convert and open it as a PDF.
- [ ] Provide clear clickable options for both formats.
- [ ] Preserve the original PowerPoint file in either flow.
- [ ] Explain conversion limitations before conversion when formatting, animation, or embedded content may not be preserved.
- [ ] Avoid silently replacing the original file with the converted PDF.

## 11. PDF reader and annotation tools

- [ ] Provide a reliable PDF reader with page navigation, zoom, search, and thumbnails.
- [ ] Add pen/freehand annotation tools.
- [ ] Add highlighting and text or shape annotations where supported.
- [ ] Support selecting, moving, editing, and deleting annotations.
- [ ] Preserve the original PDF unless the user chooses to save an annotated copy or overwrite it.
- [ ] Support exporting or downloading the annotated PDF.
- [ ] Ensure annotation tools work with mouse, stylus, and touch input.
- [ ] Provide responsive page layouts for phone and tablet screens.

## 12. Auto-save, recovery, and version history

- [ ] Implement automatic background saving across all editors.
- [ ] Display clear save states: Saving, Saved, Offline, Save failed, and Conflict.
- [ ] Debounce or batch frequent changes without risking data loss.
- [ ] Persist recoverable drafts and restore unsaved work after refresh or unexpected closure.
- [ ] Provide recovery options for failed saves and interrupted sessions.
- [ ] Provide version history with timestamps and restore options.
- [ ] Allow users to compare versions before restoring.
- [ ] Use conflict handling for edits from multiple devices or collaborators.
- [ ] Do not show a document as Saved until the server or durable local store confirms persistence.

## 13. Human and AI attribution in version history

- [ ] Show version history with clear attribution for changes made by a human user or an AI agent.
- [ ] Provide side-by-side or inline diffs for paragraphs, blocks, spreadsheet cells, and supported properties.
- [ ] Highlight insertions, deletions, and modifications.
- [ ] Identify the actor responsible for each recorded change, with timestamp and relevant context.
- [ ] Distinguish AI-suggested changes from changes actually applied by the user.
- [ ] Record AI attribution only when the application can reliably identify the operation as AI-generated.
- [ ] Allow users to inspect and restore prior versions.
- [ ] Protect audit history from unauthorised modification.

## 14. Theme customisation and visual design

- [ ] Improve buttons throughout Crate with consistent styles, spacing, hover states, focus states, transitions, and interaction feedback.
- [ ] Refine icons, menus, toolbars, dialogs, and contextual controls.
- [ ] Add theme presets inspired by modern design and productivity applications.
- [ ] Support additional light and dark themes.
- [ ] Allow custom primary, secondary, accent, background, sidebar, button, and text colours.
- [ ] Allow users to save custom colour palettes.
- [ ] Ensure custom themes maintain readable contrast and accessible states.
- [ ] Keep the visual system consistent across Word, Excel, PowerPoint, PDF, Planner, Library, and settings.

## 15. First-time onboarding and product tour

- [ ] Add an interactive product tour for first-time users after sign-up.
- [ ] Dim or softly blur the background and highlight important controls one at a time.
- [ ] Use concise explanations and optional sketch-style illustrations.
- [ ] Include Next, Previous, Skip, and Finish actions.
- [ ] Explain the major Crate areas and core workflows.
- [ ] Make the tour replayable from Settings.
- [ ] Allow users to dismiss onboarding without blocking access to the product.
- [ ] Keep onboarding responsive and usable on small screens.

## 16. Mobile, iPad, and cross-device experience

- [ ] Design responsive layouts for desktop, iPad/tablet, and phone.
- [ ] Support portrait and landscape orientations.
- [ ] Adapt the four-tab navigation rail and Library for narrow screens.
- [ ] Use touch-friendly controls and appropriately sized tap targets.
- [ ] Support pinch-to-zoom where it makes sense, especially in PDF and presentation views.
- [ ] Support Apple Pencil/stylus input for drawing and PDF annotation where the platform allows it.
- [ ] Provide mobile-friendly toolbars, menus, dialogs, selection handles, and context menus.
- [ ] Replace hover-only interactions with tap-accessible equivalents.
- [ ] Support on-screen keyboards without hiding the active editor or essential controls.
- [ ] Make spreadsheet selection, editing, formula entry, and navigation practical on touch devices.
- [ ] Make drag-and-drop features usable with touch alternatives.
- [ ] Keep performance, memory use, and battery consumption appropriate for mobile devices.
- [ ] Test on common phone and tablet viewport sizes, browsers, and input methods.
- [ ] Preserve user work when switching orientation, changing apps, or temporarily losing connectivity.

## 17. Import, export, and file compatibility

- [ ] Excel import/export: `.xlsx`, `.xls`, `.csv`, `.ods`, and `.pdf`.
- [ ] Word import/export: `.docx`, `.doc`, `.pdf`, `.rtf`, `.odt`, `.html`, `.md`, and `.txt`.
- [ ] Preserve formatting, formulas, tables, images, links, and supported metadata as accurately as practical.
- [ ] Clearly identify unsupported or partially supported features during import/export.
- [ ] Keep originals intact when converting files.
- [ ] Provide conversion progress, success, and failure states.
- [ ] Validate uploaded files and handle malformed or oversized files safely.
- [ ] Do not execute macros or embedded active content from imported documents by default.
- [ ] Ensure exports are usable outside Crate and do not depend on private Crate-only resources unless explicitly stated.

## 18. Collaboration, permissions, and security

- [ ] Support real-time collaboration where the backend and product plan permit it.
- [ ] Show collaborator presence and live cursors.
- [ ] Support comments, threaded discussions, and `@mentions` in supported editors.
- [ ] Provide document modes such as Editing, Suggesting, and Viewing where relevant.
- [ ] Apply workspace, file, folder, and column-level permissions consistently.
- [ ] Enforce permissions on the server for every read and write operation.
- [ ] Keep private notes, salary fields, credentials, and other restricted data inaccessible to unauthorised users and APIs.
- [ ] Sandbox custom blocks, macros, and plugins.
- [ ] Sanitize imported HTML and user-generated content.
- [ ] Protect external integrations and API credentials.
- [ ] Provide audit logs for important permission and data changes.

## 19. Suggested implementation phases

This is a suggested sequence, not a requirement to build every feature at once. Prioritise a stable foundation and complete vertical workflows.

### Phase 0 — Codebase audit and safeguards

- [ ] Map the current application routes, editors, components, data model, APIs, and persistence.
- [ ] Record which requested features already exist and their current quality.
- [ ] Identify regressions and fragile areas before modifying code.
- [ ] Add or improve tests for current core workflows.
- [ ] Create a feature matrix with statuses: Existing, Needs improvement, Not implemented, Blocked.

### Phase 1 — Core workspace and reliability

- [ ] Library, folders, nested organisation, pinned/recent files, multi-select, and archive.
- [ ] Tab pinning and groups.
- [ ] Consistent UI components and responsive navigation.
- [ ] Auto-save, save indicators, recovery, and basic version history.
- [ ] Mobile and iPad layout foundations.

### Phase 2 — Everyday productivity

- [ ] Text/notebook editor improvements.
- [ ] Planner and doodle tools.
- [ ] Template Studio.
- [ ] Onboarding tour.
- [ ] Theme presets and customisation.
- [ ] PDF reading, pen, and highlighter tools.

### Phase 3 — Document and presentation workflows

- [ ] Word editor improvements and pagination.
- [ ] PowerPoint editing and Canva-inspired design tools.
- [ ] Document-to-presentation mode using `---`.
- [ ] PowerPoint-to-editor/PDF opening choice.
- [ ] Import/export fidelity improvements.

### Phase 4 — Spreadsheet and data workflows

- [ ] Spreadsheet grid, editing, formatting, and core formulas.
- [ ] Sorting, filters, validation, charts, and pivot-style analysis.
- [ ] Dashboards, KPI tiles, and global filters.
- [ ] Performance work for large datasets.

### Phase 5 — Notion-inspired advanced workspace

- [ ] Inline tabs, collapsible headings, block virtualization, and complete search.
- [ ] Status chips with live counts and copy controls.
- [ ] Column visibility and permission model.
- [ ] Multi-widget dashboards.
- [ ] Interactive custom blocks.

### Phase 6 — AI, collaboration, and advanced automation

- [ ] Reusable AI Skills and `@skill` invocation.
- [ ] Persistent assistant overlay with duplicate-session prevention.
- [ ] Human/AI attribution and detailed diffs.
- [ ] Real-time collaboration, comments, mentions, and audit logs.
- [ ] Sandboxed macros, plugins, and external data connectors.

## 20. Definition of done and acceptance criteria

A feature is not complete merely because a button or visual mock-up exists. Mark a feature complete only when the relevant criteria are met:

- [ ] The feature works end-to-end in the actual application.
- [ ] Data persists correctly and survives refresh or reopening.
- [ ] Existing workflows continue to work; no unrelated features have been removed.
- [ ] Loading, empty, error, offline, permission, and success states are handled.
- [ ] Keyboard, pointer, touch, and stylus interactions are supported where relevant.
- [ ] The layout works on desktop, iPad/tablet, and phone where the feature is expected to be available.
- [ ] Accessibility basics are covered.
- [ ] Security and permission checks are enforced beyond the visual layer.
- [ ] Import/export behaviour and limitations are tested where relevant.
- [ ] Unit, integration, and regression tests cover the important behaviour.
- [ ] Performance is acceptable for the intended data and device range.
- [ ] Documentation and user-facing explanations are updated.
- [ ] The feature is tested against real files and realistic workflows, not only sample mock data.

## 21. Implementation instructions for the engineering agent

1. Start by inspecting the existing Crate repository and running the application and its current test suite.
2. Do not rewrite the application from scratch. Do not delete, replace, or simplify existing features unless explicitly approved.
3. Compare the current implementation against every section in this roadmap and create a status report.
4. Identify dependencies and shared foundations before implementing dependent features. For example, dashboards depend on reliable tables and charts; AI attribution depends on a trustworthy change-history model.
5. Implement in small, complete vertical slices. Finish persistence, error handling, responsive behaviour, and tests for a feature before moving on.
6. Reuse the existing architecture and design language unless there is a documented technical reason to change them.
7. Do not use fake buttons, placeholder interactions, hard-coded demo data, or visual-only implementations as evidence that a feature is complete.
8. Do not claim a feature is implemented unless it has been exercised in the running application.
9. Where a requested capability is blocked by browser, provider, licensing, file-format, or platform limitations, document the exact limitation and implement a safe supported fallback.
10. Keep this roadmap as the master checklist. Update task status and implementation notes without deleting requirements. If a requirement needs to be split, retain the original item and add subtasks beneath it.
11. Do not pause for confirmation after every small implementation step. Continue through the agreed scope, while stopping only for genuinely blocking decisions, missing credentials, destructive actions, or changes that require user approval.
12. At the end of each phase, report what changed, files touched, tests run, known limitations, and the next unfinished items.

---

**Master backlog rule:** This document describes the intended feature set, not a claim that every feature is currently implemented. Keep the original requirements visible, track actual implementation status honestly, and prioritise reliability over superficial feature count.
