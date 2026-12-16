import { createContext, createSignal, onCleanup, useContext, type Accessor } from 'solid-js';
import {
  DARK_THEMES,
  DEFAULT_THEME,
  EDITOR_THEMES,
  LIGHT_THEMES,
  type ColorScheme,
  type DarkThemeId,
  type LightThemeId,
  type ThemeId,
} from '@ankylock/editor';
import { defaultStorage, readPreference, writePreference, type PreferenceStorage } from '../preferences/devicePreferences.js';
import { APP_COLORS, type ThemeColors } from './appColors.js';
import { UI_WEIGHT_VAR, uiWeight } from './fonts.js';
import { t } from '../i18n/index.js';

export type { ThemeColors } from './appColors.js';

export type ThemeChoice = 'system' | 'light' | 'dark';
export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];
export const THEME_KEY = 'ankylock.theme';

export const LIGHT_THEME_KEY = 'ankylock.theme.light';
export const DARK_THEME_KEY = 'ankylock.theme.dark';

/** CSS custom property holding each color; components use `var(...)` through `tokens`. */
export const colorVar = (name: keyof ThemeColors): string => `--al-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/**
 * Sets a theme's colors as custom properties on the root element (inline, no stylesheet), plus
 * `color-scheme` so native controls and scrollbars match, the UI weight for its scheme, and the
 * browser's theme color. A root marked `data-transparent-window` (the desktop app drawing its own
 * rounded window) keeps a transparent background.
 */
export function applyTheme(id: ThemeId, root: HTMLElement = document.documentElement): void {
  const colors = APP_COLORS[id];
  const { scheme } = EDITOR_THEMES[id];
  for (const name of Object.keys(colors) as (keyof ThemeColors)[]) root.style.setProperty(colorVar(name), colors[name]);
  root.style.setProperty(UI_WEIGHT_VAR, String(uiWeight(scheme)));
  root.style.colorScheme = scheme;
  root.style.background = root.hasAttribute('data-transparent-window') ? 'transparent' : colors.background;
  root.style.color = colors.text;
  root.ownerDocument.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.surface);
}

/** A theme's name in the UI: the theme's own, except the defaults, named in the user's language. */
export const themeName = (id: ThemeId): string =>
  id === DEFAULT_THEME.light || id === DEFAULT_THEME.dark ? t('settings.themeDefault') : EDITOR_THEMES[id].name;

const parseChoice = (value: string | null): ThemeChoice =>
  value === 'light' || value === 'dark' ? value : 'system';

const darkQuery = (): MediaQueryList | null =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

const resolve = (choice: ThemeChoice, systemDark: boolean): ColorScheme =>
  choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;

const parseLight = (value: string | null): LightThemeId =>
  LIGHT_THEMES.find((id) => id === value) ?? (DEFAULT_THEME.light as LightThemeId);
const parseDark = (value: string | null): DarkThemeId =>
  DARK_THEMES.find((id) => id === value) ?? (DEFAULT_THEME.dark as DarkThemeId);

/** The theme to paint before the app renders, so the stored choice never flashes another one. */
export function initialTheme(
  storage: PreferenceStorage | null = defaultStorage(),
  query: MediaQueryList | null = darkQuery(),
): ThemeId {
  const scheme = resolve(parseChoice(readPreference(storage, THEME_KEY)), query?.matches ?? false);
  return scheme === 'dark' ? parseDark(readPreference(storage, DARK_THEME_KEY)) : parseLight(readPreference(storage, LIGHT_THEME_KEY));
}

export interface ThemePreference {
  /** What the user picked: System follows the OS. */
  readonly choice: Accessor<ThemeChoice>;
  /** The scheme shown now. */
  readonly scheme: Accessor<ColorScheme>;
  /** The theme shown in light mode, and in dark mode. */
  readonly lightTheme: Accessor<LightThemeId>;
  readonly darkTheme: Accessor<DarkThemeId>;
  /** The theme shown now: the light or dark one, by the scheme. */
  readonly theme: Accessor<ThemeId>;
  choose(choice: ThemeChoice): void;
  /** System → Light → Dark → System. */
  cycle(): void;
  chooseLight(id: LightThemeId): void;
  chooseDark(id: DarkThemeId): void;
}

/**
 * The mode and the light and dark themes are preferences of this device, for every vault, like
 * word wrap: they hold no content, so they are neither synced nor encrypted. System (the default)
 * follows OS changes live, switching between the two themes.
 */
export function createThemePreference(
  storage: PreferenceStorage | null = defaultStorage(),
  query: MediaQueryList | null = darkQuery(),
): ThemePreference {
  const [choice, setChoice] = createSignal<ThemeChoice>(parseChoice(readPreference(storage, THEME_KEY)));
  const [systemDark, setSystemDark] = createSignal(query?.matches ?? false);
  if (query) {
    const onChange = (event: MediaQueryListEvent): void => {
      setSystemDark(event.matches);
    };
    query.addEventListener('change', onChange);
    onCleanup(() => query.removeEventListener('change', onChange));
  }
  const [lightTheme, setLightTheme] = createSignal<LightThemeId>(parseLight(readPreference(storage, LIGHT_THEME_KEY)));
  const [darkTheme, setDarkTheme] = createSignal<DarkThemeId>(parseDark(readPreference(storage, DARK_THEME_KEY)));
  const choose = (next: ThemeChoice): void => {
    setChoice(next);
    writePreference(storage, THEME_KEY, next);
  };
  const scheme = (): ColorScheme => resolve(choice(), systemDark());
  return {
    choice,
    scheme,
    lightTheme,
    darkTheme,
    theme: () => (scheme() === 'dark' ? darkTheme() : lightTheme()),
    chooseLight: (id) => {
      setLightTheme(id);
      writePreference(storage, LIGHT_THEME_KEY, id);
    },
    chooseDark: (id) => {
      setDarkTheme(id);
      writePreference(storage, DARK_THEME_KEY, id);
    },
    choose,
    cycle: () => choose(THEME_CHOICES[(THEME_CHOICES.indexOf(choice()) + 1) % THEME_CHOICES.length] as ThemeChoice),
  };
}

/** Optional: VaultSettings works without it in tests; Solid 2 needs the explicit empty default. */
export const ThemeContext = createContext<ThemePreference | null>(null);

export function useTheme(): ThemePreference {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme needs a ThemeContext provider (AnkyLockApp).');
  return theme;
}
