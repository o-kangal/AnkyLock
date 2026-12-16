import { createRoot, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { afterEach, describe, expect, it } from 'vitest';
import { DARK_THEMES, EDITOR_THEMES, LIGHT_THEMES, type ThemeId } from '@ankylock/editor';
import { applyTheme, createThemePreference, initialTheme } from '../src/theme/colorScheme.js';
import { APP_COLORS, type ThemeColors } from '../src/theme/appColors.js';
import { AnkyLockApp, createRuntime } from '../src/index.js';
import { PASSPHRASE, TestVaults, localSealer, until } from './helpers.js';

class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem = (key: string): string | null => this.items.get(key) ?? null;
  setItem = (key: string, value: string): void => void this.items.set(key, value);
}

/** Stand-in for `matchMedia('(prefers-color-scheme: dark)')` whose OS setting tests can flip. */
class FakeQuery {
  readonly listeners = new Set<(event: MediaQueryListEvent) => void>();
  constructor(public matches: boolean) {}
  addEventListener = (_type: string, listener: (event: MediaQueryListEvent) => void): void => void this.listeners.add(listener);
  removeEventListener = (_type: string, listener: (event: MediaQueryListEvent) => void): void => void this.listeners.delete(listener);
  flip(dark: boolean): void {
    this.matches = dark;
    for (const listener of this.listeners) listener({ matches: dark } as MediaQueryListEvent);
    // A browser event is its own task: Solid's writes apply before anything reads them.
    flush();
  }
  asList = (): MediaQueryList => this as unknown as MediaQueryList;
}

const preference = (storage: MemoryStorage | null, query: FakeQuery) =>
  createRoot(() => createThemePreference(storage, query.asList()));

describe('theme preference', () => {
  it('follows the OS by default, live', () => {
    const os = new FakeQuery(true);
    const theme = preference(new MemoryStorage(), os);
    expect(theme.choice()).toBe('system');
    expect(theme.scheme()).toBe('dark');
    os.flip(false);
    expect(theme.scheme()).toBe('light');
  });

  it("remembers this device's choice over the OS setting", () => {
    const storage = new MemoryStorage();
    const os = new FakeQuery(false);
    preference(storage, os).choose('dark');
    flush();
    expect(storage.items.get('ankylock.theme')).toBe('dark');
    const reopened = preference(storage, os);
    expect(reopened.choice()).toBe('dark');
    expect(reopened.scheme()).toBe('dark');
    os.flip(true);
    reopened.choose('light');
    flush();
    expect(reopened.scheme()).toBe('light');
    expect(initialTheme(storage, os.asList())).toBe('default-light');
  });

  it('cycles System → Light → Dark → System', () => {
    const theme = preference(new MemoryStorage(), new FakeQuery(false));
    const seen = [theme.choice()];
    for (let i = 0; i < 3; i++) {
      theme.cycle();
      flush();
      seen.push(theme.choice());
    }
    expect(seen).toEqual(['system', 'light', 'dark', 'system']);
  });

  it('ignores unknown stored values and works when storage is unavailable', () => {
    const storage = new MemoryStorage();
    storage.setItem('ankylock.theme', 'sepia');
    expect(preference(storage, new FakeQuery(false)).choice()).toBe('system');
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    const theme = createRoot(() => createThemePreference(broken, new FakeQuery(false).asList()));
    theme.choose('dark');
    flush();
    expect(theme.scheme()).toBe('dark');
    expect(initialTheme(broken, null)).toBe('default-light');
    theme.chooseDark('nord');
    flush();
    expect(theme.theme()).toBe('nord');
  });
});

describe('light and dark theme preferences', () => {
  it('start at the defaults and are remembered on this device', () => {
    const storage = new MemoryStorage();
    const os = new FakeQuery(false);
    const theme = preference(storage, os);
    expect([theme.lightTheme(), theme.darkTheme(), theme.theme()]).toEqual(['default-light', 'default-dark', 'default-light']);
    theme.chooseLight('solarized-light');
    theme.chooseDark('dracula');
    flush();
    expect(storage.items.get('ankylock.theme.light')).toBe('solarized-light');
    expect(storage.items.get('ankylock.theme.dark')).toBe('dracula');
    const reopened = preference(storage, os);
    expect([reopened.lightTheme(), reopened.darkTheme()]).toEqual(['solarized-light', 'dracula']);
    expect(initialTheme(storage, os.asList())).toBe('solarized-light');
    expect(initialTheme(storage, new FakeQuery(true).asList())).toBe('dracula');
  });

  it('fall back to the default for unknown values, or a theme of the other scheme', () => {
    const storage = new MemoryStorage();
    storage.setItem('ankylock.theme.light', 'nord');
    storage.setItem('ankylock.theme.dark', 'midnight');
    storage.setItem('ankylock.theme', 'dark');
    const theme = preference(storage, new FakeQuery(false));
    expect([theme.lightTheme(), theme.darkTheme()]).toEqual(['default-light', 'default-dark']);
    expect(initialTheme(storage, null)).toBe('default-dark');
  });

  it('switch with the mode, and with the OS under System, live', () => {
    const os = new FakeQuery(false);
    const theme = preference(new MemoryStorage(), os);
    theme.chooseLight('github-light');
    theme.chooseDark('catppuccin-mocha');
    flush();
    expect(theme.theme()).toBe('github-light');
    os.flip(true);
    expect(theme.theme()).toBe('catppuccin-mocha');
    theme.choose('light');
    flush();
    expect(theme.theme()).toBe('github-light');
    os.flip(false);
    theme.choose('dark');
    flush();
    expect(theme.theme()).toBe('catppuccin-mocha');
  });
});

/** WCAG 2 contrast ratio of two opaque `#rrggbb` colors. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('theme colors', () => {
  const ids = Object.keys(EDITOR_THEMES) as ThemeId[];

  it('give every theme every app color', () => {
    const tokens = Object.keys(APP_COLORS['default-light']).sort();
    expect(Object.keys(APP_COLORS).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(Object.keys(APP_COLORS[id]).sort(), id).toEqual(tokens);
  });

  it('keep text and muted text at WCAG AA (4.5:1) on the backgrounds they sit on', () => {
    const textOn: readonly (keyof ThemeColors)[] = ['background', 'surface', 'fieldBackground', 'buttonBackground', 'buttonHoverBackground'];
    const mutedOn: readonly (keyof ThemeColors)[] = ['background', 'surface'];
    for (const id of ids) {
      const colors = APP_COLORS[id];
      for (const on of textOn) expect(contrast(colors.text, colors[on]), `${id}: text on ${on}`).toBeGreaterThanOrEqual(4.5);
      for (const on of mutedOn) expect(contrast(colors.muted, colors[on]), `${id}: muted on ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("match each theme's editor background, under the scheme it is listed in", () => {
    for (const id of ids) expect(APP_COLORS[id].background, id).toBe(EDITOR_THEMES[id].palette.background);
    expect([...LIGHT_THEMES, ...DARK_THEMES].length).toBe(ids.length);
  });
});

describe('applying a theme', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('style');
    document.head.replaceChildren();
  });

  it("sets the theme's colors, native control scheme and browser theme color on the root", () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
    applyTheme('one-dark');
    const root = document.documentElement;
    expect(root.style.colorScheme).toBe('dark');
    expect(root.style.getPropertyValue('--al-background')).toBe(APP_COLORS['one-dark'].background);
    expect(root.style.getPropertyValue('--al-row-border')).toBe(APP_COLORS['one-dark'].rowBorder);
    expect(meta.content).toBe(APP_COLORS['one-dark'].surface);
    applyTheme('catppuccin-latte');
    expect(root.style.colorScheme).toBe('light');
    expect(root.style.getPropertyValue('--al-background')).toBe(APP_COLORS['catppuccin-latte'].background);
  });
});

describe('theme in the app', () => {
  let dispose: (() => void) | undefined;
  afterEach(() => {
    dispose?.();
    document.body.replaceChildren();
    document.documentElement.removeAttribute('style');
    localStorage.clear();
  });

  it('switches from the status bar and the vault menu, for the whole document', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const os = new FakeQuery(false);
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(
      () => <AnkyLockApp runtime={runtime} platform="web" theme={createThemePreference(localStorage, os.asList())} />,
      root,
    );
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    // The unlock screen is themed too.
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await until(() => root.querySelector('footer') !== null, 'workspace');

    const statusButton = (): HTMLButtonElement =>
      Array.from(root.querySelectorAll('footer button')).find((b) => b.getAttribute('title')?.startsWith('Color theme')) as HTMLButtonElement;
    expect(statusButton().textContent).toBe('System');
    statusButton().click();
    statusButton().click();
    expect(statusButton().textContent).toBe('Dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('ankylock.theme')).toBe('dark');

    (Array.from(root.querySelectorAll('footer button')).find((b) => b.textContent?.endsWith('▾')) as HTMLButtonElement).click();
    await until(() => document.querySelector('[role="group"][aria-label="Theme"]') !== null, 'vault menu');
    const options = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Theme"] button'));
    expect(options.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['System', 'false'],
      ['Light', 'false'],
      ['Dark', 'true'],
    ]);
    options[0]?.click();
    expect(statusButton().textContent).toBe('System');
    os.flip(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    await runtime.lock();
  });

  it('picks the light and dark themes in the vault menu, applying them at once', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const os = new FakeQuery(true);
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(
      () => <AnkyLockApp runtime={runtime} platform="web" theme={createThemePreference(localStorage, os.asList())} />,
      root,
    );
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await until(() => root.querySelector('footer') !== null, 'workspace');
    (Array.from(root.querySelectorAll('footer button')).find((b) => b.textContent?.endsWith('▾')) as HTMLButtonElement).click();
    await until(() => Array.from(document.querySelectorAll('button')).some((b) => b.textContent === 'Color themes…'), 'vault menu');
    (Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Color themes…') as HTMLButtonElement).click();
    await until(() => document.querySelector('fieldset') !== null, 'appearance');

    const group = (legend: string): HTMLFieldSetElement =>
      Array.from(document.querySelectorAll('fieldset')).find((f) => f.querySelector('legend')?.textContent === legend) as HTMLFieldSetElement;
    const options = (legend: string): [string, boolean][] =>
      Array.from(group(legend).querySelectorAll('label'), (label) => [label.textContent?.replace(/^Aa/, '') ?? '', (label.querySelector('input') as HTMLInputElement).checked]);
    expect(options('Light theme')).toEqual([
      ['Default', true],
      ['GitHub Light', false],
      ['Solarized Light', false],
      ['Catppuccin Latte', false],
    ]);
    expect(options('Dark theme').map(([name]) => name)).toEqual(['Default', 'GitHub Dark', 'Solarized Dark', 'Catppuccin Mocha', 'Dracula', 'One Dark', 'Nord']);

    const pick = (legend: string, name: string): void => {
      const label = Array.from(group(legend).querySelectorAll('label')).find((l) => l.textContent?.endsWith(name)) as HTMLLabelElement;
      (label.querySelector('input') as HTMLInputElement).click();
      flush();
    };
    // Dark mode (the OS is dark): the dark theme shows at once.
    pick('Dark theme', 'Nord');
    expect(document.documentElement.style.getPropertyValue('--al-background')).toBe(APP_COLORS.nord.background);
    expect(localStorage.getItem('ankylock.theme.dark')).toBe('nord');
    expect(options('Dark theme').find(([name]) => name === 'Nord')?.[1]).toBe(true);
    // The light theme waits for light mode.
    pick('Light theme', 'Solarized Light');
    expect(document.documentElement.style.getPropertyValue('--al-background')).toBe(APP_COLORS.nord.background);
    os.flip(false);
    expect(document.documentElement.style.getPropertyValue('--al-background')).toBe(APP_COLORS['solarized-light'].background);
    expect(document.documentElement.style.colorScheme).toBe('light');
    await runtime.lock();
  });
});
