//! Connected folders: folders elsewhere on this Mac (cloud-synced folders, external drives) that
//! Crate can browse and copy from. Read-only: nothing here writes, moves or deletes.
//!
//! The page addresses a file by connection id and a list of path segments, never by a full path.
//! Each segment is checked, symbolic links are never followed, and every resolved path must stay
//! inside the connected folder.

use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const MAX_ENTRIES: usize = 5000;
pub const MAX_READ: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub kind: &'static str,
    pub size: u64,
    pub modified_at: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub entries: Vec<Entry>,
    /// More entries exist than were returned.
    pub truncated: bool,
}

fn check_segment(s: &str) -> Result<(), String> {
    let ok = !s.is_empty() && s != "." && s != ".." && !s.contains('/') && !s.contains('\\') && !s.contains('\0');
    if ok {
        Ok(())
    } else {
        Err("That location isn't valid.".into())
    }
}

/// The real path for `segments` under `root`, refusing anything that would leave it or pass
/// through a symbolic link.
pub fn resolve(root: &Path, segments: &[String]) -> Result<PathBuf, String> {
    let base = fs::canonicalize(root).map_err(|_| "The connected folder can't be found. It may have been moved, renamed or disconnected.".to_string())?;
    let mut path = base.clone();
    for s in segments {
        check_segment(s)?;
        path.push(s);
        let meta = fs::symlink_metadata(&path).map_err(|_| format!("“{s}” isn't there any more."))?;
        if meta.file_type().is_symlink() {
            return Err("Crate doesn't follow links inside connected folders.".into());
        }
    }
    if !path.starts_with(&base) || path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("That location is outside the connected folder.".into());
    }
    Ok(path)
}

fn millis(meta: &fs::Metadata) -> f64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

/// Folders first, then files, by name. Hidden entries and links are left out.
pub fn list(root: &Path, segments: &[String]) -> Result<Listing, String> {
    let dir = resolve(root, segments)?;
    let read = fs::read_dir(&dir).map_err(|e| format!("Couldn't read this folder: {e}"))?;
    let mut entries = Vec::new();
    let mut truncated = false;
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(item.path()) else { continue };
        let kind = if meta.is_dir() {
            "folder"
        } else if meta.is_file() {
            "file"
        } else {
            continue;
        };
        if entries.len() == MAX_ENTRIES {
            truncated = true;
            break;
        }
        entries.push(Entry { name, kind, size: if meta.is_file() { meta.len() } else { 0 }, modified_at: millis(&meta) });
    }
    entries.sort_by(|a, b| b.kind.cmp(a.kind).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(Listing { entries, truncated })
}

pub fn read(root: &Path, segments: &[String]) -> Result<Vec<u8>, String> {
    if segments.is_empty() {
        return Err("Choose a file.".into());
    }
    let path = resolve(root, segments)?;
    let meta = fs::metadata(&path).map_err(|e| format!("Couldn't read the file: {e}"))?;
    if !meta.is_file() {
        return Err("That isn't a file.".into());
    }
    if meta.len() > MAX_READ {
        return Err("That file is larger than Crate can copy (2 GB).".into());
    }
    fs::read(&path).map_err(|e| format!("Couldn't read the file: {e}"))
}

/// What kind of place a folder is, from where it lives, for its label. Never shown as a path.
pub fn source_of(path: &Path) -> &'static str {
    let p = path.to_string_lossy();
    if p.contains("/Library/CloudStorage/GoogleDrive") || p.contains("/Google Drive") {
        "Google Drive folder"
    } else if p.contains("/Library/CloudStorage/OneDrive") || p.contains("/OneDrive") {
        "OneDrive folder"
    } else if p.contains("/Library/CloudStorage/Dropbox") || p.contains("/Dropbox") {
        "Dropbox folder"
    } else if p.contains("/Library/Mobile Documents/com~apple~CloudDocs") {
        "iCloud Drive folder"
    } else if p.starts_with("/Volumes/") {
        "External drive"
    } else {
        "Folder on this Mac"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_reads_and_stays_inside_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("Connected");
        fs::create_dir_all(root.join("Sub")).unwrap();
        fs::write(root.join("b.txt"), "bee").unwrap();
        fs::write(root.join("Sub/a.txt"), "ay").unwrap();
        fs::write(root.join(".hidden"), "x").unwrap();
        fs::write(dir.path().join("secret.txt"), "no").unwrap();
        std::os::unix::fs::symlink(dir.path().join("secret.txt"), root.join("link.txt")).unwrap();

        let l = list(&root, &[]).unwrap();
        let names: Vec<_> = l.entries.iter().map(|e| (e.name.as_str(), e.kind)).collect();
        assert_eq!(names, vec![("Sub", "folder"), ("b.txt", "file")]);
        assert_eq!(read(&root, &["Sub".into(), "a.txt".into()]).unwrap(), b"ay");

        assert!(read(&root, &["..".into(), "secret.txt".into()]).is_err());
        assert!(read(&root, &["Sub/../../secret.txt".into()]).is_err());
        assert!(read(&root, &["link.txt".into()]).is_err());
        assert!(read(&root, &["Sub".into()]).is_err());
        assert!(list(&dir.path().join("Gone"), &[]).is_err());
    }

    #[test]
    fn names_the_kind_of_place() {
        assert_eq!(source_of(Path::new("/Users/a/Library/CloudStorage/GoogleDrive-x@y/My Drive")), "Google Drive folder");
        assert_eq!(source_of(Path::new("/Volumes/USB")), "External drive");
        assert_eq!(source_of(Path::new("/Users/a/Documents")), "Folder on this Mac");
    }
}
