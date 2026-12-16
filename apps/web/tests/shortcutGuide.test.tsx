import { render } from '@solidjs/web';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { formatKeys, shortcutLabel, workspaceCommand } from '../src/keyboard/shortcuts.js';
import { shortcutGuide } from '../src/keyboard/shortcutGuide.js';
import { AnkyLockApp, createRuntime } from '../src/index.js';
import { chooseLocale, resetLocaleForTests } from '../src/i18n/index.js';
import { PASSPHRASE, TestVaults, localSealer, until } from './helpers.js';

beforeAll(() => {
  // jsdom has no layout; CodeMirror only needs these to exist.
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () => Object.assign([] as DOMRect[], { item: () => null });
});

const key = (init: Partial<KeyboardEvent>) => ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, key: '', code: '', ...init });

describe('shortcut keys', () => {
  it('opens the guide with F1 alone, on the web and the desktop', () => {
    expect(workspaceCommand(key({ key: 'F1', code: 'F1' }), 'web')).toBe('shortcut-guide');
    expect(workspaceCommand(key({ key: 'F1', code: 'F1' }), 'desktop')).toBe('shortcut-guide');
    expect(workspaceCommand(key({ key: 'F1', code: 'F1', shiftKey: true }), 'web')).toBeNull();
  });

  it('prints modifiers as symbols on Apple platforms and as words elsewhere', () => {
    expect(formatKeys('Mod+Shift+K', false)).toEqual(['Ctrl', 'Shift', 'K']);
    expect(formatKeys('Mod+Shift+K', true)).toEqual(['⌘', '⇧', 'K']);
    expect(formatKeys('Alt+Drag', true)).toEqual(['⌥', 'Drag']);
    expect(shortcutLabel('new-tab', 'desktop', true)).toBe('⌘N');
    // ⌘+Tab switches apps on macOS, so tabs keep Ctrl there.
    expect(shortcutLabel('next-tab', 'desktop', true)).toBe('⌃Tab');
    expect(shortcutLabel('new-tab', 'desktop', false)).toBe('Ctrl+N');
  });

  it('lists the platform keys for tabs', () => {
    const tabs = (platform: 'web' | 'desktop') => shortcutGuide(platform, false)[0]?.entries.map((e) => e.keys[0]);
    expect(tabs('web')).toEqual(['Alt+N', 'Alt+W', 'Alt+]', 'Alt+[', 'Alt+Z']);
    expect(tabs('desktop')).toEqual(['Mod+N', 'Mod+W', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Alt+Z']);
  });

  it('lists only the redo keys each platform has', () => {
    const redo = (apple: boolean) =>
      shortcutGuide('web', apple)
        .flatMap((g) => g.entries)
        .find((e) => e.action === 'guide.redo')?.keys;
    expect(redo(false)).toEqual(['Mod+Y', 'Mod+Shift+Z']);
    expect(redo(true)).toEqual(['Mod+Shift+Z']);
  });
});

describe('shortcut guide', () => {
  let dispose: (() => void) | undefined;
  afterEach(() => {
    resetLocaleForTests(null);
    dispose?.();
    document.body.innerHTML = '';
  });

  it('opens with F1 or the status bar button and closes with Escape', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(() => <AnkyLockApp runtime={runtime} platform="web" />, root);
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]');
    await until(() => document.querySelector('button[aria-label="Keyboard shortcuts (F1)"]') !== null, 'status bar');

    const f1 = new KeyboardEvent('keydown', { key: 'F1', code: 'F1', bubbles: true, cancelable: true });
    window.dispatchEvent(f1);
    expect(f1.defaultPrevented).toBe(true);
    // Groups start collapsed: only their headings show, and the filter has the focus.
    const headings = (): HTMLButtonElement[] => Array.from(dialog()?.querySelectorAll<HTMLButtonElement>('h3 button') ?? []);
    expect(headings().map((h) => h.textContent)).toEqual(['▸Tabs5', '▸Find6', '▸Multiple cursors5', '▸Lines6', '▸Markdown notes10', '▸General5']);
    expect(headings().every((h) => h.getAttribute('aria-expanded') === 'false')).toBe(true);
    expect(dialog()?.querySelector('kbd')).toBeNull();
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Filter shortcuts', 'filter focus');

    headings()[0]?.click();
    expect(headings()[0]?.getAttribute('aria-expanded')).toBe('true');
    const kbds = Array.from(dialog()?.querySelectorAll('kbd') ?? [], (k) => k.textContent);
    expect(kbds.slice(0, 2)).toEqual(['Alt', 'N']);

    dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog()).toBeNull();

    document.querySelector<HTMLButtonElement>('button[aria-label="Keyboard shortcuts (F1)"]')?.click();
    expect(dialog()).not.toBeNull();
    await runtime.lock();
  });

  it('filters by action name and by keys, opening the groups with matches', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(() => <AnkyLockApp runtime={runtime} platform="web" />, root);
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await until(() => document.querySelector('button[aria-label="Keyboard shortcuts (F1)"]') !== null, 'status bar');
    document.querySelector<HTMLButtonElement>('button[aria-label="Keyboard shortcuts (F1)"]')?.click();
    const dialog = document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]');
    const filter = dialog?.querySelector<HTMLInputElement>('input[aria-label="Filter shortcuts"]');
    if (!dialog || !filter) throw new Error('no guide');
    const search = (text: string): void => {
      filter.value = text;
      filter.dispatchEvent(new InputEvent('input', { bubbles: true }));
    };
    const visible = (): { groups: (string | null)[]; rows: string[] } => ({
      groups: Array.from(dialog.querySelectorAll('h3 button'), (h) => h.textContent),
      rows: Array.from(dialog.querySelectorAll('section div[id] > div > span:first-child'), (s) => s.textContent ?? ''),
    });

    // Opened by the user before filtering, and restored after.
    dialog.querySelector<HTMLButtonElement>('h3 button')?.click();
    search('BOLD');
    expect(visible()).toEqual({ groups: ['▾Markdown notes1'], rows: ['Bold'] });
    expect(dialog.querySelector('h3 button')?.getAttribute('aria-expanded')).toBe('true');
    search('alt + n');
    expect(visible().rows).toEqual(['New note']);
    search('ctrlb');
    expect(visible().rows).toEqual(['Bold']);
    search('zzz');
    expect(visible().groups).toEqual([]);
    expect(dialog.textContent).toContain('No shortcuts match');
    search('');
    expect(Array.from(dialog.querySelectorAll('h3 button'), (h) => h.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);

    // Turkish dotted and dotless i match either way.
    chooseLocale('tr');
    search('KALIN');
    expect(visible().rows).toEqual(['Kalın']);
    search('çoklu imleç');
    expect(visible().groups).toEqual(['▾Çoklu imleç5']);
    await runtime.lock();
  });
});
