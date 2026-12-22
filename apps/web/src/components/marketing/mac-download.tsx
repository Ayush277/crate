import { MAC_DOWNLOAD, MAC_SIZE } from "@/lib/mac-app";
import { DownloadButton } from "./download-button";

/** The Mac app itself: a plain link to the file. */
export function MacDownload() {
  return (
    <DownloadButton href={MAC_DOWNLOAD} size="lg" note={<>Free · {MAC_SIZE} · Apple silicon</>}>
      Download for Mac
    </DownloadButton>
  );
}
