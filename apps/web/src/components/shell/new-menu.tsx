"use client";

import { Button, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@crate/ui";
import { CalendarCheck, ChevronDown, FileText, FileType, FolderPlus, LayoutTemplate, Plus, Presentation, ScanLine, Sheet, Upload, Waypoints } from "lucide-react";
import type { ReactNode } from "react";
import { useLibraryUI, type NewFileKind } from "@/components/library/library-ui";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { SCAN_HREF } from "@/lib/tools/scan-inbox";
import { useT } from "@/lib/i18n";
import { useShell } from "./shell-context";

const KINDS: [NewFileKind, string, typeof FileText][] = [
  ["document", "Document", FileText],
  ["spreadsheet", "Spreadsheet", Sheet],
  ["presentation", "Presentation", Presentation],
  ["organizer", "Organizer", CalendarCheck],
  ["canvas", "Board", Waypoints],
  ["text", "Text file", FileType],
  ["markdown", "Markdown file", FileText],
];

/** Everything you can make or bring in, as one button: on Home, in the Library and in the phone's bar. */
export function NewMenu({ trigger, align = "start" }: { /** The button that opens it, when it isn't the usual one. */ trigger?: ReactNode; align?: "start" | "center" | "end" }) {
  const t = useT();
  const { mac, setOverlay, navigate } = useShell();
  const ui = useLibraryUI();
  const make = (kind: NewFileKind) => () => {
    setOverlay(null);
    ui.createNew(kind);
  };
  return (
    <Menu>
      <MenuTrigger asChild>
        {trigger ?? (
          <Button variant="primary" icon={<Plus size={15} aria-hidden />}>
            {t("New")}
            <ChevronDown size={13} aria-hidden className="ml-0.5 opacity-80" />
          </Button>
        )}
      </MenuTrigger>
      <MenuContent label={t("New")} align={align}>
        {KINDS.map(([kind, label, Icon]) => (
          <MenuItem key={kind} icon={<Icon size={14} aria-hidden />} {...(kind === "document" ? { shortcut: shortcutKeys(getShortcut("newDocument"), mac) } : {})} onSelect={make(kind)}>
            {t(label)}
          </MenuItem>
        ))}
        <MenuItem icon={<ScanLine size={14} aria-hidden />} onSelect={() => (setOverlay(null), navigate(SCAN_HREF))}>
          {t("Scan to PDF")}
        </MenuItem>
        <MenuItem icon={<LayoutTemplate size={14} aria-hidden />} onSelect={() => (setOverlay(null), navigate("/app/templates/"))}>
          {t("From a template")}
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<FolderPlus size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("newFolder"), mac)} onSelect={() => (setOverlay(null), ui.openNewFolder())}>
          {t("Folder")}
        </MenuItem>
        <MenuItem icon={<Upload size={14} aria-hidden />} shortcut={shortcutKeys(getShortcut("addFiles"), mac)} onSelect={() => (setOverlay(null), ui.openAdd())}>
          {t("Add files from this device…")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
