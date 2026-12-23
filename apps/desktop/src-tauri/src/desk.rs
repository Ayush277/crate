//! Crate outside its own window: an icon in the menu bar, search from anywhere, the drop shelf, Snip and
//! the Finder menu, what was copied lately, and the widgets on the desktop. All but the widgets share one small window, "mini", which shows the web app's /mini/ page and may
//! only look at the library. Anything that changes it is passed on, as an `Ask`, to the main window,
//! which stays loaded (hidden) after the person closes it.

use crate::copies::{Copied, Copies};
use crate::grants::{Grants, Selection};
use crate::mac;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::utils::config::WindowEffectsConfig;
use tauri::utils::{WindowEffect, WindowEffectState};
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const MINI: &str = "mini";
pub const WIDGETS: &str = "widgets";
const WIDGETS_WIDTH: f64 = 316.0;
const TRAY: &str = "crate";
pub const DEFAULT_KEYS: &str = "Alt+Space";
pub const DEFAULT_COPY_KEYS: &str = "Control+Alt+KeyV";
/// How often the clipboard is looked at. Only a number is compared until it changes.
const LOOK: Duration = Duration::from_millis(800);
pub const RADIUS: f64 = 18.0;

/// What the person switched on. Kept here, not in the page, because it's needed before any page loads.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Choices {
    pub menu_bar: bool,
    pub search: bool,
    pub keys: String,
    pub shelf: bool,
    /// Keep what's copied, for a day at most. Off until asked for.
    pub copies: bool,
    pub copy_keys: String,
    pub widgets: bool,
    pub widget_today: bool,
    pub widget_note: bool,
    pub widget_recent: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Choices { menu_bar: true, search: true, keys: DEFAULT_KEYS.into(), shelf: true, copies: false, copy_keys: DEFAULT_COPY_KEYS.into(), widgets: false, widget_today: true, widget_note: true, widget_recent: true }
    }
}

impl Choices {
    /// Whether anything needs Crate to go on running once its window is closed.
    pub fn stays(&self) -> bool {
        self.menu_bar || self.search || self.shelf || self.copies || self.widgets
    }
}

/// How things stand, for Settings.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    #[serde(flatten)]
    choices: Choices,
    at_login: bool,
    /// The search keys couldn't be used, usually because another app has them.
    keys_problem: Option<String>,
    copy_keys_problem: Option<String>,
    can_snip: bool,
    /// macOS lets Crate see what's copied.
    can_copy: bool,
}

/// What the small window is showing.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Panel,
    Find,
    Shelf,
    Copies,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    mode: Mode,
    /// Goes up each time it's opened, so a late answer from the page never shows an old view.
    turn: u32,
    /// Words to show on the shelf instead of its invitation.
    said: Option<Said>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Said {
    ok: bool,
    text: String,
}

/// Something for the main window to do.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Ask {
    /// Keep these files.
    Add { files: Selection, from: Source },
    /// Make one PDF of these PDFs.
    Join { files: Selection },
    /// Make a PDF of each of these.
    Pdf { files: Selection },
    Open { id: String },
    Folder { id: String },
    Note { text: String },
    New { what: String },
    Go { place: String },
    /// A task was ticked in the panel.
    Planner,
}

/// The items in Finder's right-click menu (NSServices in Info.plist).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Service {
    Add,
    Join,
    Pdf,
}

/// Where files to keep came from.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Shelf,
    Finder,
    Snip,
}

/// The things the small window may ask for. Files never come from the page: those start in Rust.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum MiniAsk {
    Open { id: String },
    Folder { id: String },
    Note { text: String },
    New { what: String },
    Go { place: String },
    Planner,
}

#[derive(Default)]
struct Live {
    choices: Choices,
    keys_problem: Option<String>,
    copy_keys_problem: Option<String>,
    /// Goes up when watching the clipboard starts or stops, so an earlier watch ends.
    watch: u32,
    /// Goes up as the widgets are dragged, so only where they end up is remembered.
    drags: u32,
    mode: Option<Mode>,
    turn: u32,
    said: Option<Said>,
    hidden_at: Option<Instant>,
    /// Files were dropped on the shelf and the main window is still adding them.
    busy: bool,
    quitting: bool,
}

pub struct Desk {
    memory: PathBuf,
    /// Where the widgets were put: their left and top edges.
    place: PathBuf,
    live: Mutex<Live>,
    asks: Mutex<Vec<Ask>>,
}

impl Desk {
    pub fn new(data: &std::path::Path) -> Self {
        let memory = data.join("menu-bar.json");
        let choices = fs::read(&memory).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Desk { memory, place: data.join("widgets.json"), live: Mutex::new(Live { choices, ..Default::default() }), asks: Mutex::default() }
    }

    fn live(&self) -> std::sync::MutexGuard<'_, Live> {
        self.live.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn choices(&self) -> Choices {
        self.live().choices.clone()
    }

    pub fn take_asks(&self) -> Vec<Ask> {
        std::mem::take(&mut *self.asks.lock().unwrap_or_else(|p| p.into_inner()))
    }

    fn save(&self, choices: &Choices) -> Result<(), String> {
        let json = serde_json::to_vec(choices).map_err(|e| e.to_string())?;
        fs::write(&self.memory, json).map_err(|e| format!("Couldn't remember that: {e}"))
    }

    pub fn quit(&self) {
        self.live().quitting = true;
    }

    /// Whether closing the main window should only hide it.
    pub fn keeps_running(&self) -> bool {
        let l = self.live();
        l.choices.stays() && !l.quitting
    }
}

fn desk<R: Runtime>(app: &AppHandle<R>) -> tauri::State<'_, Desk> {
    app.state::<Desk>()
}

/// Runs on the main thread, which everything that touches a window needs.
fn on_main<R: Runtime>(app: &AppHandle<R>, f: impl FnOnce(&AppHandle<R>) + Send + 'static) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || f(&handle));
}

pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Leaves something for the main window, which collects it now or as soon as its page has loaded.
fn ask<R: Runtime>(app: &AppHandle<R>, what: Ask) {
    desk(app).asks.lock().unwrap_or_else(|p| p.into_inner()).push(what);
    let _ = app.emit_to("main", "crate:ask", ());
}

// ---- The small window ------------------------------------------------------------------------

/// Made the first time it's needed, hidden, and kept: it then opens at once.
fn mini<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<WebviewWindow<R>> {
    if let Some(w) = app.get_webview_window(MINI) {
        return Ok(w);
    }
    let window = WebviewWindowBuilder::new(app, MINI, WebviewUrl::App("mini/".into()))
        .title("Crate")
        .inner_size(340.0, 420.0)
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        .accept_first_mouse(true)
        // Otherwise WebKit puts a hidden window's page to sleep, and it opens late.
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .effects(WindowEffectsConfig { effects: vec![WindowEffect::Popover], state: Some(WindowEffectState::Active), radius: Some(RADIUS), ..Default::default() })
        .on_navigation(crate::is_internal)
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()?;
    mac::make_panel(&window);
    Ok(window)
}

fn view(l: &Live) -> Option<View> {
    l.mode.map(|mode| View { mode, turn: l.turn, said: l.said.clone() })
}

/// Tells the page what to show. It draws that, then calls `mini_show` with the height it needs.
fn open<R: Runtime>(app: &AppHandle<R>, mode: Mode, said: Option<Said>) {
    on_main(app, move |app| {
        let next = {
            let d = desk(app);
            let mut l = d.live();
            l.mode = Some(mode);
            l.turn += 1;
            l.said = said;
            view(&l)
        };
        if mini(app).is_ok() {
            let _ = app.emit_to(MINI, "crate:mini", next);
        }
    });
}

pub fn hide<R: Runtime>(app: &AppHandle<R>) {
    on_main(app, |app| {
        {
            let d = desk(app);
            let mut l = d.live();
            if l.mode.is_none() {
                return;
            }
            l.mode = None;
            l.busy = false;
            l.said = None;
            l.hidden_at = Some(Instant::now());
        }
        if let Some(w) = app.get_webview_window(MINI) {
            mac::order_out(&w);
            let _ = app.emit_to(MINI, "crate:mini", None::<View>);
        }
    });
}

/// Pressing the icon or the keys again closes what they opened. A press on the icon first takes the
/// keyboard away, which has already closed the panel by the time the press arrives.
fn toggle<R: Runtime>(app: &AppHandle<R>, mode: Mode) {
    let (showing, just_closed) = {
        let d = desk(app);
        let l = d.live();
        (l.mode == Some(mode), l.hidden_at.is_some_and(|t| t.elapsed() < Duration::from_millis(250)))
    };
    if showing {
        hide(app);
    } else if !(just_closed && mode == Mode::Panel) {
        open(app, mode, None);
    }
}

/// The window lost the keyboard: the person went on to something else.
pub fn blurred<R: Runtime>(app: &AppHandle<R>) {
    if matches!(desk(app).live().mode, Some(Mode::Panel | Mode::Find | Mode::Copies)) {
        hide(app);
    }
}

pub fn state<R: Runtime>(app: &AppHandle<R>) -> Option<View> {
    view(&desk(app).live())
}

pub fn show<R: Runtime>(app: &AppHandle<R>, turn: u32, width: f64, height: f64, dark: Option<bool>) {
    on_main(app, move |app| {
        let mode = {
            let d = desk(app);
            let l = d.live();
            match l.mode {
                Some(m) if l.turn == turn => m,
                _ => return,
            }
        };
        let (Ok(window), true) = (mini(app), width.is_finite() && height.is_finite()) else { return };
        let (width, height) = (width.clamp(120.0, 760.0), height.clamp(40.0, 700.0));
        let icon = app.tray_by_id(TRAY).and_then(|t| mac::icon_frame(&t));
        mac::place(&window, mode, icon, width, height, dark);
    });
}

// ---- What the page asks for ------------------------------------------------------------------

fn short(s: &str, max: usize) -> Result<(), String> {
    if s.is_empty() || s.len() > max { Err("That can't be opened.".into()) } else { Ok(()) }
}

pub fn from_mini<R: Runtime>(app: &AppHandle<R>, what: MiniAsk) -> Result<(), String> {
    let (what, front) = match what {
        MiniAsk::Open { id } => (short(&id, 64).map(|()| Ask::Open { id })?, true),
        MiniAsk::Folder { id } => (short(&id, 64).map(|()| Ask::Folder { id })?, true),
        MiniAsk::New { what } => (short(&what, 32).map(|()| Ask::New { what })?, true),
        MiniAsk::Go { place } => (short(&place, 32).map(|()| Ask::Go { place })?, true),
        MiniAsk::Note { text } => (short(&text, 200_000).map(|()| Ask::Note { text })?, false),
        MiniAsk::Planner => (Ask::Planner, false),
    };
    ask(app, what);
    if front {
        hide(app);
        on_main(app, show_main);
    }
    Ok(())
}

/// The main window says how adding files or saving a note went.
pub fn tell<R: Runtime>(app: &AppHandle<R>, said: Said) {
    let mode = {
        let d = desk(app);
        let mut l = d.live();
        l.busy = false;
        l.mode
    };
    // Reading a panel, or with Crate itself in front, the page there says it.
    if matches!(mode, Some(Mode::Panel | Mode::Find | Mode::Copies)) {
        let _ = app.emit_to(MINI, "crate:mini-said", said);
    } else {
        open(app, Mode::Shelf, Some(said));
    }
}

// ---- Files -----------------------------------------------------------------------------------

/// Files dropped on the shelf or the panel.
pub fn dropped<R: Runtime>(app: &AppHandle<R>, paths: Vec<PathBuf>) {
    desk(app).live().busy = true;
    let files = app.state::<Grants>().grant_reads(paths);
    ask(app, Ask::Add { files, from: Source::Shelf });
    // If no answer comes (the main window is stuck), don't leave the shelf on screen.
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(60));
        if desk(&handle).live().busy {
            hide(&handle);
        }
    });
}

/// A drag of files began somewhere on the Mac, or ended.
pub fn dragging<R: Runtime>(app: &AppHandle<R>, on: bool) {
    let (mode, busy, wanted) = {
        let d = desk(app);
        let l = d.live();
        (l.mode, l.busy, l.choices.shelf)
    };
    if on && wanted && mode.is_none() {
        open(app, Mode::Shelf, None);
    } else if !on && mode == Some(Mode::Shelf) && !busy && desk(app).live().said.is_none() {
        // The drop itself arrives a moment after the button is let go.
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            let still = {
                let d = desk(&handle);
                let l = d.live();
                l.mode == Some(Mode::Shelf) && !l.busy && l.said.is_none()
            };
            if still {
                hide(&handle);
            }
        });
    }
}

/// Chosen from Finder's right-click menu.
pub fn from_finder<R: Runtime>(app: &AppHandle<R>, service: Service, paths: Vec<PathBuf>) {
    let files = app.state::<Grants>().grant_reads(paths);
    match service {
        Service::Add => ask(app, Ask::Add { files, from: Source::Finder }),
        Service::Join => ask(app, Ask::Join { files }),
        Service::Pdf => ask(app, Ask::Pdf { files }),
    }
    // What was made opens in Crate; only adding stays out of the way.
    if service != Service::Add {
        on_main(app, show_main);
    }
}

/// Lets the person mark out part of the screen, and keeps it. False when they pressed Escape.
pub fn snip<R: Runtime>(app: &AppHandle<R>, name: &str) -> Result<bool, String> {
    if !mac::may_record_screen() {
        return Err("permission".into());
    }
    if name.is_empty() || name.len() > 80 || !name.chars().all(|c| c.is_alphanumeric() || " .-_".contains(c)) || name.starts_with('.') {
        return Err("That isn't a picture's name.".into());
    }
    hide(app);
    std::thread::sleep(Duration::from_millis(180)); // The panel must be gone from the picture.
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("snips");
    let _ = fs::remove_dir_all(&dir); // Earlier ones are in the library by now.
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{name}.png"));
    let done = std::process::Command::new("/usr/sbin/screencapture").arg("-i").arg("-x").arg(&path).status().map_err(|e| format!("Couldn't take the picture: {e}"))?;
    if !done.success() || !path.is_file() {
        return Ok(false);
    }
    let files = app.state::<Grants>().grant_reads([path]);
    ask(app, Ask::Add { files, from: Source::Snip });
    Ok(true)
}

// ---- What was copied -------------------------------------------------------------------------

/// Looks at the clipboard's counter now and then for as long as the switch is on.
fn watch_copies<R: Runtime>(app: &AppHandle<R>, on: bool) {
    let mine = {
        let d = desk(app);
        let mut l = d.live();
        l.watch += 1;
        l.watch
    };
    if !on {
        app.state::<Copies>().clear();
        return;
    }
    mac::skip_copy(); // What's there already was copied before the switch was on.
    let handle = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(LOOK);
        if desk(&handle).live().watch != mine {
            return;
        }
        on_main(&handle, |app| {
            if let Some(what) = mac::new_copy() {
                app.state::<Copies>().add(what);
            }
        });
    });
}

/// Puts something from the list back on the clipboard, ready to paste.
pub fn use_copy<R: Runtime>(app: &AppHandle<R>, id: u32) -> Result<(), String> {
    let what = app.state::<Copies>().get(id).ok_or("That one isn't kept any more.")?;
    on_main(app, move |app| {
        mac::copy(&what);
        app.state::<Copies>().add(what);
    });
    hide(app);
    Ok(())
}

pub fn picture<R: Runtime>(app: &AppHandle<R>, id: u32) -> Option<Vec<u8>> {
    match app.state::<Copies>().get(id) {
        Some(Copied::Picture(p)) => Some(p),
        _ => None,
    }
}

// ---- Widgets on the desktop ------------------------------------------------------------------

/// Which parts to show.
#[derive(Debug, Clone, Serialize)]
pub struct Parts {
    today: bool,
    note: bool,
    recent: bool,
}

pub fn parts<R: Runtime>(app: &AppHandle<R>) -> Parts {
    let c = desk(app).choices();
    Parts { today: c.widget_today, note: c.widget_note, recent: c.widget_recent }
}

/// Something they show has changed.
pub fn widgets_changed<R: Runtime>(app: &AppHandle<R>) {
    if app.get_webview_window(WIDGETS).is_some() {
        let _ = app.emit_to(WIDGETS, "crate:widgets", ());
    }
}

/// Main thread only. The window stays hidden until its page has said how tall it is.
fn widgets<R: Runtime>(app: &AppHandle<R>, on: bool) -> tauri::Result<()> {
    match (on, app.get_webview_window(WIDGETS)) {
        (false, Some(w)) => w.destroy()?,
        (true, Some(_)) => widgets_changed(app),
        (true, None) => {
            let window = WebviewWindowBuilder::new(app, WIDGETS, WebviewUrl::App("mini/".into()))
                .title("Crate widgets")
                .inner_size(WIDGETS_WIDTH, 200.0)
                .decorations(false)
                .transparent(true)
                .resizable(false)
                .visible(false)
                .focused(false)
                .skip_taskbar(true)
                .accept_first_mouse(true)
                .effects(WindowEffectsConfig { effects: vec![WindowEffect::Popover], state: Some(WindowEffectState::Active), radius: Some(RADIUS), ..Default::default() })
                .on_navigation(crate::is_internal)
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .build()?;
            mac::lay_on_desktop(&window);
        }
        (false, None) => {}
    }
    Ok(())
}

pub fn widgets_fit<R: Runtime>(app: &AppHandle<R>, height: f64, dark: Option<bool>) {
    if !height.is_finite() {
        return;
    }
    on_main(app, move |app| {
        let d = desk(app);
        if !d.choices().widgets {
            return;
        }
        let at: Option<(f64, f64)> = fs::read(&d.place).ok().and_then(|b| serde_json::from_slice(&b).ok());
        if let Some(w) = app.get_webview_window(WIDGETS) {
            mac::place_widgets(&w, at, WIDGETS_WIDTH, height.clamp(60.0, 760.0), dark);
        }
    });
}

/// Remembers where they were dragged to, once they have stopped.
pub fn widgets_moved<R: Runtime>(app: &AppHandle<R>) {
    let mine = {
        let d = desk(app);
        let mut l = d.live();
        l.drags += 1;
        l.drags
    };
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(700));
        if desk(&handle).live().drags != mine {
            return;
        }
        on_main(&handle, |app| {
            let at = app.get_webview_window(WIDGETS).and_then(|w| mac::corner(&w));
            if let Some(json) = at.and_then(|at| serde_json::to_vec(&at).ok()) {
                let _ = fs::write(&desk(app).place, json);
            }
        });
    });
}

// ---- Switches --------------------------------------------------------------------------------

pub fn status<R: Runtime>(app: &AppHandle<R>) -> Status {
    let d = desk(app);
    let l = d.live();
    Status { choices: l.choices.clone(), at_login: mac::opens_at_login(), keys_problem: l.keys_problem.clone(), copy_keys_problem: l.copy_keys_problem.clone(), can_snip: mac::can_record_screen(), can_copy: mac::may_see_copies() }
}

fn tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<TrayIcon<R>> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[&item("deskOpen", "Open Crate")?, &item("deskFind", "Search Your Files…")?, &item("deskCopies", "Copy History…")?, &PredefinedMenuItem::separator(app)?, &item("deskSettings", "Menu Bar Settings…")?, &PredefinedMenuItem::separator(app)?, &item("deskQuit", "Quit Crate")?],
    )?;
    TrayIconBuilder::with_id(TRAY)
        .icon(tauri::include_image!("icons/tray.png"))
        .tooltip("Crate")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Down, .. } = event {
                toggle(tray.app_handle(), Mode::Panel);
            }
        })
        .build(app)
}

/// The icon's own menu. True when the item was one of these.
pub fn menu_event<R: Runtime>(app: &AppHandle<R>, id: &str) -> bool {
    match id {
        "deskOpen" => show_main(app),
        "deskFind" => open(app, Mode::Find, None),
        "deskCopies" if desk(app).choices().copies => open(app, Mode::Copies, None),
        "deskSettings" | "deskCopies" => {
            ask(app, Ask::Go { place: "menubar".into() });
            show_main(app);
        }
        "deskQuit" => {
            desk(app).quit();
            app.exit(0);
        }
        _ => return false,
    }
    true
}

/// Takes one combination of keys from every app. Says why when it can't.
fn listen<R: Runtime>(app: &AppHandle<R>, keys: &str, mode: Mode) -> Option<String> {
    let Ok(shortcut) = keys.parse::<Shortcut>() else { return Some("Crate can't use those keys. Choose others.".into()) };
    let set = app.global_shortcut().on_shortcut(shortcut, move |app, _, event| {
        if event.state == ShortcutState::Pressed {
            toggle(app, mode);
        }
    });
    set.err().map(|_| "Another app is using those keys. Choose others.".into())
}

/// Puts the choices into effect. The keys, for search and for what was copied, are what can fail.
fn apply<R: Runtime>(app: &AppHandle<R>, c: &Choices) -> tauri::Result<(Option<String>, Option<String>)> {
    match (c.menu_bar, app.tray_by_id(TRAY)) {
        (true, None) => drop(tray(app)?),
        (true, Some(t)) => t.set_visible(true)?,
        (false, Some(t)) => t.set_visible(false)?,
        (false, None) => {}
    }
    widgets(app, c.widgets)?;
    let _ = app.global_shortcut().unregister_all();
    let search = if c.search { listen(app, &c.keys, Mode::Find) } else { None };
    let copies = if c.copies { listen(app, &c.copy_keys, Mode::Copies) } else { None };
    Ok((search, copies))
}

/// Main thread only.
pub fn start<R: Runtime>(app: &AppHandle<R>) {
    let choices = desk(app).choices();
    let (search, copies) = apply(app, &choices).unwrap_or_else(|e| (Some(e.to_string()), None));
    {
        let d = desk(app);
        let mut l = d.live();
        l.keys_problem = search;
        l.copy_keys_problem = copies;
    }
    if choices.copies {
        watch_copies(app, true);
    }
    if choices.stays() {
        let _ = mini(app);
    }
    let on_drag = app.clone();
    mac::watch_drags(move |on| dragging(&on_drag, on));
    let on_service = app.clone();
    mac::offer_services(move |service, paths| from_finder(&on_service, service, paths));
}

pub fn set<R: Runtime>(app: &AppHandle<R>, choices: Choices, at_login: bool) -> Result<(), String> {
    if at_login != mac::opens_at_login() {
        mac::open_at_login(at_login)?;
    }
    if choices.keys.len() > 60 || choices.copy_keys.len() > 60 {
        return Err("Crate can't use those keys. Choose others.".into());
    }
    let before = desk(app).choices().copies;
    desk(app).save(&choices)?;
    let (tx, rx) = std::sync::mpsc::channel();
    let wanted = choices.clone();
    on_main(app, move |app| {
        let _ = tx.send(apply(app, &wanted).map_err(|e| e.to_string()));
    });
    let (search, copies) = rx.recv_timeout(Duration::from_secs(5)).map_err(|_| "macOS didn't answer. Try again.".to_string())??;
    let on = choices.copies;
    {
        let d = desk(app);
        let mut l = d.live();
        l.choices = choices;
        l.keys_problem = search;
        l.copy_keys_problem = copies;
    }
    if on != before {
        on_main(app, move |app| watch_copies(app, on));
    }
    widgets_changed(app); // They ask which parts to show.
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn choices_survive_missing_and_unknown_fields() {
        let c: Choices = serde_json::from_str(r#"{"shelf":false,"later":1}"#).unwrap();
        assert_eq!(c, Choices { shelf: false, ..Default::default() });
        assert!(c.stays());
        assert!(!Choices { menu_bar: false, search: false, shelf: false, ..Default::default() }.stays());
    }

    #[test]
    fn the_first_keys_can_be_used() {
        assert!(DEFAULT_KEYS.parse::<Shortcut>().is_ok() && DEFAULT_COPY_KEYS.parse::<Shortcut>().is_ok());
    }

    #[test]
    fn the_small_window_cannot_name_files() {
        assert!(serde_json::from_str::<MiniAsk>(r#"{"kind":"add","files":{"files":[],"skipped":[]}}"#).is_err());
        assert!(matches!(serde_json::from_str(r#"{"kind":"open","id":"a"}"#), Ok(MiniAsk::Open { .. })));
    }
}
