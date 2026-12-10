import { onDesktop } from "./desktop/native";

/** Whether this browser or the Mac app can make Crate fill the screen. iPhone Safari can't. */
export function canFullscreen(): boolean {
  return onDesktop() || (typeof document !== "undefined" && !!document.fullscreenEnabled);
}

export function isFullscreen(): boolean {
  return typeof document !== "undefined" && !!document.fullscreenElement;
}

/** Enters or leaves full screen: the browser's Fullscreen API, or the Mac app's window. */
export async function toggleFullscreen(): Promise<void> {
  if (onDesktop()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const w = getCurrentWindow();
    await w.setFullscreen(!(await w.isFullscreen()));
    return;
  }
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}
