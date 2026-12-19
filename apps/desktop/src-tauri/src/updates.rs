//! Updates from Crate's website. Every deploy of the website also publishes the same build as one
//! archive with a description (apps/web/scripts/build-info.mjs). When the person says yes, Crate downloads
//! it, checks it against the description, unpacks it beside the library and shows it instead of the
//! build inside the app. Only Crate's own address is ever asked, over HTTPS, and the page can't choose what is
//! installed. A build that doesn't start is dropped the next time Crate opens.
//!
//! This replaces the pages only. A change to the native code here needs a new app: shell.json says
//! which version of it a build expects.

use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::borrow::Cow;
use std::collections::HashMap;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex, RwLock};
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{App, Assets, Runtime};

const SOURCE: &str = "https://cratefiles.vercel.app/app-update/";
const MAX_ARCHIVE: u64 = 100 * 1024 * 1024;
const MAX_UNPACKED: u64 = 400 * 1024 * 1024;
/// Inside every build, describing it.
pub const BUILD_FILE: &str = "crate-build.json";

/// The native side's version; the pages are built knowing the same file.
pub fn shell() -> u32 {
    #[derive(Deserialize)]
    struct Shell {
        shell: u32,
    }
    serde_json::from_str::<Shell>(include_str!("../../../web/src/lib/desktop/shell.json")).expect("shell.json").shell
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Build {
    pub version: String,
    /// When its code was committed, in seconds; a build never replaces a newer one.
    pub built: u64,
    pub shell: u32,
    #[serde(default)]
    pub title: String,
}

#[derive(Debug, Clone, Deserialize)]
struct Manifest {
    #[serde(flatten)]
    build: Build,
    size: u64,
    sha256: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub version: String,
    pub title: String,
    pub size: u64,
    /// The update also needs a newer Mac app, which this one can't install by itself.
    pub needs_app: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
struct State {
    version: Option<String>,
    /// The page said it started properly.
    #[serde(default)]
    confirmed: bool,
    /// The confirmed build before it, to go back to.
    #[serde(default)]
    previous: Option<String>,
}

/// An unpacked build on disk.
struct Installed {
    dir: PathBuf,
    build: Build,
    /// The inline scripts of each page, for its content security policy.
    hashes: HashMap<String, Vec<String>>,
}

#[derive(Default)]
pub struct Updates {
    root: RwLock<Option<PathBuf>>,
    built_in: RwLock<Option<Build>>,
    /// Kept for the life of the app once shown; there are only ever one or two.
    current: RwLock<Option<&'static Installed>>,
    busy: Mutex<()>,
}

fn valid_version(v: &str) -> bool {
    (7..=64).contains(&v.len()) && v.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

fn read_build(dir: &Path) -> Result<Build, String> {
    let data = std::fs::read(dir.join(BUILD_FILE)).map_err(|_| "The update is missing its description.".to_string())?;
    serde_json::from_slice(&data).map_err(|_| "The update's description can't be read.".to_string())
}

/// The same hashes Tauri works out when it bundles a page (tauri-codegen), for pages it didn't bundle.
fn script_hashes(html: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = html;
    while let Some(i) = rest.find("<script") {
        rest = &rest[i + 7..];
        let Some(open) = rest.find('>') else { break };
        rest = &rest[open + 1..];
        let Some(close) = rest.find("</script") else { break };
        let body = &rest[..close];
        rest = &rest[close..];
        if !body.is_empty() {
            let text = body.replace("\r\n", "\n").replace('\r', "\n");
            out.push(format!("'sha256-{}'", base64::engine::general_purpose::STANDARD.encode(Sha256::digest(text.as_bytes()))));
        }
    }
    out
}

fn load(dir: PathBuf) -> Result<Installed, String> {
    let build = read_build(&dir)?;
    if !dir.join("app/index.html").is_file() {
        return Err("The update is incomplete.".into());
    }
    let mut hashes = HashMap::new();
    let mut folders = vec![dir.clone()];
    while let Some(folder) = folders.pop() {
        for entry in std::fs::read_dir(&folder).map_err(|e| e.to_string())?.flatten() {
            let path = entry.path();
            if path.is_dir() {
                folders.push(path);
            } else if path.extension().is_some_and(|e| e == "html") {
                let html = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
                let key = format!("/{}", path.strip_prefix(&dir).unwrap_or(&path).to_string_lossy());
                hashes.insert(key, script_hashes(&html));
            }
        }
    }
    Ok(Installed { dir, build, hashes })
}

impl Installed {
    fn read(&self, key: &str) -> Option<Vec<u8>> {
        let relative = Path::new(key.trim_start_matches('/'));
        if !relative.components().all(|c| matches!(c, Component::Normal(_))) {
            return None;
        }
        let path = self.dir.join(relative);
        path.is_file().then(|| std::fs::read(path).ok()).flatten()
    }
}

fn load_state(root: &Path) -> State {
    std::fs::read(root.join("state.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn save_state(root: &Path, state: &State) -> Result<(), String> {
    let temp = root.join("state.json.tmp");
    std::fs::write(&temp, serde_json::to_vec(state).map_err(|e| e.to_string())?)
        .and_then(|()| std::fs::rename(&temp, root.join("state.json")))
        .map_err(|e| format!("Couldn't save the update: {e}"))
}

/// Removes everything except the builds still in use.
fn tidy(root: &Path, keep: &State) {
    let Ok(entries) = std::fs::read_dir(root) else { return };
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if name == "state.json" || Some(&name) == keep.version.as_ref() || Some(&name) == keep.previous.as_ref() {
            continue;
        }
        let path = e.path();
        let _ = if path.is_dir() { std::fs::remove_dir_all(path) } else { std::fs::remove_file(path) };
    }
}

/// Unpacks an archive that has already matched its checksum. Only plain files and folders inside `into` are made.
fn unpack(archive: &Path, into: &Path) -> Result<(), String> {
    let bad = |e: std::io::Error| format!("The update couldn't be unpacked: {e}");
    let file = std::fs::File::open(archive).map_err(bad)?;
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(file).take(MAX_UNPACKED));
    for entry in tar.entries().map_err(bad)? {
        let mut entry = entry.map_err(bad)?;
        let kind = entry.header().entry_type();
        if !kind.is_file() && !kind.is_dir() {
            return Err("The update contains something Crate doesn't expect.".into());
        }
        // unpack_in refuses paths that lead outside the folder.
        if !entry.unpack_in(into).map_err(bad)? {
            return Err("The update contains something Crate doesn't expect.".into());
        }
    }
    Ok(())
}

fn source() -> String {
    // Only development builds can be pointed elsewhere, to test an update from this computer.
    #[cfg(debug_assertions)]
    if let Ok(s) = std::env::var("CRATE_UPDATE_SOURCE") {
        return s;
    }
    SOURCE.to_string()
}

/// macOS's own curl, with the system's certificates. `-q` ignores the person's curl settings; redirects aren't followed.
fn fetch(url: &str, to: Option<&Path>, max: u64, seconds: u32) -> Result<Vec<u8>, String> {
    let protocol = if cfg!(debug_assertions) { "=http,https" } else { "=https" };
    let mut c = Command::new("/usr/bin/curl");
    c.args(["-q", "--fail", "--silent", "--show-error", "--proto", protocol, "--user-agent", "Crate"]);
    c.args(["--connect-timeout", "15", "--max-time", &seconds.to_string(), "--max-filesize", &max.to_string()]);
    if let Some(path) = to {
        c.arg("--output").arg(path);
    }
    let out = c.arg("--url").arg(url).output().map_err(|e| format!("Couldn't check for updates: {e}"))?;
    match out.status.code() {
        Some(0) => Ok(out.stdout),
        Some(22) => Err("Crate's website has no update to give right now. Try again later.".into()),
        _ => Err("Crate couldn't reach its website. Check your connection and try again.".into()),
    }
}

fn manifest() -> Result<Manifest, String> {
    let data = fetch(&format!("{}manifest.json", source()), None, 64 * 1024, 30)?;
    let m: Manifest = serde_json::from_slice(&data).map_err(|_| "Crate's website gave an update Crate can't read.".to_string())?;
    if !valid_version(&m.build.version) || m.size == 0 || m.size > MAX_ARCHIVE || m.sha256.len() != 64 {
        return Err("Crate's website gave an update Crate can't read.".into());
    }
    Ok(m)
}

impl Updates {
    /// Called once, before the window opens: which build to show.
    pub fn start(&self, root: PathBuf, built_in: Option<Build>) {
        let mut state = load_state(&root);
        if state.version.is_some() && !state.confirmed {
            // It was shown but never said it started, so go back to what worked.
            state = State { confirmed: state.previous.is_some(), version: state.previous.take(), previous: None };
        }
        let installed = state.version.as_deref().filter(|v| valid_version(v)).and_then(|v| load(root.join(v)).ok());
        // A newer app, or one whose native side changed, brings its own newer pages.
        let usable = installed.filter(|i| i.build.shell <= shell() && built_in.as_ref().is_none_or(|b| i.build.built > b.built));
        if usable.is_none() {
            state = State::default();
        }
        if root.exists() {
            let _ = save_state(&root, &state);
            tidy(&root, &state);
        }
        *self.current.write().unwrap() = usable.map(|i| &*Box::leak(Box::new(i)));
        *self.built_in.write().unwrap() = built_in;
        *self.root.write().unwrap() = Some(root);
    }

    fn showing(&self) -> Option<Build> {
        self.current.read().unwrap().map(|i| i.build.clone()).or_else(|| self.built_in.read().unwrap().clone())
    }

    fn is_newer(&self, b: &Build) -> bool {
        self.showing().is_none_or(|now| now.version != b.version && b.built > now.built)
    }

    pub fn check(&self) -> Result<Option<Offer>, String> {
        let m = manifest()?;
        Ok(self.is_newer(&m.build).then(|| Offer { needs_app: m.build.shell > shell(), version: m.build.version, title: m.build.title, size: m.size }))
    }

    /// Downloads, checks and unpacks the website's current build. The page reloads to show it.
    pub fn install(&self) -> Result<(), String> {
        let _one = self.busy.try_lock().map_err(|_| "Crate is already installing the update.".to_string())?;
        let root = self.root.read().unwrap().clone().ok_or("Crate isn't ready yet.")?;
        let m = manifest()?;
        if !self.is_newer(&m.build) {
            return Err("Crate is already up to date.".into());
        }
        if m.build.shell > shell() {
            return Err("This update needs a newer Crate Mac app.".into());
        }
        std::fs::create_dir_all(&root).map_err(|e| format!("Couldn't save the update: {e}"))?;
        let archive = root.join("download.tar.gz");
        fetch(&format!("{}crate-{}.tar.gz", source(), m.build.version), Some(&archive), MAX_ARCHIVE, 600)?;
        let result = self.install_archive(&root, &archive, &m);
        let _ = std::fs::remove_file(&archive);
        result
    }

    fn install_archive(&self, root: &Path, archive: &Path, m: &Manifest) -> Result<(), String> {
        let mut hasher = Sha256::new();
        let mut file = std::fs::File::open(archive).map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 1 << 16];
        let mut size = 0u64;
        loop {
            let n = file.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            size += n as u64;
            hasher.update(&buf[..n]);
        }
        let sum: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if size != m.size || !sum.eq_ignore_ascii_case(&m.sha256) {
            return Err("The update didn't download properly, so Crate didn't install it. Try again.".into());
        }
        let temp = root.join("unpacking");
        let _ = std::fs::remove_dir_all(&temp);
        std::fs::create_dir_all(&temp).map_err(|e| format!("Couldn't save the update: {e}"))?;
        unpack(archive, &temp)?;
        if read_build(&temp)? != m.build {
            return Err("The update isn't the one Crate's website described.".into());
        }
        load(temp.clone())?;
        let dir = root.join(&m.build.version);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::rename(&temp, &dir).map_err(|e| format!("Couldn't save the update: {e}"))?;
        let installed = load(dir)?;
        let old = load_state(root);
        let state = State { version: Some(m.build.version.clone()), confirmed: false, previous: if old.confirmed { old.version } else { old.previous } };
        save_state(root, &state)?;
        *self.current.write().unwrap() = Some(Box::leak(Box::new(installed)));
        Ok(())
    }

    /// The page started and opened the library: keep this build, and clear out older ones.
    pub fn confirm(&self) -> Result<(), String> {
        let Some(root) = self.root.read().unwrap().clone() else { return Ok(()) };
        let mut state = load_state(&root);
        if state.version.is_none() || state.confirmed || self.busy.try_lock().is_err() {
            return Ok(());
        }
        state.confirmed = true;
        state.previous = None;
        save_state(&root, &state)?;
        tidy(&root, &state);
        Ok(())
    }
}

/// What the window loads: the installed update if there is one, otherwise the build inside the app.
/// Never a mix, since the files of two builds don't fit together.
pub struct Pages<R: Runtime> {
    pub built_in: Box<dyn Assets<R>>,
    pub updates: Arc<Updates>,
}

impl<R: Runtime> Assets<R> for Pages<R> {
    fn setup(&self, app: &App<R>) {
        self.built_in.setup(app);
    }
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        match *self.updates.current.read().unwrap() {
            Some(i) => i.read(key.as_ref()).map(Cow::Owned),
            None => self.built_in.get(key),
        }
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.built_in.iter()
    }
    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        match *self.updates.current.read().unwrap() {
            Some(i) => Box::new(i.hashes.get(html_path.as_ref()).into_iter().flatten().map(|h| CspHash::Script(h))),
            None => self.built_in.csp_hashes(html_path),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const OLD: &str = "aaaaaaa1";
    const NEW: &str = "bbbbbbb2";
    const NEWER: &str = "ccccccc3";

    fn build(version: &str, built: u64) -> Build {
        Build { version: version.into(), built, shell: shell(), title: "Better tables".into() }
    }

    /// An archive like the website's, with its description.
    fn archive(dir: &Path, b: &Build, extra: &[(&str, &[u8])]) -> (PathBuf, Manifest) {
        let path = dir.join(format!("{}.tar.gz", b.version));
        let gz = flate2::write::GzEncoder::new(std::fs::File::create(&path).unwrap(), flate2::Compression::fast());
        let mut tar = tar::Builder::new(gz);
        let info = serde_json::to_vec(b).unwrap();
        let page = format!("<html><script>one()</script><script src=\"/a.js\"></script>{}</html>", b.version);
        for (name, data) in [(BUILD_FILE, info.as_slice()), ("app/index.html", page.as_bytes())].iter().chain(extra) {
            let mut h = tar::Header::new_gnu();
            h.set_size(data.len() as u64);
            h.set_mode(0o644);
            h.as_gnu_mut().unwrap().name[..name.len()].copy_from_slice(name.as_bytes()); // set_path refuses bad names
            h.set_cksum();
            tar.append(&h, *data).unwrap();
        }
        tar.into_inner().unwrap().finish().unwrap();
        let data = std::fs::read(&path).unwrap();
        let sha256 = Sha256::digest(&data).iter().map(|x| format!("{x:02x}")).collect();
        (path, Manifest { build: b.clone(), size: data.len() as u64, sha256 })
    }

    fn started(root: &Path, built_in: u64) -> Updates {
        let u = Updates::default();
        u.start(root.to_path_buf(), Some(build(OLD, built_in)));
        u
    }

    fn version(u: &Updates) -> String {
        u.showing().unwrap().version
    }

    #[test]
    fn installs_confirms_and_keeps_an_update() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("updates");
        std::fs::create_dir(&root).unwrap();
        let (file, m) = archive(d.path(), &build(NEW, 20), &[]);
        let u = started(&root, 10);
        assert!(u.is_newer(&m.build));
        u.install_archive(&root, &file, &m).unwrap();
        assert_eq!(version(&u), NEW);
        assert!(!u.is_newer(&m.build));
        let page = u.current.read().unwrap().unwrap();
        assert!(page.read("/app/index.html").is_some());
        assert!(page.read("/../state.json").is_none());
        assert_eq!(page.hashes["/app/index.html"].len(), 1);
        u.confirm().unwrap();
        assert_eq!(version(&started(&root, 10)), NEW);
        // A newer app wins over an older downloaded build, and clears it away.
        assert_eq!(version(&started(&root, 30)), OLD);
        assert!(!root.join(NEW).exists());
    }

    #[test]
    fn goes_back_when_an_update_never_started() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("updates");
        std::fs::create_dir(&root).unwrap();
        let (file, m) = archive(d.path(), &build(NEW, 20), &[]);
        let u = started(&root, 10);
        u.install_archive(&root, &file, &m).unwrap();
        assert_eq!(version(&started(&root, 10)), OLD);

        let u = started(&root, 10);
        u.install_archive(&root, &file, &m).unwrap();
        u.confirm().unwrap();
        let (file, m) = archive(d.path(), &build(NEWER, 30), &[]);
        u.install_archive(&root, &file, &m).unwrap();
        let again = started(&root, 10);
        assert_eq!(version(&again), NEW);
        assert_eq!(version(&started(&root, 10)), NEW);
    }

    #[test]
    fn refuses_a_damaged_mislabelled_or_hostile_archive() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("updates");
        std::fs::create_dir(&root).unwrap();
        let u = started(&root, 10);
        let (file, m) = archive(d.path(), &build(NEW, 20), &[]);
        assert!(u.install_archive(&root, &file, &Manifest { sha256: "0".repeat(64), ..m.clone() }).is_err());
        assert!(u.install_archive(&root, &file, &Manifest { build: build(NEWER, 20), ..m }).is_err());
        let (file, m) = archive(d.path(), &build(NEWER, 20), &[("../escaped.txt", b"x")]);
        assert!(u.install_archive(&root, &file, &m).is_err());
        assert!(!root.join("escaped.txt").exists());
        assert_eq!(version(&u), OLD);
    }

    #[test]
    fn hashes_scripts_the_way_tauri_does() {
        let h = script_hashes("<script>one()</script><script src=\"/a.js\"></script><script id=\"x\">two()\r\n</script>");
        assert_eq!(h.len(), 2);
        assert_eq!(h[0], format!("'sha256-{}'", base64::engine::general_purpose::STANDARD.encode(Sha256::digest(b"one()"))));
        assert_eq!(h[1], format!("'sha256-{}'", base64::engine::general_purpose::STANDARD.encode(Sha256::digest(b"two()\n"))));
    }

    #[test]
    fn never_offers_an_older_build() {
        let d = tempfile::tempdir().unwrap();
        let u = started(d.path(), 10);
        assert!(!u.is_newer(&build(NEW, 5)));
        assert!(!u.is_newer(&build(OLD, 99)));
        assert!(!valid_version("../../x"));
        assert!(SOURCE.starts_with("https://"));
    }
}
