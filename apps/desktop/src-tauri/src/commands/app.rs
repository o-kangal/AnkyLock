use serde::Serialize;
use tauri::utils::{config::BundleType, platform::bundle_type};

/// How this copy of the app was installed. Only the AppImage can replace its own file, so only it
/// updates itself; .deb and .rpm installs belong to the system's package manager.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum InstallKind {
    Appimage,
    Deb,
    Rpm,
    /// A development build, or a package type this app is not released as.
    Other,
}

/// The AppImage launcher sets `APPIMAGE`; the bundler marks .deb and .rpm binaries.
fn classify(appimage: bool, bundle: Option<BundleType>) -> InstallKind {
    if appimage {
        return InstallKind::Appimage;
    }
    match bundle {
        Some(BundleType::AppImage) => InstallKind::Appimage,
        Some(BundleType::Deb) => InstallKind::Deb,
        Some(BundleType::Rpm) => InstallKind::Rpm,
        _ => InstallKind::Other,
    }
}

pub fn is_appimage() -> bool {
    cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_some()
}

/// The install kind, for the About dialog and its update check.
#[tauri::command]
pub fn app_install_kind() -> InstallKind {
    classify(is_appimage(), bundle_type())
}

#[cfg(test)]
mod tests {
    use super::{classify, BundleType, InstallKind};

    #[test]
    fn the_appimage_launcher_wins() {
        assert_eq!(classify(true, None), InstallKind::Appimage);
        assert_eq!(classify(true, Some(BundleType::Deb)), InstallKind::Appimage);
    }

    #[test]
    fn reads_the_bundle_mark() {
        assert_eq!(classify(false, Some(BundleType::AppImage)), InstallKind::Appimage);
        assert_eq!(classify(false, Some(BundleType::Deb)), InstallKind::Deb);
        assert_eq!(classify(false, Some(BundleType::Rpm)), InstallKind::Rpm);
        assert_eq!(classify(false, Some(BundleType::Msi)), InstallKind::Other);
        assert_eq!(classify(false, None), InstallKind::Other);
    }

    #[test]
    fn serializes_as_lowercase_names() {
        assert_eq!(serde_json::to_string(&InstallKind::Appimage).unwrap(), "\"appimage\"");
        assert_eq!(serde_json::to_string(&InstallKind::Other).unwrap(), "\"other\"");
    }
}
