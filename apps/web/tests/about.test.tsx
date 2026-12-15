import { render } from 'solid-js/web';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseAppVersion } from '../buildInfo.js';
import { aboutLinks, checkServiceWorkerUpdate, failedCheck, type AboutInfo, type UpdatableRegistration, type UpdateCheck } from '../src/about/about.js';
import { AboutDialog } from '../src/components/AboutDialog.jsx';
import { chooseLocale, resetLocaleForTests } from '../src/i18n/index.js';
import type { PendingUpdate } from '../src/pwa/UpdateBanner.jsx';
import type { WorkerLike } from '../src/pwa/updates.js';
import { DEFAULT_LOGO_FACE } from '../src/runtime/logoFace.js';
import { AnkyLockApp, createRuntime } from '../src/index.js';
import { PASSPHRASE, TestVaults, localSealer, until } from './helpers.js';

beforeAll(() => {
  // jsdom has no layout; CodeMirror only needs these to exist.
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () => Object.assign([] as DOMRect[], { item: () => null });
});

const disposers: (() => void)[] = [];
afterEach(() => {
  while (disposers.length) disposers.pop()?.();
  document.body.innerHTML = '';
  resetLocaleForTests(null);
});

const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"][aria-label="About AnkyLock"]');
const buttonNamed = (text: string): HTMLButtonElement | undefined =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent === text);

function show(about: AboutInfo, openLink: (url: string) => void = () => undefined): { closed: () => boolean } {
  let closed = false;
  const root = document.createElement('div');
  document.body.append(root);
  disposers.push(
    render(() => <AboutDialog about={about} logoFace={DEFAULT_LOGO_FACE} openLink={openLink} onClose={() => (closed = true)} />, root),
  );
  return { closed: () => closed };
}

const pending = (steps: string[] = []): PendingUpdate => ({
  message: 'AnkyLock 9.9.9 is available.',
  action: 'Install and restart',
  busy: 'Installing…',
  apply: async () => void steps.push('apply'),
});

describe('web app version', () => {
  it('comes from tauri.conf.json, like the desktop version', () => {
    expect(parseAppVersion('{"productName": "AnkyLock", "version": "0.2.5"}')).toBe('0.2.5');
    expect(() => parseAppVersion('{"productName": "AnkyLock"}')).toThrow('no x.y.z version');
    expect(() => parseAppVersion('{"version": "latest"}')).toThrow('no x.y.z version');
  });
});

describe('about links', () => {
  it('points to the release notes of this version, and privacy and terms to their English pages', () => {
    const desktop = aboutLinks({ kind: 'desktop', version: '0.2.5', install: 'appimage' });
    const url = (label: string): string | undefined => desktop.find((link) => link.label === label)?.url;
    expect(url('about.releaseNotes')).toBe('https://github.com/o-kangal/AnkyLock/releases/tag/v0.2.5');
    // English only on the site (apps/site/src/pages.ts): a /tr/ path would be a 404.
    expect(url('about.privacy')).toBe('https://ankylock.com/privacy/');
    expect(url('about.terms')).toBe('https://ankylock.com/terms/');
    expect(url('about.notices')).toBe('https://github.com/o-kangal/AnkyLock/blob/main/THIRD_PARTY_NOTICES.md');
    const web = aboutLinks({ kind: 'web', version: '0.2.5' });
    expect(web.find((link) => link.label === 'about.releaseNotes')?.url).toBe('https://github.com/o-kangal/AnkyLock/releases/tag/v0.2.5');
  });
});

/** A ServiceWorker whose state the test moves on. */
class FakeWorker implements WorkerLike {
  readonly listeners: (() => void)[] = [];
  constructor(public state: string) {}
  postMessage(): void {}
  addEventListener(_type: 'statechange', listener: () => void): void {
    this.listeners.push(listener);
  }
  moveTo(state: string): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

function registration(found: { waiting?: FakeWorker; installing?: FakeWorker; fails?: boolean }): UpdatableRegistration {
  return {
    waiting: found.waiting ?? null,
    installing: found.installing ?? null,
    addEventListener: () => undefined,
    update: async () => {
      if (found.fails) throw new TypeError('Failed to fetch');
    },
  };
}

describe('web update check', () => {
  const offer = (): PendingUpdate => pending();

  it('is up to date when no new worker turns up', async () => {
    expect(await checkServiceWorkerUpdate(registration({}), offer)).toEqual({ kind: 'current' });
  });

  it('offers a waiting worker', async () => {
    const result = await checkServiceWorkerUpdate(registration({ waiting: new FakeWorker('installed') }), offer);
    expect(result.kind).toBe('available');
  });

  it('waits for a new worker to install, and fails when it is discarded', async () => {
    const worker = new FakeWorker('installing');
    const found: { waiting?: FakeWorker; installing?: FakeWorker } = { installing: worker };
    const reg = registration(found);
    const checking = checkServiceWorkerUpdate(
      { ...reg, get waiting() { return found.waiting ?? null; } },
      offer,
    );
    found.waiting = worker;
    worker.moveTo('installed');
    expect((await checking).kind).toBe('available');

    const discarded = new FakeWorker('installing');
    const failing = checkServiceWorkerUpdate(registration({ installing: discarded }), offer);
    discarded.moveTo('redundant');
    expect(await failing).toEqual({ kind: 'failed' });
  });

  it('tells offline from failed', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await checkServiceWorkerUpdate(registration({ fails: true }), offer)).toEqual(failedCheck());
    expect(failedCheck(true)).toEqual({ kind: 'failed' });
    expect(failedCheck(false)).toEqual({ kind: 'offline' });
  });
});

describe('about dialog', () => {
  it('shows the version, and its links open through the app', () => {
    const opened: string[] = [];
    show({ build: { kind: 'desktop', version: '0.2.5', install: 'appimage' }, checkForUpdates: async () => ({ kind: 'current' }) }, (url) =>
      opened.push(url),
    );
    expect(dialog()?.querySelector('[data-version]')?.textContent).toBe('Version 0.2.5');
    expect(dialog()?.textContent).toContain('License: AGPL-3.0-or-later');
    Array.from(document.querySelectorAll('a')).find((a) => a.textContent === 'Source code')?.click();
    expect(opened).toEqual(['https://github.com/o-kangal/AnkyLock']);
  });

  it('shows the web app version', () => {
    show({ build: { kind: 'web', version: '0.2.5' } });
    expect(dialog()?.querySelector('[data-version]')?.textContent).toBe('Version 0.2.5');
    // No ServiceWorker (development): no update section at all.
    expect(buttonNamed('Check for updates')).toBeUndefined();
    expect(dialog()?.querySelector('section')).toBeNull();
  });

  it('walks through checking, up to date, failed and offline', async () => {
    const answers: UpdateCheck[] = [{ kind: 'current' }, { kind: 'failed' }, { kind: 'offline' }];
    let release: () => void = () => undefined;
    show({
      build: { kind: 'web', version: '0.2.5' },
      checkForUpdates: () =>
        new Promise((resolve) => {
          release = () => resolve(answers.shift() ?? { kind: 'current' });
        }),
    });
    buttonNamed('Check for updates')?.click();
    expect(buttonNamed('Checking for updates…')?.disabled).toBe(true);
    release();
    await until(() => dialog()?.textContent?.includes('AnkyLock is up to date.') ?? false, 'up to date');
    buttonNamed('Check for updates')?.click();
    release();
    await until(() => dialog()?.textContent?.includes('Could not check for updates.') ?? false, 'failed');
    buttonNamed('Check for updates')?.click();
    release();
    await until(() => dialog()?.textContent?.includes('You are offline.') ?? false, 'offline');
  });

  it('offers a newer version with the install action, and says when installing fails', async () => {
    const steps: string[] = [];
    let fail = true;
    const update: PendingUpdate = {
      ...pending(steps),
      apply: async () => {
        steps.push('apply');
        if (fail) throw new Error('signature mismatch');
      },
    };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    show({ build: { kind: 'desktop', version: '0.2.5', install: 'appimage' }, checkForUpdates: async () => ({ kind: 'available', update }) });
    buttonNamed('Check for updates')?.click();
    await until(() => buttonNamed('Install and restart') !== undefined, 'update offered');
    expect(dialog()?.textContent).toContain('AnkyLock 9.9.9 is available.');
    buttonNamed('Install and restart')?.click();
    await until(() => dialog()?.textContent?.includes('The update could not be installed.') ?? false, 'install failed');
    fail = false;
    buttonNamed('Install and restart')?.click();
    await until(() => steps.length === 2, 'second install');
  });

  it('points .deb and .rpm installs to their package and the download page', () => {
    const opened: string[] = [];
    show({ build: { kind: 'desktop', version: '0.2.5', install: 'rpm' } }, (url) => opened.push(url));
    expect(dialog()?.querySelector('[data-version]')?.textContent).toBe('Version 0.2.5');
    expect(dialog()?.textContent).toContain('Installed as a .rpm package. Updates come through your package manager');
    expect(buttonNamed('Check for updates')).toBeUndefined();
    Array.from(document.querySelectorAll('a')).find((a) => a.textContent === 'Download page')?.click();
    expect(opened).toEqual(['https://ankylock.com/download/']);
  });

  it('speaks Turkish', () => {
    chooseLocale('tr');
    const opened: string[] = [];
    show({ build: { kind: 'desktop', version: '0.2.5', install: 'deb' } }, (url) => opened.push(url));
    expect(document.querySelector('[role="dialog"][aria-label="AnkyLock hakkında"]')?.textContent).toContain('Sürüm 0.2.5');
    expect(document.body.textContent).toContain('.deb paketi olarak kuruldu.');
    // The download page has a Turkish version.
    Array.from(document.querySelectorAll('a')).find((a) => a.textContent === 'İndirme sayfası')?.click();
    expect(opened).toEqual(['https://ankylock.com/tr/download/']);
  });

  it('plays the logo animation on click: locking and unlocking with a new face', () => {
    show({ build: { kind: 'web', version: '0.2.5' } });
    const logo = (): Element | null | undefined => dialog()?.querySelector('[data-logo-face]');
    const play = (): void => document.querySelector<HTMLButtonElement>('button[aria-label="Play the logo animation"]')?.click();
    expect(logo()?.getAttribute('data-logo-face')).toBe('arch');
    expect(logo()?.getAttribute('width')).toBe('140');
    play();
    const unlocked = logo()?.getAttribute('data-logo-face');
    expect(['awake', 'star', 'cheer', 'curious']).toContain(unlocked);
    play();
    // Locked again, with an expression other than the one it started with.
    expect(['squint', 'blink', 'sleepz', 'guard', 'tight', 'visor', 'bubble']).toContain(logo()?.getAttribute('data-logo-face'));
  });

  it('closes with Escape', () => {
    const { closed } = show({ build: { kind: 'web', version: '0.2.5' } });
    dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closed()).toBe(true);
  });

  it('opens from the status bar and from the shortcut guide', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const root = document.createElement('div');
    document.body.append(root);
    const about: AboutInfo = { build: { kind: 'web', version: '0.2.5' } };
    disposers.push(render(() => <AnkyLockApp runtime={runtime} platform="web" about={about} />, root));
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await until(() => document.querySelector('button[aria-label="About AnkyLock"]') !== null, 'status bar');

    document.querySelector<HTMLButtonElement>('button[aria-label="About AnkyLock"]')?.click();
    expect(dialog()).not.toBeNull();
    dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog()).toBeNull();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', bubbles: true, cancelable: true }));
    buttonNamed('About AnkyLock')?.click();
    expect(document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')).toBeNull();
    expect(dialog()).not.toBeNull();
    await runtime.lock();
  });
});
