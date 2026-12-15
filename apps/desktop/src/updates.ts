import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import { failedCheck, t, type AppBuild, type InstallKind, type PendingUpdate, type UpdateCheck } from '@ankylock/web/workspace';

/** The parts of the updater and process plugins used here; fakeable in tests. */
export interface UpdaterApi {
  check(): Promise<{ readonly version: string; downloadAndInstall(): Promise<void> } | null>;
  relaunch(): Promise<void>;
}

const tauriUpdater: UpdaterApi = { check, relaunch };

/**
 * Asks GitHub's latest release for a newer AppImage. The host registers the updater only when
 * running as an AppImage, so for .deb and .rpm installs the check fails. Installing saves open
 * notes first, verifies the download against the public key in tauri.conf.json (the plugin
 * refuses an unsigned or altered file), replaces the AppImage and restarts.
 */
export async function checkDesktopUpdate(saveNotes: () => Promise<void>, updater: UpdaterApi = tauriUpdater): Promise<UpdateCheck> {
  let update: Awaited<ReturnType<UpdaterApi['check']>>;
  try {
    update = await updater.check();
  } catch (error) {
    console.info('No update check', error);
    return failedCheck();
  }
  if (!update) return { kind: 'current' };
  const found = update;
  return {
    kind: 'available',
    update: {
      message: t('update.availableVersion', { version: found.version }),
      action: t('update.install'),
      busy: t('update.installing'),
      apply: async () => {
        await saveNotes();
        await found.downloadAndInstall();
        await updater.relaunch();
      },
    },
  };
}

/** The launch check: a newer version for the banner, or nothing (offline, GitHub unreachable, .deb/.rpm). */
export async function findDesktopUpdate(saveNotes: () => Promise<void>, updater: UpdaterApi = tauriUpdater): Promise<PendingUpdate | null> {
  const result = await checkDesktopUpdate(saveNotes, updater);
  return result.kind === 'available' ? result.update : null;
}

const INSTALL_KINDS: readonly InstallKind[] = ['appimage', 'deb', 'rpm', 'other'];
const isInstallKind = (value: unknown): value is InstallKind => INSTALL_KINDS.some((kind) => kind === value);

/** The parts of the Tauri API the About dialog needs; fakeable in tests. */
export interface AppInfoApi {
  version(): Promise<string>;
  installKind(): Promise<unknown>;
}

const tauriAppInfo: AppInfoApi = { version: getVersion, installKind: () => invoke('app_install_kind') };

/** The version from tauri.conf.json and how this copy was installed. */
export async function desktopBuild(api: AppInfoApi = tauriAppInfo): Promise<Extract<AppBuild, { kind: 'desktop' }>> {
  const [version, install] = await Promise.all([api.version(), api.installKind().catch(() => 'other')]);
  return { kind: 'desktop', version, install: isInstallKind(install) ? install : 'other' };
}
