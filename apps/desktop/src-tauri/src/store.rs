//! The desktop library: metadata in SQLite, file contents as plain files on disk.
//!
//! Records are stored as the JSON the web app writes (it validates them with the same schema as in
//! the browser), so this layer only needs to understand `id`, `fileId` and `modifiedAt`.
//! Contents live in `files/<id>`; writes go to a temporary file that is renamed into place, so a
//! crash leaves either the old contents or the new ones, never half a file.

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const SCHEMA_VERSION: i32 = 4;

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StoreError {
    /// The file was saved elsewhere since the caller opened it.
    Conflict { current: Value },
    /// The file's contents aren't in the library.
    NotFound,
    Failed { message: String },
}

impl StoreError {
    pub fn failed(message: impl Into<String>) -> Self {
        StoreError::Failed { message: message.into() }
    }
}

impl From<rusqlite::Error> for StoreError {
    fn from(e: rusqlite::Error) -> Self {
        StoreError::failed(format!("The library database failed: {e}"))
    }
}

impl From<std::io::Error> for StoreError {
    fn from(e: std::io::Error) -> Self {
        StoreError::failed(format!("Couldn't read or write a file in the library: {e}"))
    }
}

impl From<serde_json::Error> for StoreError {
    fn from(e: serde_json::Error) -> Self {
        StoreError::failed(format!("A library record isn't valid JSON: {e}"))
    }
}

pub type Result<T> = std::result::Result<T, StoreError>;

#[derive(Debug, Serialize)]
pub struct Snapshot {
    pub files: Vec<Value>,
    pub folders: Vec<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub bytes: u64,
    pub path: String,
}

/// Ids come from the web app (UUIDs). Anything else is refused, so an id can never name a path
/// outside the library folder.
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn check_id(id: &str) -> Result<()> {
    if valid_id(id) {
        Ok(())
    } else {
        Err(StoreError::failed("That file id isn't valid."))
    }
}

fn str_field<'a>(v: &'a Value, key: &str) -> Result<&'a str> {
    v.get(key).and_then(Value::as_str).ok_or_else(|| StoreError::failed(format!("A record has no {key}.")))
}

fn modified_at(v: &Value) -> f64 {
    v.get("modifiedAt").and_then(Value::as_f64).unwrap_or(0.0)
}

pub struct Store {
    conn: Mutex<Connection>,
    root: PathBuf,
    files: PathBuf,
}

/// The file on disk a library file was opened from.
#[derive(Debug, Clone, PartialEq)]
pub struct Origin {
    pub path: PathBuf,
    /// The original's size and modified time when Crate last read or wrote it.
    pub stamp: String,
    /// The library version it matched then.
    pub version: String,
}

impl Store {
    pub fn open(root: &Path) -> Result<Store> {
        let files = root.join("files");
        fs::create_dir_all(&files)?;
        let conn = Connection::open(root.join("library.sqlite3"))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "FULL")?;
        let version: i32 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if version > SCHEMA_VERSION {
            return Err(StoreError::failed("This library was written by a newer version of Crate."));
        }
        if version < 1 {
            conn.execute_batch(
                "BEGIN;
                 CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, record TEXT NOT NULL);
                 CREATE TABLE IF NOT EXISTS folders (id TEXT PRIMARY KEY, record TEXT NOT NULL);
                 CREATE TABLE IF NOT EXISTS drafts (file_id TEXT PRIMARY KEY, record TEXT NOT NULL);
                 PRAGMA user_version = 1;
                 COMMIT;",
            )?;
        }
        if version < 2 {
            conn.execute_batch(
                "BEGIN;
                 CREATE TABLE IF NOT EXISTS annotations (file_id TEXT PRIMARY KEY, record TEXT NOT NULL);
                 PRAGMA user_version = 2;
                 COMMIT;",
            )?;
        }
        if version < 3 {
            conn.execute_batch(
                "BEGIN;
                 CREATE TABLE IF NOT EXISTS connections (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, added_at REAL NOT NULL);
                 PRAGMA user_version = 3;
                 COMMIT;",
            )?;
        }
        if version < 4 {
            conn.execute_batch(
                "BEGIN;
                 CREATE TABLE IF NOT EXISTS origins (file_id TEXT PRIMARY KEY, path TEXT NOT NULL, stamp TEXT NOT NULL, version TEXT NOT NULL);
                 PRAGMA user_version = 4;
                 COMMIT;",
            )?;
        }
        let store = Store { conn: Mutex::new(conn), root: root.to_path_buf(), files };
        store.sweep_temporary()?;
        Ok(store)
    }

    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        // A panic while holding the lock can't leave SQLite inconsistent, so keep going.
        self.conn.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn path_of(&self, id: &str) -> PathBuf {
        self.files.join(id)
    }

    /// Removes half-written temporary files left by a crash.
    fn sweep_temporary(&self) -> Result<()> {
        for entry in fs::read_dir(&self.files)? {
            let entry = entry?;
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name.ends_with(".tmp") || name.ends_with(".staged") {
                let _ = fs::remove_file(entry.path());
            }
        }
        Ok(())
    }

    pub fn snapshot(&self) -> Result<Snapshot> {
        let conn = self.conn();
        let read = |table: &str| -> Result<Vec<Value>> {
            let mut stmt = conn.prepare(&format!("SELECT record FROM {table}"))?;
            let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
            let mut out = Vec::new();
            for row in rows {
                // A record that isn't JSON is passed on as null; the app counts and reports it.
                out.push(serde_json::from_str(&row?).unwrap_or(Value::Null));
            }
            Ok(out)
        };
        Ok(Snapshot { files: read("files")?, folders: read("folders")? })
    }

    fn put_records(&self, table: &str, key: &str, records: &[Value]) -> Result<()> {
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        for r in records {
            let id = str_field(r, key)?;
            check_id(id)?;
            tx.execute(&format!("INSERT OR REPLACE INTO {table} VALUES (?1, ?2)"), params![id, serde_json::to_string(r)?])?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn put_files(&self, records: &[Value]) -> Result<()> {
        self.put_records("files", "id", records)
    }

    pub fn put_folders(&self, records: &[Value]) -> Result<()> {
        self.put_records("folders", "id", records)
    }

    pub fn put_draft(&self, draft: &Value) -> Result<()> {
        self.put_records("drafts", "fileId", std::slice::from_ref(draft))
    }

    /// The record kept for one file in `drafts` or `annotations` (table names are fixed, never from input).
    fn get_for_file(&self, table: &str, file_id: &str) -> Result<Option<Value>> {
        check_id(file_id)?;
        let s: Option<String> = self.conn().query_row(&format!("SELECT record FROM {table} WHERE file_id = ?1"), [file_id], |r| r.get(0)).optional()?;
        Ok(s.map(|s| serde_json::from_str(&s)).transpose()?)
    }

    fn delete_for_file(&self, table: &str, file_id: &str) -> Result<()> {
        check_id(file_id)?;
        self.conn().execute(&format!("DELETE FROM {table} WHERE file_id = ?1"), [file_id])?;
        Ok(())
    }

    pub fn get_draft(&self, file_id: &str) -> Result<Option<Value>> {
        self.get_for_file("drafts", file_id)
    }

    pub fn delete_draft(&self, file_id: &str) -> Result<()> {
        self.delete_for_file("drafts", file_id)
    }

    pub fn put_annotations(&self, set: &Value) -> Result<()> {
        self.put_records("annotations", "fileId", std::slice::from_ref(set))
    }

    pub fn get_annotations(&self, file_id: &str) -> Result<Option<Value>> {
        self.get_for_file("annotations", file_id)
    }

    pub fn delete_annotations(&self, file_id: &str) -> Result<()> {
        self.delete_for_file("annotations", file_id)
    }

    /// Connected folders for the page: id, name, kind of place and date. Never the path.
    pub fn list_connections(&self) -> Result<Vec<Value>> {
        let conn = self.conn();
        let mut stmt = conn.prepare("SELECT id, name, path, added_at FROM connections ORDER BY added_at")?;
        let rows = stmt.query_map([], |r| {
            let path: String = r.get(2)?;
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "source": crate::connections::source_of(Path::new(&path)),
                "addedAt": r.get::<_, f64>(3)?,
            }))
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn add_connection(&self, id: &str, path: &Path, now_ms: f64) -> Result<Value> {
        check_id(id)?;
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.to_string_lossy().into_owned());
        let conn = self.conn();
        let existing: Option<String> = conn.query_row("SELECT id FROM connections WHERE path = ?1", [path.to_string_lossy()], |r| r.get(0)).optional()?;
        if existing.is_none() {
            conn.execute("INSERT INTO connections (id, name, path, added_at) VALUES (?1, ?2, ?3, ?4)", params![id, name, path.to_string_lossy(), now_ms])?;
        }
        let id = existing.unwrap_or_else(|| id.to_string());
        Ok(serde_json::json!({ "id": id, "name": name, "source": crate::connections::source_of(path), "addedAt": now_ms }))
    }

    pub fn remove_connection(&self, id: &str) -> Result<()> {
        check_id(id)?;
        self.conn().execute("DELETE FROM connections WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn connection_root(&self, id: &str) -> Result<PathBuf> {
        check_id(id)?;
        let path: Option<String> = self.conn().query_row("SELECT path FROM connections WHERE id = ?1", [id], |r| r.get(0)).optional()?;
        path.map(PathBuf::from).ok_or_else(|| StoreError::failed("That connected folder was removed."))
    }

    fn write_atomic(&self, final_path: &Path, temp_path: &Path, data: &[u8]) -> Result<()> {
        let mut f = fs::File::create(temp_path)?;
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        fs::rename(temp_path, final_path)?;
        Ok(())
    }

    /// Writes a new file's contents. The app writes the record afterwards, so a record never
    /// points at missing contents.
    pub fn put_bytes(&self, id: &str, data: &[u8]) -> Result<()> {
        check_id(id)?;
        let path = self.path_of(id);
        self.write_atomic(&path, &self.files.join(format!("{id}.tmp")), data)
    }

    /// First half of a save: the new contents wait beside the old ones until `commit_content`.
    pub fn stage_bytes(&self, id: &str, data: &[u8]) -> Result<()> {
        check_id(id)?;
        let staged = self.files.join(format!("{id}.staged"));
        let mut f = fs::File::create(&staged)?;
        f.write_all(data)?;
        f.sync_all()?;
        Ok(())
    }

    /// Second half of a save. Refuses if the record changed since `base_modified_at`, exactly like
    /// the browser store, so two windows never silently overwrite each other.
    pub fn commit_content(&self, id: &str, base_modified_at: f64, size: u64, sha256: Option<String>, now_ms: f64) -> Result<Value> {
        check_id(id)?;
        let staged = self.files.join(format!("{id}.staged"));
        let conn = self.conn();
        let current: Option<String> = conn.query_row("SELECT record FROM files WHERE id = ?1", [id], |r| r.get(0)).optional()?;
        let Some(current) = current else {
            let _ = fs::remove_file(&staged);
            return Err(StoreError::failed("This file no longer exists."));
        };
        let mut record: Value = serde_json::from_str(&current)?;
        if modified_at(&record) != base_modified_at {
            let _ = fs::remove_file(&staged);
            return Err(StoreError::Conflict { current: record });
        }
        if fs::metadata(&staged)?.len() != size {
            let _ = fs::remove_file(&staged);
            return Err(StoreError::failed("The saved contents were incomplete, so nothing was changed."));
        }
        fs::rename(&staged, self.path_of(id))?;
        let obj = record.as_object_mut().ok_or_else(|| StoreError::failed("A file record isn't an object."))?;
        // The contents are now Crate's own output, so an old "name and contents disagree" warning no longer applies.
        obj.remove("detectionWarning");
        obj.insert("size".into(), size.into());
        obj.insert("sha256".into(), sha256.map(Value::from).unwrap_or(Value::Null));
        let next = now_ms.max(base_modified_at + 1.0);
        obj.insert("modifiedAt".into(), serde_json::Number::from_f64(next).map(Value::Number).unwrap_or(Value::Null));
        conn.execute("UPDATE files SET record = ?2 WHERE id = ?1", params![id, serde_json::to_string(&record)?])?;
        Ok(record)
    }

    pub fn get_bytes(&self, id: &str) -> Result<Option<Vec<u8>>> {
        check_id(id)?;
        match fs::read(self.path_of(id)) {
            Ok(b) => Ok(Some(b)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    pub fn delete_bytes(&self, id: &str) -> Result<()> {
        check_id(id)?;
        match fs::remove_file(self.path_of(id)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    /// Where a library file was opened from. One original belongs to one library file: the latest.
    pub fn put_origin(&self, id: &str, origin: &Origin) -> Result<()> {
        check_id(id)?;
        let path = origin.path.to_string_lossy();
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM origins WHERE path = ?1", [&path])?;
        tx.execute("INSERT OR REPLACE INTO origins (file_id, path, stamp, version) VALUES (?1, ?2, ?3, ?4)", params![id, path, origin.stamp, origin.version])?;
        tx.commit()?;
        Ok(())
    }

    pub fn origin(&self, id: &str) -> Result<Option<Origin>> {
        check_id(id)?;
        Ok(self
            .conn()
            .query_row("SELECT path, stamp, version FROM origins WHERE file_id = ?1", [id], |r| Ok(Origin { path: PathBuf::from(r.get::<_, String>(0)?), stamp: r.get(1)?, version: r.get(2)? }))
            .optional()?)
    }

    pub fn origin_at(&self, path: &Path) -> Result<Option<(String, Origin)>> {
        let id: Option<String> = self.conn().query_row("SELECT file_id FROM origins WHERE path = ?1", [path.to_string_lossy()], |r| r.get(0)).optional()?;
        match id {
            Some(id) => Ok(self.origin(&id)?.map(|o| (id, o))),
            None => Ok(None),
        }
    }

    /// Removes records first, then contents: an interrupted delete leaves orphaned contents, never a broken record.
    pub fn delete_forever(&self, file_ids: &[String], folder_ids: &[String]) -> Result<()> {
        for id in file_ids.iter().chain(folder_ids) {
            check_id(id)?;
        }
        {
            let mut conn = self.conn();
            let tx = conn.transaction()?;
            for id in file_ids {
                tx.execute("DELETE FROM files WHERE id = ?1", [id])?;
                tx.execute("DELETE FROM drafts WHERE file_id = ?1", [id])?;
                tx.execute("DELETE FROM annotations WHERE file_id = ?1", [id])?;
                tx.execute("DELETE FROM origins WHERE file_id = ?1", [id])?;
            }
            for id in folder_ids {
                tx.execute("DELETE FROM folders WHERE id = ?1", [id])?;
            }
            tx.commit()?;
        }
        for id in file_ids {
            self.delete_bytes(id)?;
        }
        Ok(())
    }

    pub fn erase_all(&self) -> Result<()> {
        self.conn().execute_batch("BEGIN; DELETE FROM files; DELETE FROM folders; DELETE FROM drafts; DELETE FROM annotations; DELETE FROM origins; COMMIT;")?;
        for entry in fs::read_dir(&self.files)? {
            let entry = entry?;
            if entry.file_type()?.is_file() {
                fs::remove_file(entry.path())?;
            }
        }
        Ok(())
    }

    pub fn usage(&self) -> Result<Usage> {
        let mut bytes = 0;
        for entry in fs::read_dir(&self.files)? {
            bytes += entry?.metadata()?.len();
        }
        for name in ["library.sqlite3", "library.sqlite3-wal"] {
            bytes += fs::metadata(self.root.join(name)).map(|m| m.len()).unwrap_or(0);
        }
        Ok(Usage { bytes, path: self.root.to_string_lossy().into_owned() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn store() -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open(dir.path()).unwrap();
        (dir, s)
    }

    fn file(id: &str, modified: f64) -> Value {
        json!({ "id": id, "name": "notes.txt", "size": 5, "sha256": null, "modifiedAt": modified, "detectionWarning": "old" })
    }

    #[test]
    fn records_and_bytes_round_trip_and_survive_reopening() {
        let dir = tempfile::tempdir().unwrap();
        {
            let s = Store::open(dir.path()).unwrap();
            s.put_bytes("a-1", b"hello").unwrap();
            s.put_files(&[file("a-1", 10.0)]).unwrap();
            s.put_folders(&[json!({ "id": "f-1", "name": "Ünïcode folder" })]).unwrap();
            s.put_draft(&json!({ "fileId": "a-1", "text": "draft" })).unwrap();
        }
        let s = Store::open(dir.path()).unwrap();
        let snap = s.snapshot().unwrap();
        assert_eq!(snap.files, vec![file("a-1", 10.0)]);
        assert_eq!(snap.folders[0]["name"], "Ünïcode folder");
        assert_eq!(s.get_bytes("a-1").unwrap().unwrap(), b"hello");
        assert_eq!(s.get_draft("a-1").unwrap().unwrap()["text"], "draft");
        s.delete_draft("a-1").unwrap();
        assert_eq!(s.get_draft("a-1").unwrap(), None);
        assert_eq!(s.get_bytes("missing").unwrap(), None);
    }

    #[test]
    fn refuses_ids_that_could_escape_the_folder() {
        let (_d, s) = store();
        for bad in ["../x", "a/b", "", ".", "..", "a b", &"x".repeat(65)] {
            assert!(s.put_bytes(bad, b"x").is_err(), "{bad}");
            assert!(s.get_bytes(bad).is_err(), "{bad}");
        }
        assert!(s.put_files(&[json!({ "id": "../../etc" })]).is_err());
        assert!(s.put_files(&[json!({ "name": "no id" })]).is_err());
    }

    #[test]
    fn saves_check_for_conflicts_and_update_the_record() {
        let (_d, s) = store();
        s.put_bytes("a", b"old").unwrap();
        s.put_files(&[file("a", 10.0)]).unwrap();

        s.stage_bytes("a", b"new text").unwrap();
        let next = s.commit_content("a", 10.0, 8, Some("abc".into()), 5.0).unwrap();
        assert_eq!(next["size"], 8);
        assert_eq!(next["sha256"], "abc");
        assert_eq!(next["modifiedAt"], 11.0);
        assert!(next.get("detectionWarning").is_none());
        assert_eq!(s.get_bytes("a").unwrap().unwrap(), b"new text");

        // Another window saved first: the stale save is refused and the contents are untouched.
        s.stage_bytes("a", b"stale").unwrap();
        match s.commit_content("a", 10.0, 5, None, 20.0) {
            Err(StoreError::Conflict { current }) => assert_eq!(current["modifiedAt"], 11.0),
            other => panic!("expected a conflict, got {other:?}"),
        }
        assert_eq!(s.get_bytes("a").unwrap().unwrap(), b"new text");

        // A short write is refused too.
        s.stage_bytes("a", b"abc").unwrap();
        assert!(s.commit_content("a", 11.0, 99, None, 30.0).is_err());
        assert_eq!(s.get_bytes("a").unwrap().unwrap(), b"new text");
        assert!(s.commit_content("gone", 1.0, 1, None, 1.0).is_err());
    }

    #[test]
    fn deletes_records_then_bytes_and_erases_everything() {
        let (_d, s) = store();
        s.put_bytes("a", b"1").unwrap();
        s.put_bytes("b", b"2").unwrap();
        s.put_files(&[file("a", 1.0), file("b", 1.0)]).unwrap();
        s.put_folders(&[json!({ "id": "f" })]).unwrap();
        s.put_draft(&json!({ "fileId": "a" })).unwrap();
        s.put_annotations(&json!({ "fileId": "a", "annotations": [] })).unwrap();
        s.put_annotations(&json!({ "fileId": "b", "annotations": [] })).unwrap();
        s.delete_forever(&["a".into()], &["f".into()]).unwrap();
        let snap = s.snapshot().unwrap();
        assert_eq!(snap.files.len(), 1);
        assert!(snap.folders.is_empty());
        assert_eq!(s.get_bytes("a").unwrap(), None);
        assert_eq!(s.get_draft("a").unwrap(), None);
        assert_eq!(s.get_annotations("a").unwrap(), None);
        assert!(s.get_annotations("b").unwrap().is_some());
        assert!(s.usage().unwrap().bytes > 0);

        s.erase_all().unwrap();
        let snap = s.snapshot().unwrap();
        assert!(snap.files.is_empty());
        assert_eq!(s.get_annotations("b").unwrap(), None);
        assert_eq!(s.get_bytes("b").unwrap(), None);
    }

    #[test]
    fn sweeps_half_written_files_on_open() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("files")).unwrap();
        fs::write(dir.path().join("files/a.tmp"), b"half").unwrap();
        fs::write(dir.path().join("files/a.staged"), b"half").unwrap();
        Store::open(dir.path()).unwrap();
        assert!(!dir.path().join("files/a.tmp").exists());
        assert!(!dir.path().join("files/a.staged").exists());
    }

    #[test]
    fn connections_are_remembered_once_and_never_expose_their_path() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path()).unwrap();
        let folder = dir.path().join("Shared");
        let a = store.add_connection("c1", &folder, 1.0).unwrap();
        let again = store.add_connection("c2", &folder, 2.0).unwrap();
        assert_eq!(a["id"], "c1");
        assert_eq!(again["id"], "c1");
        let list = store.list_connections().unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0]["name"], "Shared");
        assert!(list[0].get("path").is_none());
        assert_eq!(store.connection_root("c1").unwrap(), folder);
        store.remove_connection("c1").unwrap();
        assert!(store.connection_root("c1").is_err());
        assert!(store.add_connection("../x", &folder, 3.0).is_err());
    }

    #[test]
    fn annotations_round_trip_and_upgrade_a_version_1_library() {
        let dir = tempfile::tempdir().unwrap();
        {
            // A library written before annotations existed.
            let conn = Connection::open(dir.path().join("library.sqlite3")).unwrap();
            conn.execute_batch("CREATE TABLE files (id TEXT PRIMARY KEY, record TEXT NOT NULL); CREATE TABLE folders (id TEXT PRIMARY KEY, record TEXT NOT NULL); CREATE TABLE drafts (file_id TEXT PRIMARY KEY, record TEXT NOT NULL); PRAGMA user_version = 1;").unwrap();
            conn.execute("INSERT INTO files VALUES ('a', ?1)", [file("a", 1.0).to_string()]).unwrap();
        }
        let s = Store::open(dir.path()).unwrap();
        assert_eq!(s.snapshot().unwrap().files.len(), 1);
        let set = json!({ "fileId": "a", "sha256": null, "annotations": [{ "id": "x", "kind": "note" }], "updatedAt": 1 });
        s.put_annotations(&set).unwrap();
        assert_eq!(s.get_annotations("a").unwrap().unwrap(), set);
        s.delete_annotations("a").unwrap();
        assert_eq!(s.get_annotations("a").unwrap(), None);
        assert!(s.put_annotations(&json!({ "fileId": "../x" })).is_err());
    }

    #[test]
    fn refuses_a_library_from_a_newer_version() {
        let dir = tempfile::tempdir().unwrap();
        Connection::open(dir.path().join("library.sqlite3")).unwrap().pragma_update(None, "user_version", 99).unwrap();
        assert!(Store::open(dir.path()).is_err());
    }
}
