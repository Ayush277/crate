import Link from "next/link";
import { STYLES } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates/catalog";
import { TOOL_GROUPS, TOOLS, toolHref, type ToolId } from "@/lib/tools/list";

type Entry = [name: string, href: string];

const tool = (id: ToolId): Entry => [TOOLS.find((t) => t.id === id)!.label, toolHref(id)];
/** The app's own tool groups, so a tool added there shows up here too. */
const tools = (label: string) => (TOOL_GROUPS.find((g) => g.label === label)?.tools ?? []).map(tool);

const GROUPS: { title: string; items: Entry[] }[] = [
  {
    title: "Open and edit",
    items: [
      ["Excel sheets", "/tools/open-excel-online/"],
      ["Word documents", "/tools/open-word-online/"],
      ["PDFs", "/tools/pdf-editor-online/"],
      ["PowerPoint slides", "/tools/open-powerpoint-online/"],
      ["CSV", "/tools/csv-viewer-online/"],
      ["Markdown", "/tools/markdown-editor-online/"],
      ["JSON and code", "/tools/json-viewer-online/"],
      ["Books (EPUB)", "/tools/epub-reader-online/"],
      ["Photos, sound and video", "/features/#edit"],
      ["ZIP archives", "/features/#edit"],
    ],
  },
  { title: "Scan and photos", items: [...tools("Scan and photos"), ["iPhone photos to JPG", "/tools/heic-to-jpg/"], ["Text from a photo", "/tools/image-to-text/"]] },
  { title: "Study", items: [...tools("Study"), ["Read mode", "/features/#read"]] },
  { title: "Work it does for you", items: [...tools("Office work"), ...tools("Money")] },
  { title: "Tidy up and find", items: [...tools("Tidy up"), ["Search inside files", "/features/#find"], ["Tags and ZIP", "/features/#read"]] },
  {
    title: "Send and work together",
    items: [...tools("Send and collect"), ["Share links", "/features/#find"], ["Team folders and approvals", "/app/team/"], ["Edit together, live", "/features/#find"], ["Convert files", "/features/#find"]],
  },
  {
    title: "Plan and connect",
    items: [
      ["Plan your day", "/tools/daily-planner-online/"],
      [`${TEMPLATES.length} templates`, "/features/#canvas"],
      ["Boards from your files", "/app/?example"],
      ["Graph of your files", "/features/#canvas"],
      ["Speak to write", "/features/#canvas"],
      ["Meeting notes", "/features/#canvas"],
      ["Tabs and split view", "/features/#canvas"],
    ],
  },
  {
    title: "Private and yours",
    items: [
      ["Nothing uploaded", "/features/#yours"],
      ["Works offline", "/features/#yours"],
      ["Locked folders", "/tools/password-protect-files/"],
      ["Ask your files", "/features/#find"],
      [`${STYLES.length} styles, plain to Nightfall`, "/features/#yours"],
      ["Four languages", "/features/#yours"],
      ["Mac app", "/download/"],
      ["Browser extension", "/extension/"],
    ],
  },
];

/** Everything Crate does, by name: each one opens the tool, or the page that explains it. */
export function AllFeatures() {
  return (
    <div className="mt-16 grid gap-x-8 gap-y-10 border-t border-white/[0.08] pt-12 sm:grid-cols-2 lg:grid-cols-4">
      {GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h3 className="text-[15px] font-semibold text-white">{g.title}</h3>
          <ul className="mt-3 space-y-0.5">
            {g.items.map(([name, href]) => (
              <li key={name}>
                <Link href={href} className="inline-block rounded-xs py-1 text-[14.5px] text-white/70 underline-offset-4 outline-none transition-colors hover:text-white hover:underline focus-visible:shadow-focus">
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
