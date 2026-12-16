//! Files dropped on the window from the OS. WebKitGTK does not hand dropped files to the page, so
//! the host takes the drop and the frontend reads the files through here. Only paths of the last
//! drop can be read, each once: these commands are not a way to open arbitrary files.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Response;
use tauri::State;

use crate::error::{AppError, AppResult};

/// Same limit as `MAX_NOTE_PLAINTEXT_BYTES` in `packages/core`.
pub const MAX_IMPORT_BYTES: u64 = 10 * 1024 * 1024;

/// Paths of the most recent drop, set by the window's drag-and-drop handler.
#[derive(Default)]
pub struct DroppedFiles(Mutex<HashSet<PathBuf>>);

impl DroppedFiles {
    pub fn replace(&self, paths: &[PathBuf]) {
        if let Ok(mut dropped) = self.0.lock() {
            *dropped = paths.iter().cloned().collect();
        }
    }

    fn contains(&self, path: &Path) -> bool {
        self.0.lock().is_ok_and(|dropped| dropped.contains(path))
    }

    /// Removes a dropped path; true if it was there. A path is read once, then it is gone.
    fn take(&self, path: &Path) -> bool {
        self.0.lock().is_ok_and(|mut dropped| dropped.remove(path))
    }
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DroppedEntry {
    path: String,
    name: String,
    kind: DroppedKind,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DroppedKind {
    File,
    Directory,
    TooLarge,
    Unreadable,
}

fn not_dropped() -> AppError {
    AppError::NotFound("Dropped file")
}

fn inspect(path: &Path) -> DroppedEntry {
    let kind = match std::fs::metadata(path) {
        Ok(meta) if meta.is_dir() => DroppedKind::Directory,
        Ok(meta) if meta.len() > MAX_IMPORT_BYTES => DroppedKind::TooLarge,
        Ok(meta) if meta.is_file() => DroppedKind::File,
        _ => DroppedKind::Unreadable,
    };
    DroppedEntry {
        path: path.to_string_lossy().into_owned(),
        name: path.file_name().map_or_else(|| path.to_string_lossy().into_owned(), |n| n.to_string_lossy().into_owned()),
        kind,
    }
}

/// Reads a dropped file, re-checking the limit in case it grew since it was inspected.
fn read_limited(path: &Path) -> AppResult<Vec<u8>> {
    use std::io::Read;
    let mut bytes = Vec::new();
    std::fs::File::open(path)?.take(MAX_IMPORT_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_IMPORT_BYTES {
        return Err(AppError::InvalidTransition("The file is larger than 10 MB.".into()));
    }
    Ok(bytes)
}

/// Names and kinds of the dropped paths, in order; paths not in the last drop are refused.
#[tauri::command]
pub fn import_dropped_entries(dropped: State<'_, DroppedFiles>, paths: Vec<String>) -> AppResult<Vec<DroppedEntry>> {
    paths
        .iter()
        .map(|path| {
            let path = Path::new(path);
            if dropped.contains(path) { Ok(inspect(path)) } else { Err(not_dropped()) }
        })
        .collect()
}

/// The bytes of one dropped file, as an `ArrayBuffer` on the frontend; afterwards the path can no
/// longer be read.
#[tauri::command]
pub async fn import_read_dropped(dropped: State<'_, DroppedFiles>, path: String) -> AppResult<Response> {
    let path = PathBuf::from(path);
    if !dropped.take(&path) {
        return Err(not_dropped());
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || read_limited(&path))
        .await
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))??;
    Ok(Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ankylock-import-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        dir
    }

    #[test]
    fn tells_files_directories_and_large_files_apart() {
        let dir = temp_dir("kinds");
        let note = dir.join("note.md");
        std::fs::write(&note, "# Note").expect("write");
        let big = dir.join("big.log");
        std::fs::File::create(&big).and_then(|f| f.set_len(MAX_IMPORT_BYTES + 1)).expect("big file");

        assert_eq!(inspect(&note).kind, DroppedKind::File);
        assert_eq!(inspect(&note).name, "note.md");
        assert_eq!(inspect(&dir).kind, DroppedKind::Directory);
        assert_eq!(inspect(&big).kind, DroppedKind::TooLarge);
        assert_eq!(inspect(&dir.join("missing.txt")).kind, DroppedKind::Unreadable);
        assert_eq!(read_limited(&note).expect("read"), b"# Note");
        assert!(read_limited(&big).is_err());
        std::fs::remove_dir_all(&dir).expect("cleanup");
    }

    #[test]
    fn a_dropped_path_is_taken_once() {
        let dropped = DroppedFiles::default();
        dropped.replace(&[PathBuf::from("/tmp/a.txt"), PathBuf::from("/tmp/b.txt")]);
        assert!(dropped.take(Path::new("/tmp/a.txt")));
        assert!(!dropped.take(Path::new("/tmp/a.txt")));
        assert!(!dropped.contains(Path::new("/tmp/a.txt")));
        assert!(dropped.contains(Path::new("/tmp/b.txt")));
    }

    #[test]
    fn only_the_last_drop_is_readable() {
        let dropped = DroppedFiles::default();
        dropped.replace(&[PathBuf::from("/tmp/a.txt")]);
        assert!(dropped.contains(Path::new("/tmp/a.txt")));
        assert!(!dropped.contains(Path::new("/etc/passwd")));
        dropped.replace(&[PathBuf::from("/tmp/b.txt")]);
        assert!(!dropped.contains(Path::new("/tmp/a.txt")));
    }
}
