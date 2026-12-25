"use client";

import { LinkButton } from "@/components/link-button";
import { getFormat, uniqueName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, EmptyState, NameText } from "@crate/ui";
import { FileText, LayoutTemplate, NotebookPen, Presentation, Search, Sheet, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useLibrary } from "@/components/library/library-context";
import { AppPage } from "@/components/shell/page";
import { fileActive, folderMap, takenNames } from "@/lib/library/ops";
import { fileHref, markFresh } from "@/lib/places";
import { KIND_INFO, noteTemplateUsed, recentTemplateIds, searchTemplates, TEMPLATE_CATEGORIES, TEMPLATES, type Template, type TemplateCategory, type TemplateKind } from "@/lib/templates/catalog";

const KIND_STYLE: Record<TemplateKind, { icon: typeof FileText; tint: string }> = {
  document: { icon: FileText, tint: "text-[#2747D9] bg-[#2747D9]/10" },
  spreadsheet: { icon: Sheet, tint: "text-[#1f9d55] bg-[#1f9d55]/10" },
  markdown: { icon: NotebookPen, tint: "text-[#8e4ec6] bg-[#8e4ec6]/10" },
  presentation: { icon: Presentation, tint: "text-[#D2602A] bg-[#D2602A]/10" },
};

type Filter = TemplateCategory | "All" | "Yours";

/** The Template Studio: Crate's own templates and the files you saved as templates. */
export function TemplateStudio() {
  const { snapshot, createFile, getBytes, setTemplate } = useLibrary();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [chosen, setChosen] = useState<Template | null>(null);
  // Read after hydration; the server render has no history.
  const recentRaw = useSyncExternalStore(
    () => () => {},
    () => recentTemplateIds().join(","),
    () => "",
  );
  const recent = useMemo(() => (recentRaw ? recentRaw.split(",") : []), [recentRaw]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const yours = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    const q = query.trim().toLowerCase();
    return snapshot.files.filter((f) => f.template && fileActive(fm, f) && (!q || f.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
  }, [snapshot, query]);

  const shown = filter === "Yours" ? [] : searchTemplates(TEMPLATES, query, filter === "All" ? "All" : filter);
  const recentList = recent.map((id) => TEMPLATES.find((t) => t.id === id)).filter((t): t is Template => !!t);

  const open = (file: FileRecord) => {
    markFresh(file.id);
    router.push(fileHref(file.id));
  };

  const createFromBuiltIn = async (t: Template) => {
    setBusy(true);
    setError(null);
    try {
      const name = uniqueName(`${t.name}.${KIND_INFO[t.kind].ext}`, takenNames(snapshot, null));
      const file = await createFile(name, null, await t.build());
      noteTemplateUsed(t.id);
      setChosen(null);
      open(file);
    } catch (e) {
      setError(`Couldn't create it. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const createFromYours = async (f: FileRecord) => {
    setBusy(true);
    setError(null);
    try {
      const bytes = await getBytes(f);
      if (!bytes) throw new Error("The template's contents are missing.");
      const dot = f.name.lastIndexOf(".");
      const base = dot > 0 ? `${f.name.slice(0, dot)} (new)${f.name.slice(dot)}` : `${f.name} (new)`;
      open(await createFile(uniqueName(base, takenNames(snapshot, f.folderId)), f.folderId, bytes));
    } catch (e) {
      setError(`Couldn't create it. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const filters: Filter[] = ["All", ...TEMPLATE_CATEGORIES, "Yours"];

  return (
    <AppPage title="Templates" description="Start from a ready-made document, spreadsheet, presentation or note. Each template makes a normal file you can edit, export and share.">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <span className="sr-only">Search templates</span>
          <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search templates"
            className="h-9 w-full rounded-md border border-line bg-surface pl-8 pr-2 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:shadow-focus"
          />
        </label>
        <div role="group" aria-label="Category" className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cx(
                "h-8 rounded-full px-3 text-xs font-medium outline-none transition-colors focus-visible:shadow-focus",
                filter === f ? "bg-accent text-accent-ink" : "bg-sunken text-ink-2 hover:bg-hover hover:text-ink",
              )}
            >
              {f === "Yours" ? `Your templates${yours.length ? ` (${yours.length})` : ""}` : f}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {filter === "All" && !query && recentList.length ? (
        <section aria-labelledby="tpl-recent" className="mt-6">
          <h3 id="tpl-recent" className="mb-2 text-sm font-semibold text-ink">
            Recently used
          </h3>
          <div className="flex flex-wrap gap-2">
            {recentList.map((t) => {
              const { icon: Icon, tint } = KIND_STYLE[t.kind];
              return (
                <button key={t.id} type="button" onClick={() => setChosen(t)} className="flex items-center gap-2 rounded-md border border-line-subtle bg-surface px-2.5 py-1.5 text-sm outline-none hover:shadow-2 focus-visible:shadow-focus">
                  <span className={cx("grid size-6 place-items-center rounded", tint)}>
                    <Icon size={13} aria-hidden />
                  </span>
                  {t.name}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {filter !== "Yours" ? (
        <section aria-label="Crate templates" className="mt-6">
          {shown.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((t) => (
                <li key={t.id}>
                  <TemplateCard template={t} onChoose={() => setChosen(t)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">No templates match “{query}”.</p>
          )}
        </section>
      ) : null}

      {filter === "All" || filter === "Yours" ? (
        <section aria-labelledby="tpl-yours" className="mt-8">
          <h3 id="tpl-yours" className="mb-1 text-sm font-semibold text-ink">
            Your templates
          </h3>
          <p className="mb-3 text-xs text-ink-3">Right-click any file in your library and choose Save as template. Using one makes a fresh copy next to it; the template stays as it is.</p>
          {yours.length ? (
            <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle bg-surface">
              {yours.map((f) => (
                <li key={f.id} className="flex items-center gap-3 px-3 py-2">
                  <LayoutTemplate size={16} aria-hidden className="shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1">
                    <NameText name={f.name} className="text-sm font-medium text-ink" />
                    <span className="block text-xs text-ink-3">{getFormat(f.formatId).kind}</span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => open(f)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 size={13} aria-hidden />} onClick={() => void setTemplate(f, false)}>
                    Remove
                  </Button>
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => void createFromYours(f)}>
                    Use
                  </Button>
                </li>
              ))}
            </ul>
          ) : filter === "Yours" ? (
            <EmptyState icon={<LayoutTemplate size={20} aria-hidden />} title="No templates of your own yet" actions={<LinkButton href="/app/library/">Go to Library</LinkButton>}>
              Right-click a file in your library and choose Save as template.
            </EmptyState>
          ) : null}
        </section>
      ) : null}

      {chosen ? <TemplatePreview template={chosen} busy={busy} onClose={() => setChosen(null)} onUse={() => void createFromBuiltIn(chosen)} /> : null}
    </AppPage>
  );
}

function Thumb({ template }: { template: Template }) {
  const sheet = template.kind === "spreadsheet";
  return (
    <div aria-hidden className={cx("h-28 overflow-hidden rounded-md border border-line-subtle bg-app p-3", sheet && "font-mono")}>
      {template.preview.map((line, i) =>
        sheet ? (
          <div key={i} className={cx("truncate border-b border-line-subtle py-0.5 text-2xs", i === 0 ? "font-semibold text-ink" : "text-ink-3")}>
            {line}
          </div>
        ) : (
          <div key={i} className={cx("truncate", i === 0 ? "mb-1 text-sm font-semibold text-ink" : "text-2xs leading-5 text-ink-3")}>
            {line}
          </div>
        ),
      )}
    </div>
  );
}

function TemplateCard({ template, onChoose }: { template: Template; onChoose: () => void }) {
  const { icon: Icon, tint } = KIND_STYLE[template.kind];
  return (
    <button
      type="button"
      onClick={onChoose}
      className="group flex h-full w-full flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-3 text-left outline-none transition-[box-shadow,transform] duration-200 hover:shadow-2 focus-visible:shadow-focus"
    >
      <Thumb template={template} />
      <span className="flex items-start gap-2.5">
        <span className={cx("grid size-8 shrink-0 place-items-center rounded-md", tint)}>
          <Icon size={16} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink">{template.name}</span>
          <span className="block text-xs text-ink-3">
            {template.category} · {KIND_INFO[template.kind].label}
          </span>
        </span>
      </span>
      <span className="line-clamp-2 text-xs text-ink-2">{template.description}</span>
    </button>
  );
}

function TemplatePreview({ template, busy, onClose, onUse }: { template: Template; busy: boolean; onClose: () => void; onUse: () => void }) {
  const info = KIND_INFO[template.kind];
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={template.name}
      description={template.description}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={onUse}>
            {busy ? "Creating…" : "Use template"}
          </Button>
        </>
      }
    >
      <Thumb template={template} />
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-3">File type</dt>
        <dd className="text-ink">
          {info.label} <span className="font-mono text-xs text-ink-3">(.{info.ext})</span>
        </dd>
        <dt className="text-ink-3">Creates</dt>
        <dd className="text-ink">
          “{template.name}.{info.ext}” in your Library, ready to edit
        </dd>
      </dl>
      <h4 className="mt-3 text-2xs font-medium text-ink-3">What&apos;s inside</h4>
      <ul className="mt-1 list-disc pl-5 text-sm text-ink-2">
        {template.structure.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </Dialog>
  );
}
