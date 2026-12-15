import type { PendingUpdate } from '../pwa/UpdateBanner.jsx';
import type { RegistrationLike, WorkerLike } from '../pwa/updates.js';
import type { Locale, MessageKey } from '../i18n/index.js';

/** How a desktop copy was installed (the host's `app_install_kind`). Only the AppImage updates itself. */
export type InstallKind = 'appimage' | 'deb' | 'rpm' | 'other';

/** What the About dialog says about this copy: its version, and on the desktop how it was installed. */
export type AppBuild =
  | { readonly kind: 'desktop'; readonly version: string; readonly install: InstallKind }
  | { readonly kind: 'web'; readonly version: string };

export type UpdateCheck =
  | { readonly kind: 'current' }
  | { readonly kind: 'available'; readonly update: PendingUpdate }
  | { readonly kind: 'failed' }
  | { readonly kind: 'offline' };

export interface AboutInfo {
  readonly build: AppBuild;
  /** Absent where this copy cannot update itself: .deb and .rpm installs, and development builds. */
  readonly checkForUpdates?: () => Promise<UpdateCheck>;
}

/** A check that threw: offline when the browser knows it, otherwise failed. */
export const failedCheck = (online: boolean = typeof navigator === 'undefined' || navigator.onLine): UpdateCheck =>
  online ? { kind: 'failed' } : { kind: 'offline' };

const SITE_URL = 'https://ankylock.com';
const REPO_URL = 'https://github.com/o-kangal/AnkyLock';
const docUrl = (path: string): string => `${REPO_URL}/blob/main/${path}`;
const sitePage = (page: string, locale: Locale): string => `${SITE_URL}${locale === 'tr' ? '/tr' : ''}/${page}/`;

/** Where updates for .deb and .rpm installs come from. */
export const downloadPage = (locale: Locale): string => sitePage('download', locale);

export interface AboutLink {
  readonly label: MessageKey;
  readonly url: string;
}

/**
 * The dialog's links, with the release notes of this version. Privacy and terms exist
 * in English only (apps/site/src/pages.ts, until a legal review); other site pages follow the UI language.
 */
export function aboutLinks(build: AppBuild): readonly AboutLink[] {
  return [
    { label: 'about.license', url: docUrl('LICENSE') },
    { label: 'about.source', url: REPO_URL },
    { label: 'about.releaseNotes', url: `${REPO_URL}/releases/tag/v${build.version}` },
    { label: 'about.notices', url: docUrl('THIRD_PARTY_NOTICES.md') },
    { label: 'about.privacy', url: sitePage('privacy', 'en') },
    { label: 'about.terms', url: sitePage('terms', 'en') },
  ];
}

/** The registration's update call, on top of what `watchForUpdates` uses. */
export interface UpdatableRegistration extends RegistrationLike {
  update(): Promise<unknown>;
}

/** Resolves once `worker` has installed (true) or was discarded (false). */
function installed(worker: WorkerLike): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = (): boolean => {
      if (worker.state === 'installed' || worker.state === 'activating' || worker.state === 'activated') resolve(true);
      else if (worker.state === 'redundant') resolve(false);
      else return false;
      return true;
    };
    if (!settle()) worker.addEventListener('statechange', () => void settle());
  });
}

/**
 * Asks the server for a newer ServiceWorker. A new one installs (precaching the app) and then
 * waits behind the current one; `offer` turns it into the same update the banner offers.
 */
export async function checkServiceWorkerUpdate(
  registration: UpdatableRegistration,
  offer: (worker: WorkerLike) => PendingUpdate,
): Promise<UpdateCheck> {
  try {
    await registration.update();
    const installing = registration.installing;
    if (installing && !(await installed(installing))) return failedCheck();
    const waiting = registration.waiting;
    return waiting ? { kind: 'available', update: offer(waiting) } : { kind: 'current' };
  } catch (error) {
    console.info('Update check failed', error);
    return failedCheck();
  }
}
