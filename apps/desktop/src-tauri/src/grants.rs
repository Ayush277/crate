//! The web view never gets to name a path on disk. Paths come only from the person: files chosen
//! in an Open dialog or dropped from Finder can be read once, and a location chosen in a Save
//! dialog can be written once. The web view sees an opaque token for each.

use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// Files larger than this aren't read into the app (the largest format limit is 500 MB).
pub const MAX_READ_BYTES: u64 = 1024 * 1024 * 1024;
/// At most this many files from one drop or Open.
pub const MAX_FILES: usize = 2000;

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Granted {
    pub token: String,
    pub name: String,
    pub size: u64,
    /// Milliseconds since 1970, used as the file's last-modified time.
    pub modified_ms: f64,
}

#[derive(Debug, Serialize, Default, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    pub files: Vec<Granted>,
    /// Folders, links and unreadable items that were left out.
    pub skipped: Vec<String>,
}

enum Grant {
    Read(PathBuf),
    Write(PathBuf),
}

#[derive(Default)]
pub struct Grants {
    next: AtomicU64,
    map: Mutex<HashMap<String, Grant>>,
}

fn name_of(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| p.to_string_lossy().into_owned())
}

impl Grants {
    fn token(&self) -> String {
        format!("g{}", self.next.fetch_add(1, Ordering::Relaxed) + 1)
    }

    fn map(&self) -> std::sync::MutexGuard<'_, HashMap<String, Grant>> {
        self.map.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Grants one read of each regular file. Folders and symbolic links are skipped and named,
    /// so the app can say what it left out.
    pub fn grant_reads(&self, paths: impl IntoIterator<Item = PathBuf>) -> Selection {
        let mut sel = Selection::default();
        for path in paths {
            let meta = fs::symlink_metadata(&path);
            match meta {
                Ok(m) if m.file_type().is_file() && sel.files.len() < MAX_FILES => {
                    let token = self.token();
                    let modified_ms = m
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as f64)
                        .unwrap_or(0.0);
                    sel.files.push(Granted { token: token.clone(), name: name_of(&path), size: m.len(), modified_ms });
                    self.map().insert(token, Grant::Read(path));
                }
                _ => sel.skipped.push(name_of(&path)),
            }
        }
        sel
    }

    pub fn grant_write(&self, path: PathBuf) -> String {
        let token = self.token();
        self.map().insert(token.clone(), Grant::Write(path));
        token
    }

    /// Reads a granted file. Each grant is used up by one read.
    pub fn read(&self, token: &str) -> Result<Vec<u8>, String> {
        // Take the grant in its own statement: a guard in the match would still be held below.
        let grant = self.map().remove(token);
        let path = match grant {
            Some(Grant::Read(p)) => p,
            Some(g) => {
                self.map().insert(token.to_string(), g);
                return Err("That file wasn't chosen for opening.".into());
            }
            None => return Err("That file is no longer available. Choose it again.".into()),
        };
        let meta = fs::symlink_metadata(&path).map_err(|e| format!("Couldn't read {}: {e}", name_of(&path)))?;
        if !meta.file_type().is_file() {
            return Err(format!("{} is no longer a file.", name_of(&path)));
        }
        if meta.len() > MAX_READ_BYTES {
            return Err(format!("{} is larger than 1 GB, so Crate can't open it.", name_of(&path)));
        }
        fs::read(&path).map_err(|e| format!("Couldn't read {}: {e}", name_of(&path)))
    }

    /// Writes to a location chosen in a Save dialog. Each grant is used up by one write.
    pub fn write(&self, token: &str, data: &[u8]) -> Result<(), String> {
        let grant = self.map().remove(token);
        let path = match grant {
            Some(Grant::Write(p)) => p,
            Some(g) => {
                self.map().insert(token.to_string(), g);
                return Err("That location wasn't chosen for saving.".into());
            }
            None => return Err("That save location is no longer available. Save again.".into()),
        };
        let dir = path.parent().ok_or("That save location isn't valid.")?;
        let temp = dir.join(format!(".{}.crate-partial", name_of(&path)));
        let result = (|| -> std::io::Result<()> {
            use std::io::Write;
            let mut f = fs::File::create(&temp)?;
            f.write_all(data)?;
            f.sync_all()?;
            fs::rename(&temp, &path)
        })();
        result.map_err(|e| {
            let _ = fs::remove_file(&temp);
            format!("Couldn't save {}: {e}", name_of(&path))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_only_granted_files_once() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("ä notes.txt");
        fs::write(&a, b"hi").unwrap();
        fs::create_dir(dir.path().join("folder")).unwrap();
        let g = Grants::default();
        let sel = g.grant_reads([a.clone(), dir.path().join("folder"), dir.path().join("missing")]);
        assert_eq!(sel.files.len(), 1);
        assert_eq!(sel.files[0].name, "ä notes.txt");
        assert_eq!(sel.files[0].size, 2);
        assert_eq!(sel.skipped, vec!["folder".to_string(), "missing".to_string()]);
        let t = &sel.files[0].token;
        assert_eq!(g.read(t).unwrap(), b"hi");
        assert!(g.read(t).is_err(), "a grant is used once");
        assert!(g.read("g999").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn skips_symbolic_links() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("t.txt");
        fs::write(&target, b"x").unwrap();
        let link = dir.path().join("link.txt");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let sel = Grants::default().grant_reads([link]);
        assert!(sel.files.is_empty());
        assert_eq!(sel.skipped, vec!["link.txt".to_string()]);
    }

    #[test]
    fn writes_only_to_chosen_locations_and_never_reads_them() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("export.docx");
        let g = Grants::default();
        let t = g.grant_write(out.clone());
        assert!(g.read(&t).is_err(), "a save location can't be read");
        g.write(&t, b"data").unwrap();
        assert_eq!(fs::read(&out).unwrap(), b"data");
        assert!(g.write(&t, b"again").is_err());
        let sel = g.grant_reads([out]);
        assert!(g.write(&sel.files[0].token, b"x").is_err(), "a read grant can't write");
    }
}
