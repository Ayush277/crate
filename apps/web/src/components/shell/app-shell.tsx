"use client";

import { IconPickerHost } from "@/components/library/custom-icon";
import { MeetingNotesHost } from "@/components/meetings/meeting-notes";
import { Welcome } from "./welcome";
import { PlannerReminders } from "@/components/planner/reminders";
import { HoverNames } from "./hover-names";
import { DefaultAppPrompt } from "@/components/desktop/default-apps";
import { UpdatePrompt } from "@/components/desktop/update-prompt";
import { LaunchFiles } from "./launch-files";
import { PointerFx } from "@/components/motion/pointer-fx";
import { CommandPalette, cx, Dialog, Kbd, ToastProvider, TooltipProvider } from "@crate/ui";
import * as RD from "@radix-ui/react-dialog";
import { useEffect, useRef, type ReactNode } from "react";
import { hrefParam } from "@/lib/places";
import { getShortcut, shortcuts, shortcutKeys } from "@/lib/shortcuts";
import { LibraryProvider } from "@/components/library/library-context";
import { LibraryUIProvider } from "@/components/library/library-ui";
import { ConnectionsProvider } from "@/components/connections/connections-context";
import { TextIndexProvider } from "@/components/search/text-index";
import { ShellProvider, useShell } from "./shell-context";
import { AccountProvider } from "@/components/account/account-context";
import { BackupProvider } from "@/components/backup/backup-context";
import { SampleProvider } from "@/components/onboarding/sample";
import { SyncProvider } from "@/components/sync/sync-context";
import { Sidebar } from "./sidebar";
import { TabStrip } from "./tab-strip";
import { TitleBar } from "./title-bar";
import { useContentResults, useGlobalShortcuts, usePaletteItems } from "./use-commands";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={500} skipDelayDuration={200}>
      <ToastProvider>
        <LibraryProvider>
          <ShellProvider>
            <AccountProvider>
            <SyncProvider>
            <TextIndexProvider>
              <LibraryUIProvider>
                <ConnectionsProvider>
                  <BackupProvider>
                    <SampleProvider>
                      <ShellFrame>{children}</ShellFrame>
                    </SampleProvider>
                  </BackupProvider>
                </ConnectionsProvider>
              </LibraryUIProvider>
            </TextIndexProvider>
            </SyncProvider>
            </AccountProvider>
          </ShellProvider>
        </LibraryProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { prefs, overlay, setOverlay, tabs, focus, setFocus, reading, setReading, path, href } = useShell();
  // Screen readers and the browser's spell check follow the page's language.
  useEffect(() => {
    document.documentElement.lang = prefs.language;
  }, [prefs.language]);
  const mainRef = useRef<HTMLElement>(null);
  // A different page (or another file or folder): start at the top and let it rise in, instead of
  // keeping the last page's scroll position and snapping.
  const pageKey = `${path}|${hrefParam(href, "id") ?? ""}|${hrefParam(href, "folder") ?? ""}|${hrefParam(href, "c") ?? ""}`;
  const lastKey = useRef(pageKey);
  useEffect(() => {
    if (lastKey.current === pageKey) return;
    lastKey.current = pageKey;
    const el = mainRef.current;
    if (!el) return;
    el.scrollTop = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.firstElementChild?.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  }, [pageKey]);
  useGlobalShortcuts();
  const items = usePaletteItems();
  const searchInside = useContentResults();

  // Focus and read mode belong to the open file: leaving the file page leaves them.
  const onFile = path.startsWith("/app/file/");
  useEffect(() => {
    if (focus && !onFile) setFocus(false);
    if (reading && !onFile) setReading(false);
  }, [focus, onFile, setFocus, reading, setReading]);

  // Escape leaves focus mode, unless something else (a dialog, a menu, a field) uses it first.
  useEffect(() => {
    if (!focus || reading) return; // Read mode has its own Escape.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || overlay) return;
      const el = document.activeElement;
      if (el && (el.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]") || document.querySelector("[role=dialog], [role=menu]"))) return;
      setFocus(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, reading, overlay, setFocus]);

  const bare = focus || reading;
  return (
    <div className="flex h-dvh overflow-hidden bg-app text-ink">
      <PointerFx />
      <HoverNames />
      <LaunchFiles />
      <DefaultAppPrompt />
      <UpdatePrompt />
      {/* No smoothed scrolling in the app: it measured each panel once, so a page that grew after it
          was first scrolled (Home filling in its files) could stop scrolling. Native scrolling is
          already smooth on trackpads and mice. The website keeps its smoothing. */}
      <a
        href="#main"
        className="sr-only z-[var(--z-toast)] rounded-sm bg-accent px-3 py-2 text-sm text-accent-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <aside
        className={cx(
          "hidden shrink-0 border-r border-line-subtle md:block",
          bare && "!hidden",
          "w-[var(--sidebar-rail-w)] transition-[width] duration-[var(--motion-slow)] ease-in-out",
          !prefs.sidebarCollapsed && "lg:w-[var(--sidebar-w)]",
        )}
        data-testid="sidebar"
        data-collapsed={prefs.sidebarCollapsed}
      >
        <Sidebar variant="auto" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {bare ? null : (
          <>
            <TitleBar />
            <TabStrip />
          </>
        )}
        <main
          ref={mainRef}
          id="main"
          tabIndex={-1}
          aria-labelledby={`tab-${tabs.activeId}`}
          role="tabpanel"
          className="min-h-0 flex-1 overflow-auto bg-surface outline-none"
        >
          {/* h-full, not min-h-full: file viewers fill this with h-full and scroll inside themselves,
              which only works when this box has a definite height. Taller pages still overflow it
              and scroll in <main>. */}
          <div key={path} className="crate-page-in h-full">
            {children}
          </div>
        </main>
      </div>

      <CommandPalette open={overlay === "palette"} onOpenChange={(o) => setOverlay(o ? "palette" : null)} items={items} search={searchInside} />
      <ShortcutsDialog />
      <MeetingNotesHost />
      <IconPickerHost />
      <NavDrawer />
      <Welcome />
      <PlannerReminders />
    </div>
  );
}

function ShortcutsDialog() {
  const { overlay, setOverlay, mac } = useShell();
  const groups = [...new Set(shortcuts.map((s) => s.group))];
  return (
    <Dialog
      open={overlay === "shortcuts"}
      onOpenChange={(o) => setOverlay(o ? "shortcuts" : null)}
      title="Keyboard shortcuts"
      description={`Press ${shortcutKeys(getShortcut("shortcuts"), mac).join("")} anywhere to open this list.`}
      width={520}
      readable
    >
      <ShortcutTable groups={groups} mac={mac} />
    </Dialog>
  );
}

export function ShortcutTable({ groups, mac }: { groups: readonly string[]; mac: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g}>
          <h3 className="mb-1 text-2xs font-medium text-ink-3">{g}</h3>
          <dl className="divide-y divide-line-subtle">
            {shortcuts
              .filter((s) => s.group === g)
              .map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-4 py-1.5">
                  <dt className="text-sm text-ink">{s.label}</dt>
                  <dd>
                    <Kbd keys={shortcutKeys(s, mac)} />
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** Below 768px the sidebar becomes a drawer. */
function NavDrawer() {
  const { overlay, setOverlay } = useShell();
  return (
    <RD.Root open={overlay === "drawer"} onOpenChange={(o) => setOverlay(o ? "drawer" : null)}>
      <RD.Portal>
        <RD.Overlay className="crate-scrim fixed inset-0 z-[var(--z-overlay)] md:hidden" />
        <RD.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-[var(--z-dialog)] w-[min(280px,85vw)] border-r border-line bg-app shadow-3 outline-none md:hidden data-[state=open]:animate-[crate-fade_var(--motion-base)_var(--ease-out)]"
        >
          <RD.Title className="sr-only">Navigation</RD.Title>
          <Sidebar variant="drawer" />
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
