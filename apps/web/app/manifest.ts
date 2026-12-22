import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION } from "@/lib/seo";

export const dynamic = "force-static";

/** Files Crate offers to open when it's installed as an app: Open with → Crate, or set as the default. */
const OPENS: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.ms-excel.sheet.macroEnabled.12": [".xlsm"],
  "application/vnd.ms-excel": [".xls"],
  "application/vnd.oasis.opendocument.spreadsheet": [".ods"],
  "text/csv": [".csv"],
  "text/tab-separated-values": [".tsv"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/msword": [".doc"],
  "application/vnd.ms-powerpoint": [".ppt"],
  "application/epub+zip": [".epub"],
  "image/heic": [".heic", ".heif"],
  "application/vnd.crate.lock": [".cratelock"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
  "text/markdown": [".md", ".markdown"],
  "text/plain": [".txt", ".log"],
  "application/json": [".json", ".canvas"],
  "application/vnd.crate.plan+json": [".crateplan"],
  "application/vnd.crate.doc+json": [".cratedoc"],
};

/**
 * Makes Crate installable from Chrome and Edge (Mac, Windows, ChromeOS). The installed app opens in its
 * own window behind the crate splash, and files opened with it land in the library and open in a tab
 * (LaunchFiles). `file_handlers`, `launch_handler` and
 * the shape of `share_target` aren't in Next's type yet, hence the cast.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app/",
    name: "Crate",
    short_name: "Crate",
    description: SITE_DESCRIPTION,
    start_url: "/app/",
    scope: "/",
    display: "standalone",
    background_color: "#000000",
    icons: [
      { src: "/icons/crate-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/crate-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
    // Android: Crate in the Share menu. public/share-target.js answers the POST, on the phone itself.
    share_target: {
      action: "/app/share-target/",
      method: "POST",
      enctype: "multipart/form-data",
      params: { title: "title", text: "text", url: "url", files: [{ name: "files", accept: ["*/*"] }] },
    },
    file_handlers: [{ action: "/app/", accept: OPENS }],
    launch_handler: { client_mode: ["focus-existing", "auto"] },
  } as MetadataRoute.Manifest;
}
