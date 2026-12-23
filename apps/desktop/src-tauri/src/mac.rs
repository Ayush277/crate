//! The parts of the menu bar panel, the drop shelf and the Finder menu that only macOS itself can do.
//! Everything here is called from desk.rs; anything touching a window runs on the main thread.

use crate::desk::{Mode, Service};
use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject};
use objc2::{define_class, AnyThread, ClassType, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization, NSApplication, NSEvent, NSEventMask, NSEventType, NSPanel, NSPasteboard, NSPasteboardNameDrag, NSScreen, NSStatusItem, NSUpdateDynamicServices, NSWindow,
    NSWindowCollectionBehavior, NSWindowStyleMask,
};
use objc2_foundation::{NSAppleEventDescriptor, NSAppleEventManager, NSArray, NSPoint, NSRect, NSSize, NSString};
use objc2_service_management::{SMAppService, SMAppServiceStatus};
use std::cell::Cell;
use std::path::PathBuf;
use std::ptr::NonNull;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::tray::TrayIcon;
use tauri::{Runtime, Url, WebviewWindow};

// ---- The small window ------------------------------------------------------------------------

define_class!(
    /// A window that can take the keyboard without bringing the rest of Crate to the front.
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[name = "CrateMiniPanel"]
    // Never read: it keeps the room tao's own window class has at its end (see make_panel).
    #[ivars = u64]
    struct MiniPanel;

    impl MiniPanel {
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            true
        }
        #[unsafe(method(canBecomeMainWindow))]
        fn can_become_main(&self) -> bool {
            false
        }
    }
);

fn ns_window<R: Runtime>(window: &WebviewWindow<R>) -> Option<&NSWindow> {
    MainThreadMarker::new()?;
    // SAFETY: Tauri gives this window's own NSWindow, which lives as long as `window`; we are on the main thread.
    window.ns_window().ok().and_then(|p| unsafe { p.cast::<NSWindow>().as_ref() })
}

/// Tauri makes ordinary windows, and only an NSPanel may take the keyboard while another app is in front.
pub fn make_panel<R: Runtime>(window: &WebviewWindow<R>) {
    let Some(w) = ns_window(window) else { return };
    let panel = MiniPanel::class();
    // Were a later tao to make its windows another size, this one would stay an ordinary window.
    if w.class().instance_size() != panel.instance_size() {
        return;
    }
    // SAFETY: both classes are NSWindow followed by the same amount of room, checked above; NSPanel adds none.
    // What tao keeps there stays where it was. The window is never closed, so neither class cleans it up.
    unsafe { AnyObject::set_class(w, panel) };
    w.setStyleMask(NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel);
    w.setLevel(25); // NSStatusWindowLevel: over other apps' windows, under menus.
    w.setHidesOnDeactivate(false);
    w.setCollectionBehavior(NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::FullScreenAuxiliary | NSWindowCollectionBehavior::IgnoresCycle);
}

pub fn order_out<R: Runtime>(window: &WebviewWindow<R>) {
    if let Some(w) = ns_window(window) {
        w.orderOut(None);
    }
}

/// Where the menu bar icon is: left, bottom, width, height, with macOS's origin at the bottom left.
pub type Frame = (f64, f64, f64, f64);

pub fn icon_frame<R: Runtime>(icon: &TrayIcon<R>) -> Option<Frame> {
    icon.with_inner_tray_icon(|t| frame_of(t.ns_status_item())).ok().flatten()
}

fn frame_of(item: Option<Retained<NSStatusItem>>) -> Option<Frame> {
    let f = item?.button(MainThreadMarker::new()?)?.window()?.frame();
    Some((f.origin.x, f.origin.y, f.size.width, f.size.height))
}

fn holds(r: NSRect, x: f64, y: f64) -> bool {
    x >= r.origin.x && x <= r.origin.x + r.size.width && y >= r.origin.y && y <= r.origin.y + r.size.height
}

/// Left and top edges (from the bottom of the first screen) for a window of this size.
fn spot(mode: Mode, icon: Option<Frame>, area: Frame, width: f64, height: f64) -> (f64, f64) {
    let (left, bottom, wide, tall) = area;
    let (right, top) = (left + wide, bottom + tall);
    match mode {
        Mode::Panel => {
            let middle = icon.map_or(right - width / 2.0 - 12.0, |(x, _, w, _)| x + w / 2.0);
            ((middle - width / 2.0).clamp(left + 8.0, (right - width - 8.0).max(left + 8.0)), top - 6.0)
        }
        Mode::Find => (left + (wide - width) / 2.0, top - tall * 0.2),
        Mode::Shelf => (right - width - 10.0, bottom + (tall + height) / 2.0),
    }
}

pub fn place<R: Runtime>(window: &WebviewWindow<R>, mode: Mode, icon: Option<Frame>, width: f64, height: f64, dark: Option<bool>) {
    let (Some(w), Some(mtm)) = (ns_window(window), MainThreadMarker::new()) else { return };
    let mouse = NSEvent::mouseLocation();
    // The screen the icon was pressed on, or the one being worked on.
    let (x, y) = match (mode, icon) {
        (Mode::Panel, Some((x, y, iw, ih))) => (x + iw / 2.0, y + ih / 2.0),
        _ => (mouse.x, mouse.y),
    };
    let screens = NSScreen::screens(mtm);
    let Some(screen) = screens.iter().find(|s| holds(s.frame(), x, y)).or_else(|| NSScreen::mainScreen(mtm)) else { return };
    let v = screen.visibleFrame();
    let (mut left, mut top) = spot(mode, icon, (v.origin.x, v.origin.y, v.size.width, v.size.height), width, height);
    // Already showing: grow or shrink where it is.
    if w.isVisible() && (w.frame().size.width - width).abs() < 1.0 && mode != Mode::Shelf {
        left = w.frame().origin.x;
        top = w.frame().origin.y + w.frame().size.height;
    }
    // Crate's own light or dark theme, or none to follow the Mac's.
    let look = dark.and_then(|d| NSAppearance::appearanceNamed(&NSString::from_str(if d { "NSAppearanceNameDarkAqua" } else { "NSAppearanceNameAqua" })));
    w.setAppearance(look.as_deref());
    w.setFrame_display(NSRect::new(NSPoint::new(left, top - height), NSSize::new(width, height)), true);
    w.invalidateShadow();
    if mode == Mode::Shelf {
        w.orderFrontRegardless(); // Never takes the keyboard from what the person is doing.
    } else if !w.isKeyWindow() || !w.isVisible() {
        w.makeKeyAndOrderFront(None);
        w.orderFrontRegardless();
        let page: &tauri::Webview<R> = window.as_ref();
        let _ = page.set_focus();
    }
}

// ---- Dragging files --------------------------------------------------------------------------

/// A click that slips a little isn't a drag worth reacting to.
const LONG_ENOUGH: Duration = Duration::from_millis(220);

/// Calls back when files start being dragged in another app, and when the button is let go. Only the kind
/// of thing being dragged is read, never which files: those arrive if the person drops them on the shelf.
pub fn watch_drags(tell: impl Fn(bool) + 'static) {
    let board = NSPasteboard::pasteboardWithName(unsafe { NSPasteboardNameDrag });
    let seen = Cell::new(board.changeCount());
    let since: Cell<Option<Instant>> = Cell::new(None);
    let told = Cell::new(false);
    let handler = RcBlock::new(move |event: NonNull<NSEvent>| {
        // SAFETY: macOS passes a valid event for the length of this call.
        let kind = unsafe { event.as_ref() }.r#type();
        if kind == NSEventType::LeftMouseUp {
            since.set(None);
            if told.replace(false) {
                tell(false);
            }
            return;
        }
        if board.changeCount() != seen.get() {
            seen.set(board.changeCount());
            let file = NSString::from_str("public.file-url");
            if board.types().is_some_and(|t| t.iter().any(|x| x.isEqualToString(&file))) {
                since.set(Some(Instant::now()));
            }
        }
        if !told.get() && since.get().is_some_and(|t| t.elapsed() >= LONG_ENOUGH) {
            told.set(true);
            tell(true);
        }
    });
    if let Some(monitor) = NSEvent::addGlobalMonitorForEventsMatchingMask_handler(NSEventMask::LeftMouseDragged | NSEventMask::LeftMouseUp, &handler) {
        std::mem::forget(monitor); // For as long as Crate runs.
    }
}

// ---- Finder's right-click menu ---------------------------------------------------------------

type Chosen = Box<dyn Fn(Service, Vec<PathBuf>) + Send + Sync>;
static CHOSEN: OnceLock<Chosen> = OnceLock::new();

fn chosen(service: Service, board: &NSPasteboard) {
    let mut paths: Vec<PathBuf> = Vec::new();
    if let Some(items) = board.pasteboardItems() {
        let kind = NSString::from_str("public.file-url");
        paths.extend(items.iter().filter_map(|i| i.stringForType(&kind)).filter_map(|s| Url::parse(&s.to_string()).ok()?.to_file_path().ok()));
    }
    if paths.is_empty() {
        if let Some(names) = board.propertyListForType(&NSString::from_str("NSFilenamesPboardType")).and_then(|l| l.downcast::<NSArray>().ok()) {
            paths.extend(names.iter().filter_map(|n| n.downcast::<NSString>().ok()).map(|n| PathBuf::from(n.to_string())));
        }
    }
    if let (Some(tell), false) = (CHOSEN.get(), paths.is_empty()) {
        tell(service, paths);
    }
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "CrateServices"]
    struct Services;

    impl Services {
        #[unsafe(method(addToCrate:userData:error:))]
        fn add(&self, board: &NSPasteboard, _data: *mut AnyObject, _error: *mut *mut NSString) {
            chosen(Service::Add, board);
        }
        #[unsafe(method(joinInCrate:userData:error:))]
        fn join(&self, board: &NSPasteboard, _data: *mut AnyObject, _error: *mut *mut NSString) {
            chosen(Service::Join, board);
        }
        #[unsafe(method(pdfInCrate:userData:error:))]
        fn pdf(&self, board: &NSPasteboard, _data: *mut AnyObject, _error: *mut *mut NSString) {
            chosen(Service::Pdf, board);
        }
    }
);

pub fn offer_services(tell: impl Fn(Service, Vec<PathBuf>) + Send + Sync + 'static) {
    let Some(mtm) = MainThreadMarker::new() else { return };
    let _ = CHOSEN.set(Box::new(tell));
    // SAFETY: `new` is NSObject's own, and Services has nothing to set up.
    let provider: Retained<Services> = unsafe { objc2::msg_send![Services::alloc(), init] };
    // SAFETY: Services has the three methods named in Info.plist.
    unsafe { NSApplication::sharedApplication(mtm).setServicesProvider(Some(&provider)) };
    std::mem::forget(provider); // NSApplication doesn't say it keeps it.
    NSUpdateDynamicServices();
}

// ---- Pictures of the screen ------------------------------------------------------------------

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

pub fn can_record_screen() -> bool {
    // SAFETY: takes nothing and only answers.
    unsafe { CGPreflightScreenCaptureAccess() }
}

/// As above, and has macOS ask the person if it hasn't yet.
pub fn may_record_screen() -> bool {
    // SAFETY: takes nothing and only answers, after macOS has shown its own question.
    can_record_screen() || unsafe { CGRequestScreenCaptureAccess() }
}

// ---- Opening with the Mac --------------------------------------------------------------------

pub fn opens_at_login() -> bool {
    // SAFETY: part of macOS since 13, the oldest version Crate runs on.
    unsafe { SMAppService::mainAppService().status() == SMAppServiceStatus::Enabled }
}

pub fn open_at_login(on: bool) -> Result<(), String> {
    // SAFETY: as above.
    let done = unsafe {
        let me = SMAppService::mainAppService();
        if on { me.registerAndReturnError() } else { me.unregisterAndReturnError() }
    };
    done.map_err(|e| format!("macOS didn't change that: {}", e.localizedDescription()))
}

/// Whether macOS started Crate because the person logged in. Only true while the app is starting.
pub fn started_at_login() -> bool {
    let code = |s: &[u8; 4]| u32::from_be_bytes(*s);
    let Some(event) = NSAppleEventManager::sharedAppleEventManager().currentAppleEvent() else { return false };
    // SAFETY: a method of NSAppleEventDescriptor that takes a four-letter code and gives another descriptor or nothing.
    let why: Option<Retained<NSAppleEventDescriptor>> = unsafe { objc2::msg_send![&event, paramDescriptorForKeyword: code(b"prdt")] };
    why.is_some_and(|d| d.enumCodeValue() == code(b"lgit"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Frame = (0.0, 0.0, 1440.0, 875.0);

    #[test]
    fn the_panel_hangs_under_its_icon_and_stays_on_the_screen() {
        assert_eq!(spot(Mode::Panel, Some((1000.0, 875.0, 30.0, 25.0)), SCREEN, 340.0, 400.0), (845.0, 869.0));
        assert_eq!(spot(Mode::Panel, Some((1410.0, 875.0, 30.0, 25.0)), SCREEN, 340.0, 400.0).0, 1092.0);
    }

    #[test]
    fn the_shelf_sits_in_the_middle_of_the_right_edge() {
        assert_eq!(spot(Mode::Shelf, None, SCREEN, 200.0, 75.0), (1230.0, 475.0));
    }
}
