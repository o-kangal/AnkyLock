import { describe, expect, it, vi } from 'vitest';
import { checkDesktopUpdate, desktopBuild, findDesktopUpdate, type UpdaterApi } from '../src/updates.js';

vi.mock('@tauri-apps/plugin-updater', () => ({ check: vi.fn() }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

function fakeUpdater(found: string | null | Error, steps: string[] = []): UpdaterApi {
  return {
    check: async () => {
      if (found instanceof Error) throw found;
      return found === null ? null : { version: found, downloadAndInstall: async () => void steps.push('install') };
    },
    relaunch: async () => void steps.push('relaunch'),
  };
}

describe('desktop updates', () => {
  it('offers a newer version, and installing saves notes, installs, then restarts', async () => {
    const steps: string[] = [];
    const update = await findDesktopUpdate(async () => void steps.push('save'), fakeUpdater('0.2.0', steps));
    expect(update?.message).toBe('AnkyLock 0.2.0 is available.');
    expect(update?.action).toBe('Install and restart');
    await update?.apply();
    expect(steps).toEqual(['save', 'install', 'relaunch']);
  });

  it('offers nothing when there is no newer version', async () => {
    expect(await findDesktopUpdate(async () => undefined, fakeUpdater(null))).toBeNull();
  });

  it('stays quiet when updates are unavailable (a .deb or .rpm install, offline, GitHub unreachable)', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await findDesktopUpdate(async () => undefined, fakeUpdater(new Error('plugin updater not found')))).toBeNull();
  });

  it('does not restart when the install fails, so the banner can say so', async () => {
    const steps: string[] = [];
    const failing: UpdaterApi = {
      check: async () => ({ version: '0.2.0', downloadAndInstall: () => Promise.reject(new Error('signature mismatch')) }),
      relaunch: async () => void steps.push('relaunch'),
    };
    const update = await findDesktopUpdate(async () => void steps.push('save'), failing);
    await expect(update?.apply()).rejects.toThrow('signature mismatch');
    expect(steps).toEqual(['save']);
  });
});

describe('on-demand update check (About dialog)', () => {
  it('reports up to date, a newer version, and a failed check', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await checkDesktopUpdate(async () => undefined, fakeUpdater(null))).toEqual({ kind: 'current' });
    const found = await checkDesktopUpdate(async () => undefined, fakeUpdater('0.3.0'));
    expect(found.kind === 'available' && found.update.message).toBe('AnkyLock 0.3.0 is available.');
    expect(await checkDesktopUpdate(async () => undefined, fakeUpdater(new Error('Could not fetch a valid release JSON')))).toEqual({
      kind: 'failed',
    });
  });

  it('says offline when the system has no connection', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await checkDesktopUpdate(async () => undefined, fakeUpdater(new Error('error sending request')))).toEqual({ kind: 'offline' });
    vi.restoreAllMocks();
  });
});

describe('desktop build', () => {
  it('reads the version and how the app was installed', async () => {
    expect(await desktopBuild({ version: async () => '0.2.5', installKind: async () => 'deb' })).toEqual({
      kind: 'desktop',
      version: '0.2.5',
      install: 'deb',
    });
  });

  it('treats an unknown or failing install kind as other', async () => {
    expect((await desktopBuild({ version: async () => '0.2.5', installKind: async () => 'pacman' })).install).toBe('other');
    expect((await desktopBuild({ version: async () => '0.2.5', installKind: () => Promise.reject(new Error('denied')) })).install).toBe(
      'other',
    );
  });
});
