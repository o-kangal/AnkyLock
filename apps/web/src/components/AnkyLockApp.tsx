import { createEffect, createSignal, Match, on, onCleanup, onMount, Switch, untrack, type Accessor, type JSX } from 'solid-js';
import type { AboutInfo } from '../about/about.js';
import type { Platform } from '../keyboard/shortcuts.js';
import { createNarrowScreen, ScreenContext } from '../layout/screen.js';
import type { Runtime } from '../runtime/createRuntime.js';
import { SaveFileContext, downloadFile, type SaveFile } from '../export/saveFile.js';
import { applyColorScheme, createThemePreference, ThemeContext, type ThemePreference } from '../theme/colorScheme.js';
import { loadAppFonts } from '../theme/fonts.js';
import { createReducedMotion, LOGO_TRANSITION_MS } from './AnkyLogo.jsx';
import { tokens } from './sidebar/styles.js';
import { UnlockScreen } from './UnlockScreen.jsx';
import { Workspace } from './Workspace.jsx';
import { locale, t } from '../i18n/index.js';

/** Root UI shared by desktop and web: the vault must be unlocked before any note is shown. */
export function AnkyLockApp(props: {
  readonly runtime: Runtime;
  readonly platform?: Platform;
  /** Overrides window-width detection (tests). */
  readonly narrow?: Accessor<boolean>;
  /** Saves exports; defaults to a browser download. */
  readonly saveFile?: SaveFile;
  /** How links in notes open; defaults to a new browser tab. */
  readonly openLink?: (url: string) => void;
  /** Version and update check for the About dialog; null while the desktop host is asked. */
  readonly about?: AboutInfo | null;
  /** Overrides the stored theme preference (tests). */
  readonly theme?: ThemePreference;
}): JSX.Element {
  onMount(() => void props.runtime.init());
  // Before any editor exists, so notes open with their font already loaded.
  loadAppFonts();
  // Test overrides are fixed for the app's lifetime.
  const narrow = untrack(() => props.narrow) ?? createNarrowScreen();
  const theme = untrack(() => props.theme) ?? createThemePreference();
  const saveFile = untrack(() => props.saveFile) ?? downloadFile;
  // The whole document follows, including the desktop title bar outside this tree.
  createEffect(() => applyColorScheme(theme.scheme()));
  // Screen readers, hyphenation and spell checking follow the UI language.
  createEffect(() => document.documentElement.setAttribute('lang', locale() === 'tr' ? 'tr' : 'en'));
  // An unlock plays on the vault picker's logo before the workspace replaces it. Locking shows
  // the picker right away; its logo then plays the lock.
  const reducedMotion = createReducedMotion();
  const [screen, setScreen] = createSignal(untrack(() => props.runtime.status()));
  let opening: ReturnType<typeof setTimeout> | undefined;
  createEffect(
    on(() => props.runtime.status(), (status) => {
      clearTimeout(opening);
      const fromPicker = screen() === 'locked' || screen() === 'uninitialized';
      if (status === 'unlocked' && fromPicker && !reducedMotion()) opening = setTimeout(() => setScreen(status), LOGO_TRANSITION_MS);
      else setScreen(status);
    }),
  );
  onCleanup(() => clearTimeout(opening));

  return (
    <ThemeContext.Provider value={theme}>
      <SaveFileContext.Provider value={saveFile}>
        <ScreenContext.Provider value={narrow}>
          <Switch>
            <Match when={screen() === 'loading'}>
              <div style={{ display: 'grid', 'place-items': 'center', height: '100%', font: tokens.font }}>{t('common.loading')}</div>
            </Match>
            <Match when={screen() === 'unlocked' && props.runtime.status() === 'unlocked'}>
              <Workspace
                runtime={props.runtime}
                platform={props.platform ?? 'web'}
                about={props.about ?? null}
                {...(props.openLink ? { openLink: props.openLink } : {})}
              />
            </Match>
            <Match when={screen() !== 'loading'}>
              <UnlockScreen runtime={props.runtime} />
            </Match>
          </Switch>
        </ScreenContext.Provider>
      </SaveFileContext.Provider>
    </ThemeContext.Provider>
  );
}
