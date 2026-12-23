//! Automatic backups. The person chooses a folder once, in a dialog; after that Crate may add its own
//! backups there and clear out its own old ones, and nothing else. The page never names a path: it
//! gives a file name, and only the exact form Crate uses for automatic backups is accepted.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub name: String,
    /// For showing: "~/Documents/Crate backups".
    pub shown: String,
}

/// Remembers the chosen folder in a small file in Crate's own data folder.
pub struct Backups {
    memory: PathBuf,
}

const PREFIX: &str = "Crate automatic backup ";

/// "Crate automatic backup 2026-12-24 10.30.zip" and nothing looser.
pub fn is_backup_name(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(PREFIX).and_then(|r| r.strip_suffix(".zip")) else { return false };
    let form = b"0000-00-00 00.00";
    rest.len() == form.len() && rest.bytes().zip(form).all(|(b, f)| if *f == b'0' { b.is_ascii_digit() } else { b == *f })
}

fn shown(path: &Path) -> String {
    match std::env::var_os("HOME").and_then(|h| path.strip_prefix(PathBuf::from(h)).ok().map(|p| p.to_path_buf())) {
        Some(rest) => format!("~/{}", rest.display()),
        None => path.display().to_string(),
    }
}

impl Backups {
    pub fn new(data: &Path) -> Self {
        Backups { memory: data.join("backup-folder.json") }
    }

    fn path(&self) -> Option<PathBuf> {
        serde_json::from_slice(&fs::read(&self.memory).ok()?).ok()
    }

    fn ready(&self) -> Result<PathBuf, String> {
        let dir = self.path().ok_or("Choose a folder for backups first.")?;
        if dir.is_dir() {
            Ok(dir)
        } else {
            Err("The backup folder can't be found. It may have been moved, renamed, or its drive disconnected.".into())
        }
    }

    pub fn folder(&self) -> Option<Folder> {
        self.path().map(|p| Folder { name: p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| p.display().to_string()), shown: shown(&p) })
    }

    pub fn choose(&self, dir: &Path) -> Result<(), String> {
        if !dir.is_dir() {
            return Err("That isn't a folder.".into());
        }
        let json = serde_json::to_vec(dir).map_err(|e| e.to_string())?;
        fs::write(&self.memory, json).map_err(|e| format!("Couldn't remember the folder: {e}"))
    }

    /// Written beside its final name first, so a backup that was cut short is never mistaken for a whole one.
    pub fn write(&self, name: &str, data: &[u8]) -> Result<(), String> {
        if !is_backup_name(name) {
            return Err("That isn't a backup's name.".into());
        }
        let dir = self.ready()?;
        let temp = dir.join(format!(".{name}.crate-partial"));
        let result = (|| -> std::io::Result<()> {
            use std::io::Write;
            let mut f = fs::File::create(&temp)?;
            f.write_all(data)?;
            f.sync_all()?;
            fs::rename(&temp, dir.join(name))
        })();
        result.map_err(|e| {
            let _ = fs::remove_file(&temp);
            format!("Couldn't save the backup: {e}")
        })
    }

    /// Removes one of Crate's own old backups. One that is already gone is fine.
    pub fn remove(&self, name: &str) -> Result<(), String> {
        if !is_backup_name(name) {
            return Err("That isn't a backup's name.".into());
        }
        let file = self.ready()?.join(name);
        match fs::symlink_metadata(&file) {
            Ok(m) if m.is_file() => fs::remove_file(&file).map_err(|e| format!("Couldn't remove an old backup: {e}")),
            _ => Ok(()),
        }
    }

    /// The folder, for showing in Finder.
    pub fn place(&self) -> Result<PathBuf, String> {
        self.ready()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NAME: &str = "Crate automatic backup 2026-12-24 10.30.zip";

    #[test]
    fn accepts_only_its_own_names() {
        assert!(is_backup_name(NAME));
        for bad in ["../x.zip", "Crate automatic backup ../../etc.zip", "Crate automatic backup 2026-12-24 10.30.zip/x", "Crate backup 2026-12-24 10.30.zip", "Crate automatic backup 2026-12-24 10:30.zip", ""] {
            assert!(!is_backup_name(bad), "{bad}");
        }
    }

    #[test]
    fn writes_and_clears_only_in_the_chosen_folder() {
        let data = tempfile::tempdir().unwrap();
        let out = tempfile::tempdir().unwrap();
        let b = Backups::new(data.path());
        assert!(b.folder().is_none());
        assert!(b.write(NAME, b"zip").is_err());
        b.choose(out.path()).unwrap();
        b.write(NAME, b"zip").unwrap();
        assert_eq!(fs::read(out.path().join(NAME)).unwrap(), b"zip");
        assert_eq!(fs::read_dir(out.path()).unwrap().count(), 1, "nothing half-written is left");
        fs::write(out.path().join("mine.zip"), b"x").unwrap();
        assert!(b.remove("mine.zip").is_err());
        b.remove(NAME).unwrap();
        b.remove(NAME).unwrap();
        assert!(out.path().join("mine.zip").exists());
    }

    #[test]
    fn says_when_the_folder_is_gone() {
        let data = tempfile::tempdir().unwrap();
        let out = tempfile::tempdir().unwrap();
        let b = Backups::new(data.path());
        b.choose(out.path()).unwrap();
        out.close().unwrap();
        assert!(b.write(NAME, b"zip").unwrap_err().contains("can't be found"));
        assert!(b.folder().is_some(), "it's still named, so the person knows which one");
    }
}
