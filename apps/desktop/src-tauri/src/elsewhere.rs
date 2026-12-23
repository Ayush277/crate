//! Stands in for mac.rs where Crate is only built and tested (Linux, in CI): nothing here does anything.

use crate::desk::{Mode, Service};
use std::path::PathBuf;
use tauri::tray::TrayIcon;
use tauri::{Runtime, WebviewWindow};

pub type Frame = (f64, f64, f64, f64);

pub fn make_panel<R: Runtime>(_: &WebviewWindow<R>) {}
pub fn order_out<R: Runtime>(_: &WebviewWindow<R>) {}
pub fn icon_frame<R: Runtime>(_: &TrayIcon<R>) -> Option<Frame> {
    None
}
pub fn place<R: Runtime>(_: &WebviewWindow<R>, _: Mode, _: Option<Frame>, _: f64, _: f64, _: Option<bool>) {}
pub fn watch_drags(_: impl Fn(bool) + 'static) {}
pub fn offer_services(_: impl Fn(Service, Vec<PathBuf>) + Send + Sync + 'static) {}
pub fn can_record_screen() -> bool {
    false
}
pub fn may_record_screen() -> bool {
    false
}
pub fn opens_at_login() -> bool {
    false
}
pub fn open_at_login(_: bool) -> Result<(), String> {
    Err("That needs macOS.".into())
}
pub fn started_at_login() -> bool {
    false
}
