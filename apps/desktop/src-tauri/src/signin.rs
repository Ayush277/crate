//! Coming back from signing in. Google's sign-in happens in the person's own browser; Crate's website
//! then opens `io.github.ayush277.crate://auth?code=…`, which macOS hands to this app. The code is useless
//! on its own: only the window that started the sign-in holds the secret that goes with it (PKCE).

use serde::Serialize;
use std::sync::Mutex;
use tauri::Url;

/// Also in Info.plist (CFBundleURLTypes) and the website's return page (mac-sign-in-view.tsx).
pub const SCHEME: &str = "io.github.ayush277.crate";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Returned {
    /// None when the sign-in was cancelled or failed.
    pub code: Option<String>,
}

/// Any page can open this address, so nothing in it is trusted beyond its shape.
pub fn parse(url: &Url) -> Option<Returned> {
    if url.scheme() != SCHEME || url.host_str() != Some("auth") {
        return None;
    }
    let code = url.query_pairs().find(|(k, _)| k == "code").map(|(_, v)| v.into_owned());
    match code {
        Some(c) if (8..=200).contains(&c.len()) && c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') => Some(Returned { code: Some(c) }),
        Some(_) => None,
        None => url.query_pairs().any(|(k, _)| k == "error").then_some(Returned { code: None }),
    }
}

/// Google Drive's answer for sync comes back the same way, as `…://drive?data=…`. It is sealed on Crate's
/// website for the window that asked (web: sync/handover.ts), so only its shape is checked here.
pub fn parse_drive(url: &Url) -> Option<String> {
    if url.scheme() != SCHEME || url.host_str() != Some("drive") {
        return None;
    }
    let data = url.query_pairs().find(|(k, _)| k == "data").map(|(_, v)| v.into_owned())?;
    ((64..=8000).contains(&data.len()) && data.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')).then_some(data)
}

/// The latest Drive answer, kept until the page collects it.
#[derive(Default)]
pub struct DriveReply(Mutex<Option<String>>);

impl DriveReply {
    pub fn put(&self, data: String) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(data);
    }
    pub fn take(&self) -> Option<String> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }
}

/// The latest return, kept until the page is ready to collect it.
#[derive(Default)]
pub struct SignIn(Mutex<Option<Returned>>);

impl SignIn {
    pub fn put(&self, r: Returned) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(r);
    }
    pub fn take(&self) -> Option<Returned> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> Option<Returned> {
        parse(&Url::parse(s).unwrap())
    }

    #[test]
    fn accepts_only_a_well_formed_return() {
        assert_eq!(p("io.github.ayush277.crate://auth?code=0a1b2c3d-4e5f"), Some(Returned { code: Some("0a1b2c3d-4e5f".into()) }));
        assert_eq!(p("io.github.ayush277.crate://auth?error=access_denied"), Some(Returned { code: None }));
        assert_eq!(p("io.github.ayush277.crate://auth"), None);
        assert_eq!(p("io.github.ayush277.crate://other?code=0a1b2c3d-4e5f"), None);
        assert_eq!(p("io.github.ayush277.crate://auth?code=%3Cscript%3Ealert"), None);
        assert_eq!(p("https://auth/?code=0a1b2c3d-4e5f"), None);
        assert!(include_str!("../Info.plist").contains(&format!("<string>{SCHEME}</string>")));
    }

    #[test]
    fn drive_answers_are_told_apart_from_sign_ins() {
        let d = |s: &str| parse_drive(&Url::parse(s).unwrap());
        let data = "a".repeat(120);
        let link = format!("io.github.ayush277.crate://drive?data={data}");
        assert_eq!(d(&link), Some(data.clone()));
        assert_eq!(p(&link), None);
        assert_eq!(d(&format!("io.github.ayush277.crate://auth?data={data}")), None);
        assert_eq!(d("io.github.ayush277.crate://drive?data=short"), None);
        assert_eq!(d(&format!("io.github.ayush277.crate://drive?data=%3C{data}")), None);
    }

    #[test]
    fn is_collected_once() {
        let s = SignIn::default();
        s.put(Returned { code: None });
        assert!(s.take().is_some());
        assert!(s.take().is_none());
    }
}
