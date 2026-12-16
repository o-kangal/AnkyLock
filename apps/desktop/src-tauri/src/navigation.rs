//! Keeps the window on the app itself. The app never navigates its own window (links open in the
//! system browser), so any other navigation is unwanted: a file dropped where the page did not
//! handle it would otherwise replace the app with that file's contents.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, Url};

/// The bundled app (`tauri://localhost`, or `http(s)://tauri.localhost` on Windows) or, in a
/// development build, the dev server.
fn is_app_url(url: &Url, dev_url: Option<&Url>) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                || dev_url.is_some_and(|dev| dev.origin() == url.origin())
        }
        _ => false,
    }
}

pub fn guard<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("navigation-guard")
        .on_navigation(|webview, url| {
            let dev_url = if cfg!(debug_assertions) { webview.config().build.dev_url.as_ref() } else { None };
            is_app_url(url, dev_url)
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(text: &str) -> Url {
        Url::parse(text).expect("valid URL")
    }

    #[test]
    fn allows_the_app_and_the_dev_server() {
        let dev = url("http://localhost:1420");
        assert!(is_app_url(&url("tauri://localhost/index.html"), None));
        assert!(is_app_url(&url("http://tauri.localhost/"), None));
        assert!(is_app_url(&url("https://tauri.localhost/"), None));
        assert!(is_app_url(&url("http://localhost:1420/src/index.html"), Some(&dev)));
    }

    #[test]
    fn refuses_files_and_other_sites() {
        let dev = url("http://localhost:1420");
        assert!(!is_app_url(&url("file:///home/user/Downloads/profile.md"), Some(&dev)));
        assert!(!is_app_url(&url("https://example.com/"), Some(&dev)));
        assert!(!is_app_url(&url("http://localhost:1421/"), Some(&dev)));
        assert!(!is_app_url(&url("http://localhost:1420/"), None));
        assert!(!is_app_url(&url("tauri://evil/"), None));
    }
}
