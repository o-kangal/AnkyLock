/**
 * The app version from `apps/desktop/src-tauri/tauri.conf.json`, the one place a release sets it
 * (README "Releases"), so the web app shows the same version as the desktop app.
 */
export function parseAppVersion(tauriConf: string): string {
  const parsed: unknown = JSON.parse(tauriConf);
  const version = typeof parsed === 'object' && parsed !== null && 'version' in parsed ? parsed.version : undefined;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('tauri.conf.json has no x.y.z version.');
  return version;
}
