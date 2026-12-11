//! The assistant panel's browser. ChatGPT, Gemini and Claude refuse to be shown inside another
//! web page, so in the browser build Crate can only open them in a window beside it. In the Mac
//! app they open in a real browser view placed over the panel, inside Crate's own window.
//!
//! That view shows only those three sites (and the sign-in pages they send you to). It has no
//! access to Crate's commands: capabilities apply to Crate's own pages, never to remote sites.

use serde::Deserialize;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, Runtime, Url, WebviewBuilder, WebviewUrl};

const LABEL: &str = "assistant";

/// Where the panel may start. Navigation inside the view is left to the site (sign-in flows hop
/// between several hosts), but Crate only ever opens these.
fn allowed(url: &Url) -> bool {
    url.scheme() == "https" && matches!(url.host_str(), Some("chatgpt.com" | "gemini.google.com" | "claude.ai" | "www.perplexity.ai" | "copilot.microsoft.com"))
}

#[derive(Deserialize)]
pub struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

fn place<R: Runtime>(view: &tauri::Webview<R>, b: &Bounds) -> Result<(), String> {
    view.set_position(LogicalPosition::new(b.x, b.y)).map_err(|e| e.to_string())?;
    view.set_size(LogicalSize::new(b.width.max(1.0), b.height.max(1.0))).map_err(|e| e.to_string())
}

/// Opens (or switches) the assistant view at these bounds, in window coordinates.
#[tauri::command]
pub async fn ai_open<R: Runtime>(app: AppHandle<R>, url: String, bounds: Bounds) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|e| e.to_string())?;
    if !allowed(&url) {
        return Err("Only ChatGPT, Gemini and Claude open in the assistant panel.".into());
    }
    if let Some(view) = app.get_webview(LABEL) {
        if view.url().map(|u| u.host_str() != url.host_str()).unwrap_or(true) {
            view.navigate(url).map_err(|e| e.to_string())?;
        }
        place(&view, &bounds)?;
        return view.show().map_err(|e| e.to_string());
    }
    let window = app.get_window("main").ok_or("Crate's window isn't open.")?;
    let builder = WebviewBuilder::new(LABEL, WebviewUrl::External(url)).on_new_window(|url, _| {
        // Links the assistant opens in a new window go to the default browser, as elsewhere in Crate.
        crate::open_externally(&url);
        NewWindowResponse::Deny
    });
    window
        .add_child(builder, LogicalPosition::new(bounds.x, bounds.y), LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0)))
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Follows the panel when it moves or resizes.
#[tauri::command]
pub async fn ai_bounds<R: Runtime>(app: AppHandle<R>, bounds: Bounds) -> Result<(), String> {
    match app.get_webview(LABEL) {
        Some(view) => place(&view, &bounds),
        None => Ok(()),
    }
}

/// Hides the view (a menu or dialog is open over it, or the panel shows something else).
#[tauri::command]
pub async fn ai_hide<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    match app.get_webview(LABEL) {
        Some(view) => view.hide().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[tauri::command]
pub async fn ai_show<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    match app.get_webview(LABEL) {
        Some(view) => view.show().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[tauri::command]
pub async fn ai_reload<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    match app.get_webview(LABEL) {
        Some(view) => view.reload().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Closes the view; the sites' sign-ins stay in the app's own browser storage.
#[tauri::command]
pub async fn ai_close<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    match app.get_webview(LABEL) {
        Some(view) => view.close().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}
