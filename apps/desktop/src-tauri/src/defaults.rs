//! Which app opens each kind of file on this Mac, and making that Crate (or giving it back).
//! macOS keeps the choice; Crate only asks for it when the person clicks, and remembers which app
//! was there before so turning it off restores that app.

use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// The kinds shown in Crate, with the file extensions each covers. Every extension here must also be
/// in tauri.conf.json's fileAssociations, or macOS won't let Crate open it.
pub const KINDS: &[(&str, &[&str])] = &[
    ("sheet", &["xlsx", "xls", "ods"]),
    ("word", &["docx"]),
    ("slides", &["pptx"]),
    ("pdf", &["pdf"]),
    ("csv", &["csv", "tsv"]),
    ("markdown", &["md"]),
    ("text", &["txt", "log"]),
    ("json", &["json"]),
];

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KindStatus {
    pub id: String,
    pub extensions: Vec<String>,
    /// True when Crate opens every extension of this kind.
    pub crate_opens: bool,
    /// The name of another app that opens some of them now, if any.
    pub current: Option<String>,
}

/// The app that opened each type before Crate, by type identifier.
pub type Previous = BTreeMap<String, PathBuf>;

pub fn load_previous(file: &Path) -> Previous {
    std::fs::read(file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn save_previous(file: &Path, previous: &Previous) -> Result<(), String> {
    let data = serde_json::to_vec_pretty(previous).map_err(|e| e.to_string())?;
    std::fs::write(file, data).map_err(|e| format!("Couldn't remember the app you used before: {e}"))
}

/// "/Applications/Microsoft Word.app" → "Microsoft Word".
pub fn app_name(path: &Path) -> String {
    path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

fn extensions_of(kinds: &[String]) -> Result<Vec<&'static str>, String> {
    let mut out = Vec::new();
    for id in kinds {
        let (_, exts) = KINDS.iter().find(|(k, _)| k == id).ok_or("Crate doesn't know that kind of file.")?;
        out.extend_from_slice(exts);
    }
    Ok(out)
}

/// Explains the types macOS left as they were, usually because the person chose to keep the current app.
fn kept_message(exts: &[&str]) -> Result<(), String> {
    if exts.is_empty() {
        return Ok(());
    }
    let list = exts.iter().map(|e| format!(".{e}")).collect::<Vec<_>>().join(", ");
    Err(format!("macOS didn't change {list}. If it asks, choose the new app to confirm."))
}

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use block2::RcBlock;
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSBundle, NSError, NSString, NSURL};
    use objc2_uniform_type_identifiers::UTType;
    use std::sync::mpsc;
    use std::time::Duration;

    fn type_of(ext: &str) -> Result<objc2::rc::Retained<UTType>, String> {
        UTType::typeWithFilenameExtension(&NSString::from_str(ext)).ok_or_else(|| format!("macOS doesn't know .{ext} files."))
    }

    fn path_of(url: &NSURL) -> Option<PathBuf> {
        url.path().map(|p| PathBuf::from(p.to_string()))
    }

    fn bundle_id(url: &NSURL) -> Option<String> {
        NSBundle::bundleWithURL(url)?.bundleIdentifier().map(|s| s.to_string())
    }

    /// This copy of Crate, when it runs as an installed app (not from a development build).
    fn own() -> Result<(objc2::rc::Retained<NSURL>, String), String> {
        let bundle = NSBundle::mainBundle();
        let url = bundle.bundleURL();
        match bundle.bundleIdentifier() {
            Some(id) if path_of(&url).is_some_and(|p| p.extension().is_some_and(|e| e == "app")) => Ok((url, id.to_string())),
            _ => Err("Install Crate in Applications first.".into()),
        }
    }

    pub fn status() -> Result<Vec<KindStatus>, String> {
        let (_, me) = own()?;
        let ws = NSWorkspace::sharedWorkspace();
        KINDS
            .iter()
            .map(|(id, exts)| {
                let mut current = None;
                let mut mine = true;
                for ext in exts.iter() {
                    let opener = ws.URLForApplicationToOpenContentType(&*type_of(ext)?);
                    if opener.as_deref().and_then(bundle_id).as_deref() != Some(&me) {
                        mine = false;
                        current = current.or_else(|| opener.as_deref().and_then(path_of).map(|p| app_name(&p)));
                    }
                }
                Ok(KindStatus { id: id.to_string(), extensions: exts.iter().map(|e| e.to_string()).collect(), crate_opens: mine, current })
            })
            .collect()
    }

    /// Asks macOS to make the app at `app` open `kind`, and waits for its answer (it may ask the person).
    /// False when macOS kept the app it had. Its own message for that is "The file couldn't be opened",
    /// which says nothing useful here, so the caller explains instead.
    fn assign(app: &NSURL, kind: &UTType) -> Result<bool, String> {
        let (tx, rx) = mpsc::channel::<bool>();
        let done = RcBlock::new(move |err: *mut NSError| {
            let _ = tx.send(err.is_null());
        });
        NSWorkspace::sharedWorkspace().setDefaultApplicationAtURL_toOpenContentType_completionHandler(app, kind, Some(&done));
        rx.recv_timeout(Duration::from_secs(90)).map_err(|_| "macOS didn't answer. Try again.".to_string())
    }

    pub fn set(kinds: &[String], on: bool, memory: &Path) -> Result<(), String> {
        let (app, me) = own()?;
        let ws = NSWorkspace::sharedWorkspace();
        let mut previous = load_previous(memory);
        let mut kept: Vec<&str> = Vec::new();
        for ext in extensions_of(kinds)? {
            let kind = type_of(ext)?;
            let id = kind.identifier().to_string();
            let now = ws.URLForApplicationToOpenContentType(&kind);
            let mine = now.as_deref().and_then(bundle_id).as_deref() == Some(&me);
            if on == mine {
                continue;
            }
            if on {
                match now.as_deref().and_then(path_of) {
                    Some(p) => previous.insert(id, p),
                    None => previous.remove(&id),
                };
                // Saved before the change, so a crash can't lose which app to give back.
                save_previous(memory, &previous)?;
                if !assign(&app, &kind)? {
                    kept.push(ext);
                }
            } else {
                let before = previous.get(&id).filter(|p| p.exists()).map(|p| NSURL::fileURLWithPath(&NSString::from_str(&p.to_string_lossy())));
                let other = before.or_else(|| ws.URLsForApplicationsToOpenContentType(&kind).iter().find(|u| bundle_id(u).as_deref() != Some(&me)));
                // With no other app for this type there's nothing to give it back to; Crate keeps it.
                if let Some(other) = other {
                    if !assign(&other, &kind)? {
                        kept.push(ext);
                    }
                }
            }
        }
        kept_message(&kept)
    }
}

#[cfg(target_os = "macos")]
pub use mac::{set, status};

#[cfg(not(target_os = "macos"))]
pub fn status() -> Result<Vec<KindStatus>, String> {
    Err("Only the Mac app can do this.".into())
}

#[cfg(not(target_os = "macos"))]
pub fn set(_: &[String], _: bool, _: &Path) -> Result<(), String> {
    Err("Only the Mac app can do this.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_kind_is_declared_to_macos() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let declared: Vec<&str> = conf["bundle"]["fileAssociations"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|a| a["ext"].as_array().unwrap().iter().map(|e| e.as_str().unwrap()))
            .collect();
        for (_, exts) in KINDS {
            for e in *exts {
                assert!(declared.contains(e), ".{e} isn't in fileAssociations");
            }
        }
    }

    #[test]
    fn says_which_types_macos_kept() {
        assert!(kept_message(&[]).is_ok());
        assert!(kept_message(&["csv", "tsv"]).unwrap_err().contains(".csv, .tsv"));
    }

    #[test]
    fn remembers_the_app_used_before() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("defaults.json");
        assert!(load_previous(&file).is_empty());
        let p = Previous::from([("com.adobe.pdf".to_string(), PathBuf::from("/System/Applications/Preview.app"))]);
        save_previous(&file, &p).unwrap();
        assert_eq!(load_previous(&file), p);
        assert_eq!(app_name(&p["com.adobe.pdf"]), "Preview");
        assert!(extensions_of(&["nope".into()]).is_err());
    }
}
