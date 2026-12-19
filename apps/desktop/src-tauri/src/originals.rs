//! Files opened from Finder (double-click, Open With, or dropped on Crate's Dock icon), and saving an
//! edited copy back over the original. The page never names a path: macOS hands over the paths, and
//! the page only learns a token, then a library id.

use crate::grants::{Grants, Selection};
use crate::store::{Origin, Store, StoreError};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Paths waiting for the page to collect them, and the path behind each token it collected.
#[derive(Default)]
pub struct Opened {
    waiting: Mutex<Vec<PathBuf>>,
    collected: Mutex<HashMap<String, PathBuf>>,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OpenedSelection {
    #[serde(flatten)]
    pub selection: Selection,
    /// Token → the library file already made from that same original, if the original hasn't changed since.
    pub known: HashMap<String, String>,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OriginStatus {
    pub name: String,
    /// For showing to the person, with the home folder as "~".
    pub shown: String,
    /// "same", "changed" (by another app since Crate read or saved it) or "missing".
    pub state: &'static str,
    /// The library version the original matched when it was opened or last saved.
    pub version: String,
}

/// Size and modified time: enough to notice another app changing the file.
pub fn stamp(path: &Path) -> Option<String> {
    let m = fs::symlink_metadata(path).ok().filter(|m| m.file_type().is_file())?;
    let t = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
    Some(format!("{}-{}", m.len(), t.as_nanos()))
}

fn shown(path: &Path) -> String {
    match std::env::var_os("HOME").and_then(|h| path.strip_prefix(PathBuf::from(h)).ok().map(Path::to_path_buf)) {
        Some(rest) => format!("~/{}", rest.display()),
        None => path.display().to_string(),
    }
}

fn name_of(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

impl Opened {
    pub fn push(&self, paths: impl IntoIterator<Item = PathBuf>) {
        // Finder can hand over a symbolic link; the file it points to is the original.
        let paths = paths.into_iter().map(|p| fs::canonicalize(&p).unwrap_or(p));
        self.waiting.lock().unwrap_or_else(|p| p.into_inner()).extend(paths);
    }

    pub fn take(&self, grants: &Grants, store: &Store) -> Result<OpenedSelection, StoreError> {
        let paths = std::mem::take(&mut *self.waiting.lock().unwrap_or_else(|p| p.into_inner()));
        let mut out = OpenedSelection::default();
        let mut collected = self.collected.lock().unwrap_or_else(|p| p.into_inner());
        for path in paths {
            let one = grants.grant_reads([path.clone()]);
            for f in &one.files {
                if let Some((id, origin)) = store.origin_at(&path)? {
                    if stamp(&path).as_deref() == Some(&origin.stamp) {
                        out.known.insert(f.token.clone(), id);
                    }
                }
                collected.insert(f.token.clone(), path.clone());
            }
            out.selection.files.extend(one.files);
            out.selection.skipped.extend(one.skipped);
        }
        Ok(out)
    }

    /// Remembers that library file `id` came from the original behind `token`.
    pub fn link(&self, store: &Store, id: &str, token: &str, version: &str) -> Result<(), StoreError> {
        let path = self.collected.lock().unwrap_or_else(|p| p.into_inner()).remove(token).ok_or_else(|| StoreError::failed("That file is no longer available."))?;
        let stamp = stamp(&path).ok_or_else(|| StoreError::failed(format!("{} is no longer there.", name_of(&path))))?;
        store.put_origin(id, &Origin { path, stamp, version: version.to_string() })
    }
}

pub fn status(store: &Store, id: &str) -> Result<Option<OriginStatus>, StoreError> {
    Ok(store.origin(id)?.map(|o| OriginStatus {
        name: name_of(&o.path),
        shown: shown(&o.path),
        state: match stamp(&o.path) {
            None => "missing",
            Some(s) if s == o.stamp => "same",
            Some(_) => "changed",
        },
        version: o.version,
    }))
}

/// Replaces the original with `data`. Refuses when another app changed it, unless `force`.
/// The new contents are written beside it first and swapped in, so a failure never leaves half a file.
pub fn write(store: &Store, id: &str, version: &str, force: bool, data: &[u8]) -> Result<(), StoreError> {
    let origin = store.origin(id)?.ok_or_else(|| StoreError::failed("Crate doesn't know where this file came from."))?;
    let name = name_of(&origin.path);
    let now = stamp(&origin.path).ok_or_else(|| StoreError::failed(format!("{name} was moved or deleted. Save a copy instead.")))?;
    if now != origin.stamp && !force {
        return Err(StoreError::failed(format!("{name} was changed by another app since Crate opened it.")));
    }
    let dir = origin.path.parent().ok_or_else(|| StoreError::failed("That location isn't valid."))?;
    let temp = dir.join(format!(".{name}.crate-partial"));
    let result = (|| -> std::io::Result<()> {
        // Copying first keeps the original's permissions, Finder tags and other attributes.
        fs::copy(&origin.path, &temp)?;
        let mut f = fs::OpenOptions::new().write(true).truncate(true).open(&temp)?;
        f.write_all(data)?;
        f.set_modified(std::time::SystemTime::now())?;
        f.sync_all()?;
        fs::rename(&temp, &origin.path)
    })();
    result.map_err(|e| {
        let _ = fs::remove_file(&temp);
        StoreError::failed(format!("Couldn't save {name}: {e}"))
    })?;
    let stamp = stamp(&origin.path).unwrap_or_default();
    store.put_origin(id, &Origin { path: origin.path, stamp, version: version.to_string() })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "11111111-1111-4111-8111-111111111111";

    fn opened(dir: &Path) -> (Store, Grants, Opened, PathBuf) {
        let file = fs::canonicalize(dir).unwrap().join("budget.csv");
        fs::write(&file, b"a,b").unwrap();
        (Store::open(&dir.join("library")).unwrap(), Grants::default(), Opened::default(), file)
    }

    #[test]
    fn opens_links_and_saves_back() {
        let dir = tempfile::tempdir().unwrap();
        let (store, grants, opened, file) = opened(dir.path());
        opened.push([file.clone()]);
        let sel = opened.take(&grants, &store).unwrap();
        assert!(sel.known.is_empty());
        assert!(opened.take(&grants, &store).unwrap().selection.files.is_empty(), "collected once");
        let token = &sel.selection.files[0].token;
        assert_eq!(grants.read(token).unwrap(), b"a,b");
        opened.link(&store, ID, token, "v1").unwrap();
        assert!(opened.link(&store, ID, token, "v1").is_err(), "a token links once");
        assert_eq!(status(&store, ID).unwrap().unwrap().state, "same");

        write(&store, ID, "v2", false, b"a,b,c").unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"a,b,c");
        let s = status(&store, ID).unwrap().unwrap();
        assert_eq!((s.state, s.version.as_str(), s.name.as_str()), ("same", "v2", "budget.csv"));
        assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 2, "nothing left behind");

        // The same original opens the library file it already made.
        opened.push([file]);
        let again = opened.take(&grants, &store).unwrap();
        assert_eq!(again.known.values().collect::<Vec<_>>(), vec![ID]);
    }

    #[test]
    fn never_overwrites_someone_elses_change_unless_told_to() {
        let dir = tempfile::tempdir().unwrap();
        let (store, grants, opened, file) = opened(dir.path());
        opened.push([file.clone()]);
        let token = opened.take(&grants, &store).unwrap().selection.files[0].token.clone();
        opened.link(&store, ID, &token, "v1").unwrap();
        fs::write(&file, b"changed elsewhere").unwrap();
        assert_eq!(status(&store, ID).unwrap().unwrap().state, "changed");
        assert!(write(&store, ID, "v2", false, b"mine").is_err());
        assert_eq!(fs::read(&file).unwrap(), b"changed elsewhere");
        opened.push([file.clone()]);
        assert!(opened.take(&grants, &store).unwrap().known.is_empty(), "a changed original is read again");
        write(&store, ID, "v2", true, b"mine").unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"mine");
        fs::remove_file(&file).unwrap();
        assert_eq!(status(&store, ID).unwrap().unwrap().state, "missing");
        assert!(write(&store, ID, "v3", true, b"x").is_err());
        assert!(!file.exists(), "a deleted original isn't brought back");
        assert!(status(&store, "22222222-2222-4222-8222-222222222222").unwrap().is_none());
    }

    #[cfg(unix)]
    #[test]
    fn keeps_the_originals_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let (store, grants, opened, file) = opened(dir.path());
        fs::set_permissions(&file, fs::Permissions::from_mode(0o640)).unwrap();
        opened.push([file.clone()]);
        let token = opened.take(&grants, &store).unwrap().selection.files[0].token.clone();
        opened.link(&store, ID, &token, "v1").unwrap();
        write(&store, ID, "v2", false, b"new").unwrap();
        assert_eq!(fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o640);
    }
}
