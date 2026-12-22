import { onDesktop } from "./desktop/native";

/** Whether this browser or the Mac app can make Crate fill the screen. iPhone Safari can't. */
export function canFullscreen(): boolean {
  return onDesktop() || (typeof document !== "undefined" && !!document.fullscreenEnabled);
}

export function isFullscreen(): boolean {
  return typeof document !== "undefined" && !!document.fullscreenElement;
}

/** Fills the screen if it doesn't already. True when this call is what did it. */
export async function enterFullscreen(): Promise<boolean> {
  try {
    if (onDesktop()) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const w = getCurrentWindow();
      if (await w.isFullscreen()) return false;
      await w.setFullscreen(true);
      return true;
    }
    if (!document.fullscreenEnabled || document.fullscreenElement) return false;
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false; // The browser said no: the page still fills the window.
  }
}

export async function leaveFullscreen(): Promise<void> {
  try {
    if (onDesktop()) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().setFullscreen(false);
    } else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* Already left. */
  }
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
