//! Crate for macOS. The window shows the same static web app as the browser build; this file adds
//! what a browser can't do: a library on disk (SQLite + files), native Open and Save dialogs,
//! Finder drops, and a real menu bar.

pub mod ai;
pub mod backups;
pub mod connections;
pub mod copies;
pub mod defaults;
pub mod desk;
pub mod grants;
pub mod originals;
pub mod signin;
pub mod store;
pub mod updates;
#[cfg(target_os = "macos")]
mod mac;
#[cfg(not(target_os = "macos"))]
#[path = "elsewhere.rs"]
mod mac;

use backups::Backups;
use desk::Desk;
use grants::{Grants, Selection};
use originals::{Opened, OpenedSelection, OriginStatus};
use serde_json::Value;
use signin::{DriveReply, SignIn};
use std::path::PathBuf;
use std::sync::Arc;
use store::{Snapshot, Store, StoreError, Usage};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, RunEvent, Runtime, State, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use updates::Updates;

type CmdResult<T> = Result<T, StoreError>;

fn raw_body<'a>(request: &'a Request<'_>) -> CmdResult<&'a [u8]> {
    match request.body() {
        InvokeBody::Raw(data) => Ok(data),
        _ => Err(StoreError::failed("Expected file contents.")),
    }
}

fn header<'a>(request: &'a Request<'_>, name: &str) -> CmdResult<&'a str> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| StoreError::failed(format!("Missing {name}.")))
}

fn failed(message: String) -> StoreError {
    StoreError::failed(message)
}

// ---- Library ---------------------------------------------------------------------------------
// Async so large reads and writes run off the main thread that draws the window.

#[tauri::command]
async fn lib_snapshot(store: State<'_, Store>) -> CmdResult<Snapshot> {
    store.snapshot()
}

#[tauri::command]
async fn lib_put_files(store: State<'_, Store>, records: Vec<Value>) -> CmdResult<()> {
    store.put_files(&records)
}

#[tauri::command]
async fn lib_put_folders(store: State<'_, Store>, records: Vec<Value>) -> CmdResult<()> {
    store.put_folders(&records)
}

#[tauri::command]
async fn lib_get_draft(store: State<'_, Store>, file_id: String) -> CmdResult<Option<Value>> {
    store.get_draft(&file_id)
}

#[tauri::command]
async fn lib_put_draft(store: State<'_, Store>, draft: Value) -> CmdResult<()> {
    store.put_draft(&draft)
}

#[tauri::command]
async fn lib_delete_draft(store: State<'_, Store>, file_id: String) -> CmdResult<()> {
    store.delete_draft(&file_id)
}

#[tauri::command]
async fn lib_get_annotations(store: State<'_, Store>, file_id: String) -> CmdResult<Option<Value>> {
    store.get_annotations(&file_id)
}

#[tauri::command]
async fn lib_put_annotations(store: State<'_, Store>, set: Value) -> CmdResult<()> {
    store.put_annotations(&set)
}

#[tauri::command]
async fn lib_delete_annotations(store: State<'_, Store>, file_id: String) -> CmdResult<()> {
    store.delete_annotations(&file_id)
}

#[tauri::command]
async fn lib_put_bytes(store: State<'_, Store>, request: Request<'_>) -> CmdResult<()> {
    store.put_bytes(header(&request, "x-crate-id")?, raw_body(&request)?)
}

#[tauri::command]
async fn lib_stage_bytes(store: State<'_, Store>, request: Request<'_>) -> CmdResult<()> {
    store.stage_bytes(header(&request, "x-crate-id")?, raw_body(&request)?)
}

#[tauri::command]
async fn lib_commit_content(
    store: State<'_, Store>,
    id: String,
    base_modified_at: f64,
    size: u64,
    sha256: Option<String>,
    now: f64,
) -> CmdResult<Value> {
    store.commit_content(&id, base_modified_at, size, sha256, now)
}

#[tauri::command]
async fn lib_get_bytes(store: State<'_, Store>, id: String) -> CmdResult<Response> {
    store.get_bytes(&id)?.map(Response::new).ok_or(StoreError::NotFound)
}

#[tauri::command]
async fn lib_delete_bytes(store: State<'_, Store>, id: String) -> CmdResult<()> {
    store.delete_bytes(&id)
}

#[tauri::command]
async fn lib_delete_forever(store: State<'_, Store>, file_ids: Vec<String>, folder_ids: Vec<String>) -> CmdResult<()> {
    store.delete_forever(&file_ids, &folder_ids)
}

#[tauri::command]
async fn lib_erase_all(store: State<'_, Store>) -> CmdResult<()> {
    store.erase_all()
}

#[tauri::command]
async fn lib_usage(store: State<'_, Store>) -> CmdResult<Usage> {
    store.usage()
}

/// Shows the library folder in Finder. The path comes from Rust, never from the page.
#[tauri::command]
async fn reveal_library(store: State<'_, Store>) -> CmdResult<()> {
    let path = store.usage()?.path;
    std::process::Command::new("/usr/bin/open").arg(path).spawn().map_err(|e| failed(format!("Couldn't open Finder: {e}")))?;
    Ok(())
}

// ---- Native Open and Save --------------------------------------------------------------------

#[tauri::command]
async fn pick_files<R: Runtime>(app: AppHandle<R>, grants: State<'_, Grants>) -> CmdResult<Selection> {
    let dialog = app.dialog().file().set_title("Add files to Crate");
    let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_pick_files())
        .await
        .map_err(|e| failed(format!("The Open dialog failed: {e}")))?;
    let paths: Vec<PathBuf> = picked.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok()).collect();
    Ok(grants.grant_reads(paths))
}

#[tauri::command]
async fn read_granted(grants: State<'_, Grants>, token: String) -> CmdResult<Response> {
    grants.read(&token).map(Response::new).map_err(failed)
}

/// Asks where to save. Returns a token for `write_granted`, or nothing if the person cancelled.
#[tauri::command]
async fn save_dialog<R: Runtime>(app: AppHandle<R>, grants: State<'_, Grants>, name: String) -> CmdResult<Option<String>> {
    let dialog = app.dialog().file().set_title("Save").set_file_name(name);
    let chosen = tauri::async_runtime::spawn_blocking(move || dialog.blocking_save_file())
        .await
        .map_err(|e| failed(format!("The Save dialog failed: {e}")))?;
    Ok(chosen.and_then(|p| p.into_path().ok()).map(|p| grants.grant_write(p)))
}

#[tauri::command]
async fn write_granted(grants: State<'_, Grants>, request: Request<'_>) -> CmdResult<()> {
    grants.write(header(&request, "x-crate-token")?, raw_body(&request)?).map_err(failed)
}

// ---- Connected folders (read-only) ----------------------------------------------------------

#[tauri::command]
async fn conn_list(store: State<'_, Store>) -> CmdResult<Vec<Value>> {
    store.list_connections()
}

/// Asks which folder to connect. Returns nothing if the person cancelled.
#[tauri::command]
async fn conn_add<R: Runtime>(app: AppHandle<R>, store: State<'_, Store>, id: String, now: f64) -> CmdResult<Option<Value>> {
    let dialog = app.dialog().file().set_title("Connect a folder to Crate");
    let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_pick_folder())
        .await
        .map_err(|e| failed(format!("The folder dialog failed: {e}")))?;
    match picked.and_then(|p| p.into_path().ok()) {
        Some(path) => store.add_connection(&id, &path, now).map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
async fn conn_remove(store: State<'_, Store>, id: String) -> CmdResult<()> {
    store.remove_connection(&id)
}

#[tauri::command]
async fn conn_list_dir(store: State<'_, Store>, id: String, path: Vec<String>) -> CmdResult<connections::Listing> {
    connections::list(&store.connection_root(&id)?, &path).map_err(failed)
}

#[tauri::command]
async fn conn_read_file(store: State<'_, Store>, id: String, path: Vec<String>) -> CmdResult<Response> {
    connections::read(&store.connection_root(&id)?, &path).map(Response::new).map_err(failed)
}

/// Shows a connected folder in Finder. The path comes from Rust, never from the page.
#[tauri::command]
async fn conn_reveal(store: State<'_, Store>, id: String) -> CmdResult<()> {
    let root = connections::resolve(&store.connection_root(&id)?, &[]).map_err(failed)?;
    std::process::Command::new("/usr/bin/open").arg(root).spawn().map_err(|e| failed(format!("Couldn't open Finder: {e}")))?;
    Ok(())
}

// ---- Files opened from Finder ----------------------------------------------------------------

/// Files double-clicked in Finder since the last call. The page asks when it's ready, and again on "crate:opened".
#[tauri::command]
async fn take_opened(opened: State<'_, Opened>, grants: State<'_, Grants>, store: State<'_, Store>) -> CmdResult<OpenedSelection> {
    opened.take(&grants, &store)
}

#[tauri::command]
async fn origin_link(opened: State<'_, Opened>, store: State<'_, Store>, id: String, token: String, version: String) -> CmdResult<()> {
    opened.link(&store, &id, &token, &version)
}

#[tauri::command]
async fn origin_status(store: State<'_, Store>, id: String) -> CmdResult<Option<OriginStatus>> {
    originals::status(&store, &id)
}

#[tauri::command]
async fn origin_write(store: State<'_, Store>, request: Request<'_>) -> CmdResult<()> {
    let force = header(&request, "x-crate-force")? == "1";
    originals::write(&store, header(&request, "x-crate-id")?, header(&request, "x-crate-version")?, force, raw_body(&request)?)
}

/// Shows the original in Finder. The path comes from Rust, never from the page.
#[tauri::command]
async fn origin_reveal(store: State<'_, Store>, id: String) -> CmdResult<()> {
    let origin = store.origin(&id)?.ok_or_else(|| failed("Crate doesn't know where this file came from.".into()))?;
    std::process::Command::new("/usr/bin/open").arg("-R").arg(origin.path).spawn().map_err(|e| failed(format!("Couldn't open Finder: {e}")))?;
    Ok(())
}

// ---- Default app -----------------------------------------------------------------------------

#[tauri::command]
async fn defaults_status() -> CmdResult<Vec<defaults::KindStatus>> {
    defaults::status().map_err(failed)
}

/// Makes Crate open these kinds of file (or gives them back), then says how things stand.
#[tauri::command]
async fn defaults_set<R: Runtime>(app: AppHandle<R>, kinds: Vec<String>, on: bool) -> CmdResult<Vec<defaults::KindStatus>> {
    let memory = app.path().app_data_dir().map_err(|e| failed(e.to_string()))?.join("defaults.json");
    tauri::async_runtime::spawn_blocking(move || defaults::set(&kinds, on, &memory).and_then(|()| defaults::status()))
        .await
        .map_err(|e| failed(e.to_string()))?
        .map_err(failed)
}

// ---- Signing in and updates ------------------------------------------------------------------

/// How the last sign-in in the browser came back, once. The page asks when it's ready, and again on "crate:sign-in".
#[tauri::command]
async fn take_sign_in(sign_in: State<'_, SignIn>) -> CmdResult<Option<signin::Returned>> {
    Ok(sign_in.take())
}

/// Google Drive's answer for sync, once: when it's ready, and again on "crate:drive".
#[tauri::command]
async fn take_drive(reply: State<'_, DriveReply>) -> CmdResult<Option<String>> {
    Ok(reply.take())
}

// ---- Automatic backups -----------------------------------------------------------------------

#[tauri::command]
async fn backup_folder(backups: State<'_, Backups>) -> CmdResult<Option<backups::Folder>> {
    Ok(backups.folder())
}

/// Asks which folder backups go in. Returns nothing if the person cancelled.
#[tauri::command]
async fn backup_pick<R: Runtime>(app: AppHandle<R>, backups: State<'_, Backups>) -> CmdResult<Option<backups::Folder>> {
    let dialog = app.dialog().file().set_title("Choose a folder for Crate's backups").set_can_create_directories(true);
    let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_pick_folder())
        .await
        .map_err(|e| failed(format!("The folder dialog failed: {e}")))?;
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    backups.choose(&path).map_err(failed)?;
    Ok(backups.folder())
}

#[tauri::command]
async fn backup_write(backups: State<'_, Backups>, request: Request<'_>) -> CmdResult<()> {
    backups.write(header(&request, "x-crate-name")?, raw_body(&request)?).map_err(failed)
}

#[tauri::command]
async fn backup_remove(backups: State<'_, Backups>, name: String) -> CmdResult<()> {
    backups.remove(&name).map_err(failed)
}

/// Shows the backup folder in Finder. The path comes from Rust, never from the page.
#[tauri::command]
async fn backup_reveal(backups: State<'_, Backups>) -> CmdResult<()> {
    let dir = backups.place().map_err(failed)?;
    std::process::Command::new("/usr/bin/open").arg(dir).spawn().map_err(|e| failed(format!("Couldn't open Finder: {e}")))?;
    Ok(())
}

// ---- Menu bar, search from anywhere, drop shelf, Snip and Finder's menu (desk.rs) --------------

#[tauri::command]
async fn desk_status<R: Runtime>(app: AppHandle<R>) -> CmdResult<desk::Status> {
    Ok(desk::status(&app))
}

#[tauri::command]
async fn desk_set<R: Runtime>(app: AppHandle<R>, choices: desk::Choices, at_login: bool) -> CmdResult<desk::Status> {
    tauri::async_runtime::spawn_blocking(move || desk::set(&app, choices, at_login).map(|()| desk::status(&app)))
        .await
        .map_err(|e| failed(e.to_string()))?
        .map_err(failed)
}

/// Opens the page of System Settings for the Finder menu or for pictures of the screen.
#[tauri::command]
async fn desk_system(page: String) -> CmdResult<()> {
    let address = match page.as_str() {
        "services" => "x-apple.systempreferences:com.apple.Keyboard-Settings.extension",
        "screen" => "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
        "paste" => "x-apple.systempreferences:com.apple.preference.security?Privacy_Pasteboard",
        _ => return Err(failed("Crate doesn't know that page.".into())),
    };
    std::process::Command::new("/usr/bin/open").arg(address).spawn().map_err(|e| failed(format!("Couldn't open System Settings: {e}")))?;
    Ok(())
}

/// What the menu bar panel, the shelf and Finder want done, once each. The page asks when it's ready, and again on "crate:ask".
#[tauri::command]
async fn take_asks(desk: State<'_, Desk>) -> CmdResult<Vec<desk::Ask>> {
    Ok(desk.take_asks())
}

#[tauri::command]
async fn mini_tell<R: Runtime>(app: AppHandle<R>, said: desk::Said) -> CmdResult<()> {
    desk::tell(&app, said);
    Ok(())
}

#[tauri::command]
async fn mini_state<R: Runtime>(app: AppHandle<R>) -> CmdResult<Option<desk::View>> {
    Ok(desk::state(&app))
}

#[tauri::command]
async fn mini_show<R: Runtime>(app: AppHandle<R>, turn: u32, width: f64, height: f64, dark: Option<bool>) -> CmdResult<()> {
    desk::show(&app, turn, width, height, dark);
    Ok(())
}

#[tauri::command]
async fn mini_hide<R: Runtime>(app: AppHandle<R>) -> CmdResult<()> {
    desk::hide(&app);
    Ok(())
}

#[tauri::command]
async fn mini_ask<R: Runtime>(app: AppHandle<R>, ask: desk::MiniAsk) -> CmdResult<()> {
    desk::from_mini(&app, ask).map_err(failed)
}

#[tauri::command]
async fn mini_snip<R: Runtime>(app: AppHandle<R>, name: String) -> CmdResult<bool> {
    tauri::async_runtime::spawn_blocking(move || desk::snip(&app, &name)).await.map_err(|e| failed(e.to_string()))?.map_err(failed)
}

#[tauri::command]
async fn copies_list(copies: State<'_, copies::Copies>) -> CmdResult<Vec<copies::Listed>> {
    Ok(copies.list())
}

#[tauri::command]
async fn copies_picture<R: Runtime>(app: AppHandle<R>, id: u32) -> CmdResult<tauri::ipc::Response> {
    desk::picture(&app, id).map(tauri::ipc::Response::new).ok_or_else(|| failed("That picture isn't kept any more.".to_string()))
}

#[tauri::command]
async fn copies_use<R: Runtime>(app: AppHandle<R>, id: u32) -> CmdResult<()> {
    desk::use_copy(&app, id).map_err(failed)
}

#[tauri::command]
async fn copies_clear(copies: State<'_, copies::Copies>) -> CmdResult<()> {
    copies.clear();
    Ok(())
}

#[tauri::command]
async fn widgets_parts<R: Runtime>(app: AppHandle<R>) -> CmdResult<desk::Parts> {
    Ok(desk::parts(&app))
}

#[tauri::command]
async fn widgets_fit<R: Runtime>(app: AppHandle<R>, height: f64, dark: Option<bool>) -> CmdResult<()> {
    desk::widgets_fit(&app, height, dark);
    Ok(())
}

#[tauri::command]
async fn widgets_changed<R: Runtime>(app: AppHandle<R>) -> CmdResult<()> {
    desk::widgets_changed(&app);
    Ok(())
}

async fn off_thread<T: Send + 'static>(updates: &Arc<Updates>, f: impl FnOnce(&Updates) -> Result<T, String> + Send + 'static) -> CmdResult<T> {
    let updates = updates.clone();
    tauri::async_runtime::spawn_blocking(move || f(&updates)).await.map_err(|e| failed(e.to_string()))?.map_err(failed)
}

#[tauri::command]
async fn update_check(updates: State<'_, Arc<Updates>>) -> CmdResult<Option<updates::Offer>> {
    off_thread(&updates, Updates::check).await
}

#[tauri::command]
async fn update_install(updates: State<'_, Arc<Updates>>) -> CmdResult<()> {
    off_thread(&updates, Updates::install).await
}

#[tauri::command]
async fn update_confirm(updates: State<'_, Arc<Updates>>) -> CmdResult<()> {
    off_thread(&updates, Updates::confirm).await
}

// ---- Menus -----------------------------------------------------------------------------------
// Item ids are the web app's shortcut ids; choosing one sends it to the page, which runs the same
// action as the keyboard shortcut or palette command.

fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |id: &str, text: &str, accel: Option<&str>| MenuItem::with_id(app, id, text, true, accel);
    let sep = || PredefinedMenuItem::separator(app);
    let about = AboutMetadata {
        name: Some("Crate".into()),
        version: Some(app.package_info().version.to_string()),
        comments: Some("Everything in one workspace. Your files stay on this Mac.".into()),
        ..Default::default()
    };
    let crate_menu = Submenu::with_items(
        app,
        "Crate",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About Crate"), Some(about))?,
            &item("checkUpdates", "Check for Updates…", None)?,
            &sep()?,
            &item("goSettings", "Settings…", Some("CmdOrCtrl+Comma"))?,
            &item("defaultApp", "Open Files with Crate…", None)?,
            &sep()?,
            &PredefinedMenuItem::services(app, None)?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some("Hide Crate"))?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &sep()?,
            &PredefinedMenuItem::quit(app, Some("Quit Crate"))?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item("newDocument", "New Document", Some("CmdOrCtrl+N"))?,
            &item("newFolder", "New Folder", Some("CmdOrCtrl+Shift+N"))?,
            &item("newTab", "New Tab", Some("CmdOrCtrl+T"))?,
            &sep()?,
            &item("addFiles", "Add Files…", Some("CmdOrCtrl+O"))?,
            &item("saveOriginal", "Save to Original", Some("CmdOrCtrl+Alt+S"))?,
            &sep()?,
            &item("reopenTab", "Reopen Closed Tab", Some("CmdOrCtrl+Shift+T"))?,
            &item("closeTab", "Close Tab", Some("CmdOrCtrl+W"))?,
            &PredefinedMenuItem::close_window(app, Some("Close Window"))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &sep()?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &item("palette", "Command Palette…", Some("CmdOrCtrl+K"))?,
            &item("toggleSidebar", "Toggle Sidebar", Some("CmdOrCtrl+Backslash"))?,
            &item("toggleInspector", "Show or Hide Details", Some("CmdOrCtrl+Alt+I"))?,
            &sep()?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;
    let go = Submenu::with_items(
        app,
        "Go",
        true,
        &[
            &item("goHome", "Home", Some("CmdOrCtrl+Shift+H"))?,
            &item("goRecent", "Recent", Some("CmdOrCtrl+Shift+R"))?,
            &item("goStarred", "Starred", Some("CmdOrCtrl+Shift+S"))?,
            &item("goLibrary", "Library", Some("CmdOrCtrl+Shift+L"))?,
            &item("goTrash", "Trash", None)?,
            &sep()?,
            &item("nextTab", "Next Tab", Some("CmdOrCtrl+Shift+BracketRight"))?,
            &item("prevTab", "Previous Tab", Some("CmdOrCtrl+Shift+BracketLeft"))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::maximize(app, Some("Zoom"))?],
    )?;
    let help = Submenu::with_items(app, "Help", true, &[&item("shortcuts", "Keyboard Shortcuts", Some("CmdOrCtrl+Slash"))?])?;
    Menu::with_items(app, &[&crate_menu, &file, &edit, &view, &go, &window, &help])
}

// ---- Links -----------------------------------------------------------------------------------

/// Pages that belong to the app: the bundled build, the dev server, and frames Crate draws itself.
fn is_internal(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" => true,
        "http" => cfg!(debug_assertions) && url.host_str() == Some("localhost") && url.port() == Some(3100),
        _ => false,
    }
}

/// Web and mail links open in the default browser or mail app instead of replacing Crate.
pub(crate) fn open_externally(url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = std::process::Command::new("/usr/bin/open").arg(url.as_str()).spawn();
    }
}

pub fn run() {
    let updates = Arc::new(Updates::default());
    let mut context = tauri::generate_context!();
    let built_in = context.set_assets(Box::new(tauri::utils::assets::EmbeddedAssets::new(Default::default(), &[], Default::default())));
    context.set_assets(Box::new(updates::Pages { built_in, updates: updates.clone() }));
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Grants::default())
        .manage(Opened::default())
        .manage(SignIn::default())
        .manage(DriveReply::default())
        .manage(updates.clone())
        .menu(menu)
        .on_menu_event(|app, event| {
            if desk::menu_event(app, event.id().as_ref()) {
                return;
            }
            desk::show_main(app);
            let _ = app.emit("crate:menu", event.id().as_ref());
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            if window.label() == desk::WIDGETS {
                if let WindowEvent::Moved(_) = event {
                    desk::widgets_moved(app);
                }
                return;
            }
            if window.label() == desk::MINI {
                match event {
                    WindowEvent::Focused(false) => desk::blurred(app),
                    WindowEvent::DragDrop(DragDropEvent::Enter { .. }) => drop(app.emit_to(desk::MINI, "crate:mini-over", true)),
                    WindowEvent::DragDrop(DragDropEvent::Leave) => drop(app.emit_to(desk::MINI, "crate:mini-over", false)),
                    WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                        let _ = app.emit_to(desk::MINI, "crate:mini-adding", ());
                        desk::dropped(app, paths.clone());
                    }
                    _ => {}
                }
                return;
            }
            match event {
                // Closing the window leaves the menu bar icon, search and shelf working; the page stays loaded for them.
                WindowEvent::CloseRequested { api, .. } if app.state::<Desk>().keeps_running() => {
                    api.prevent_close();
                    let _ = window.hide();
                }
                WindowEvent::Destroyed => app.exit(0), // The small window alone shouldn't keep Crate running.
                _ => {}
            }
            if let WindowEvent::DragDrop(drop) = event {
                match drop {
                    DragDropEvent::Enter { .. } => {
                        let _ = window.emit("crate:drag", true);
                    }
                    DragDropEvent::Leave => {
                        let _ = window.emit("crate:drag", false);
                    }
                    DragDropEvent::Drop { paths, .. } => {
                        let _ = window.emit("crate:drag", false);
                        let selection = window.state::<Grants>().grant_reads(paths.clone());
                        let _ = window.emit("crate:drop", selection);
                    }
                    _ => {}
                }
            }
        })
        .setup(move |app| {
            let data = app.path().app_data_dir()?;
            let built_in = app.asset_resolver().get(updates::BUILD_FILE.into()).and_then(|a| serde_json::from_slice(&a.bytes).ok());
            updates.start(data.join("updates"), built_in);
            let root = data.join("library");
            let store = Store::open(&root).map_err(|e| format!("{e:?}"))?;
            app.manage(store);
            app.manage(Backups::new(&data));
            app.manage(Desk::new(&data));
            app.manage(copies::Copies::default());
            // Opened by macOS at login, Crate waits in the menu bar.
            let quiet = mac::started_at_login() && app.state::<Desk>().keeps_running();

            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("app/".into()))
                .title("Crate")
                .inner_size(1280.0, 820.0)
                .min_inner_size(720.0, 520.0)
                .visible(!quiet)
                .on_navigation(|url| {
                    if is_internal(url) {
                        return true;
                    }
                    open_externally(url);
                    false
                })
                .on_new_window(|url, _| {
                    open_externally(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            desk::start(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ai::ai_open,
            ai::ai_bounds,
            ai::ai_hide,
            ai::ai_show,
            ai::ai_reload,
            ai::ai_close,
            lib_snapshot,
            lib_put_files,
            lib_put_folders,
            lib_get_draft,
            lib_put_draft,
            lib_delete_draft,
            lib_get_annotations,
            lib_put_annotations,
            lib_delete_annotations,
            lib_put_bytes,
            lib_stage_bytes,
            lib_commit_content,
            lib_get_bytes,
            lib_delete_bytes,
            lib_delete_forever,
            lib_erase_all,
            lib_usage,
            reveal_library,
            pick_files,
            read_granted,
            save_dialog,
            write_granted,
            conn_list,
            conn_add,
            conn_remove,
            conn_list_dir,
            conn_read_file,
            conn_reveal,
            take_opened,
            origin_link,
            origin_status,
            origin_write,
            origin_reveal,
            defaults_status,
            defaults_set,
            take_sign_in,
            take_drive,
            backup_folder,
            backup_pick,
            backup_write,
            backup_remove,
            backup_reveal,
            desk_status,
            desk_set,
            desk_system,
            take_asks,
            mini_tell,
            mini_state,
            mini_show,
            mini_hide,
            mini_ask,
            mini_snip,
            copies_list,
            copies_picture,
            copies_use,
            copies_clear,
            widgets_parts,
            widgets_fit,
            widgets_changed,
            update_check,
            update_install,
            update_confirm
        ])
        .build(context)
        .expect("error while starting Crate")
        .run(|app, event| {
            // Double-click in Finder, Open With → Crate, or a drop on the Dock icon. This can arrive before
            // the window exists, so the files wait until the page collects them.
            #[cfg(target_os = "macos")]
            if let RunEvent::Opened { urls } = event {
                // Coming back from signing in in the browser, or files.
                if let Some(returned) = urls.iter().find_map(signin::parse) {
                    app.state::<SignIn>().put(returned);
                    let _ = app.emit("crate:sign-in", ());
                }
                if let Some(data) = urls.iter().find_map(signin::parse_drive) {
                    app.state::<DriveReply>().put(data);
                    let _ = app.emit("crate:drive", ());
                }
                app.state::<Opened>().push(urls.iter().filter_map(|u| u.to_file_path().ok()));
                let _ = app.emit("crate:opened", ());
                desk::show_main(app);
            } else if let RunEvent::Reopen { .. } = event {
                desk::show_main(app); // A press on the Dock icon.
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every command must be granted to the window that uses it, or calls fail with "not allowed" at run time.
    #[test]
    fn every_command_is_granted_to_one_window() {
        let build = include_str!("../build.rs");
        let main = include_str!("../capabilities/default.json");
        let mini = include_str!("../capabilities/mini.json");
        let list = &build[build.find("COMMANDS").unwrap()..build.find("];").unwrap()];
        let commands: Vec<&str> = list.split('"').skip(1).step_by(2).collect();
        // Removed or changed a command, or made the pages depend on a new one? Raise shell.json, so older apps
        // aren't given pages that need it. The ones for Drive sync, backups and the menu bar are asked for first
        // (web: desktop/native.ts, newerApp), so older apps keep getting updates without those features.
        assert_eq!((commands.len(), updates::shell()), (68, 1));
        for c in commands {
            let permission = format!("\"allow-{}\"", c.replace('_', "-"));
            assert!(main.contains(&permission) || mini.contains(&permission), "{c} isn't granted in capabilities/");
        }
        // The small window only looks at the library, and passes the rest on.
        assert_eq!(mini.matches("\"allow-").count(), 12);
        assert!(mini.contains("\"allow-lib-snapshot\"") && !mini.contains("allow-lib-put") && !mini.contains("allow-read-granted"));
    }

    #[test]
    fn only_app_pages_load_inside_the_window() {
        let ok = |s: &str| is_internal(&Url::parse(s).unwrap());
        assert!(ok("tauri://localhost/app/"));
        assert!(ok("about:srcdoc"));
        assert!(ok("blob:tauri://localhost/123"));
        assert!(!ok("https://example.com/"));
        assert!(!ok("http://localhost:8080/"));
        assert!(!ok("file:///etc/passwd"));
        assert!(!ok("javascript:alert(1)"));
    }
}
