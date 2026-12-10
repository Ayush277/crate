import { onDesktop, saveFile } from "./desktop/native";

/** Asks the app shell to show a short message (see LibraryProvider). */
export function notify(message: string, tone: "neutral" | "danger" = "neutral") {
  window.dispatchEvent(new CustomEvent("crate:notice", { detail: { message, tone } }));
}

/**
 * Saves a blob Crate produced (an export): through the browser's download flow, or the Save
 * dialog in the Mac app.
 */
export function downloadBlob(name: string, blob: Blob) {
  if (onDesktop()) {
    saveFile(name, blob).then(
      (saved) => (saved ? notify(`Saved “${name}”.`) : undefined),
      (e: unknown) => notify(e instanceof Error ? e.message : `Couldn't save “${name}”.`, "danger"),
    );
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
