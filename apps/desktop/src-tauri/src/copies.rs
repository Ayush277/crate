//! What was copied lately, so it can be used again. Off until the person switches it on. It is only ever in
//! memory: nothing is written to disk, and it's gone when Crate quits or it's switched off. What password
//! managers mark as secret never gets here (mac.rs).

use serde::Serialize;
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

const MOST: usize = 60;
const MOST_PICTURES: usize = 8;
pub const TEXT_MAX: usize = 400_000;
pub const PICTURE_MAX: usize = 8 * 1024 * 1024;
/// How much of a long text the list shows.
const START: usize = 240;
const DAY: u64 = 24 * 60 * 60 * 1000;

#[derive(Clone, PartialEq)]
pub enum Copied {
    Text(String),
    /// PNG.
    Picture(Vec<u8>),
}

struct Item {
    id: u32,
    at: u64,
    what: Copied,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    id: u32,
    at: u64,
    /// The start of it, or nothing for a picture.
    text: Option<String>,
}

#[derive(Default)]
struct Kept {
    items: VecDeque<Item>,
    next: u32,
}

#[derive(Default)]
pub struct Copies(Mutex<Kept>);

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

impl Copies {
    fn kept(&self) -> std::sync::MutexGuard<'_, Kept> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Newest first. Something copied again moves to the top.
    pub fn add(&self, what: Copied) {
        self.add_at(what, now());
    }

    fn add_at(&self, what: Copied, at: u64) {
        match &what {
            Copied::Text(t) if t.trim().is_empty() || t.len() > TEXT_MAX => return,
            Copied::Picture(p) if p.is_empty() || p.len() > PICTURE_MAX => return,
            _ => {}
        }
        let mut k = self.kept();
        k.items.retain(|i| i.what != what && at.saturating_sub(i.at) < DAY);
        k.next += 1;
        let id = k.next;
        k.items.push_front(Item { id, at, what });
        k.items.truncate(MOST);
        let mut pictures = 0;
        k.items.retain(|i| {
            pictures += usize::from(matches!(i.what, Copied::Picture(_)));
            matches!(i.what, Copied::Text(_)) || pictures <= MOST_PICTURES
        });
    }

    pub fn list(&self) -> Vec<Listed> {
        let t = now();
        let mut k = self.kept();
        k.items.retain(|i| t.saturating_sub(i.at) < DAY);
        k.items
            .iter()
            .map(|i| Listed {
                id: i.id,
                at: i.at,
                text: match &i.what {
                    Copied::Text(t) => Some(t.trim_start().chars().take(START).collect()),
                    Copied::Picture(_) => None,
                },
            })
            .collect()
    }

    pub fn get(&self, id: u32) -> Option<Copied> {
        self.kept().items.iter().find(|i| i.id == id).map(|i| i.what.clone())
    }

    pub fn clear(&self) {
        self.kept().items.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(s: &str) -> Copied {
        Copied::Text(s.into())
    }

    #[test]
    fn newest_first_without_repeats_or_blanks() {
        let c = Copies::default();
        for s in ["one", "two", "  ", "one"] {
            c.add(text(s));
        }
        assert_eq!(c.list().iter().map(|i| i.text.clone().unwrap()).collect::<Vec<_>>(), ["one", "two"]);
    }

    #[test]
    fn forgets_after_a_day_and_keeps_few_pictures() {
        let c = Copies::default();
        c.add_at(text("old"), now() - DAY - 1);
        for i in 0..12u8 {
            c.add(Copied::Picture(vec![i]));
        }
        assert_eq!(c.list().len(), MOST_PICTURES);
        assert!(c.list().iter().all(|i| i.text.is_none()));
    }
}
