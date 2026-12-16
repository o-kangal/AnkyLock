import { createSignal, For, Match, Show, Switch, untrack } from 'solid-js';
import { type JSX, Portal } from '@solidjs/web';
import { aboutLinks, downloadPage, failedCheck, type AboutInfo, type UpdateCheck } from '../about/about.js';
import { locale, t, type MessageKey } from '../i18n/index.js';
import { TOUCH_TARGET_PX, useNarrowScreen } from '../layout/screen.js';
import { nextLogoFace, type LogoFace } from '../runtime/logoFace.js';
import { AnkyLogo } from './AnkyLogo.jsx';
import { buttonStyle, tokens } from './sidebar/styles.js';
import { ariaBool } from './aria.js';

const PACKAGE_LABELS = { deb: 'about.installDeb', rpm: 'about.installRpm' } as const satisfies Record<string, MessageKey>;

type CheckState = { readonly kind: 'idle' } | { readonly kind: 'checking' } | UpdateCheck;

/**
 * Version, license and links, and an on-demand update check (F1 guide or the status bar button).
 * Escape or a click outside closes it.
 */
export function AboutDialog(props: {
  readonly about: AboutInfo;
  readonly logoFace: LogoFace;
  readonly openLink: (url: string) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const narrow = useNarrowScreen();
  const [check, setCheck] = createSignal<CheckState>({ kind: 'idle' });
  const [installing, setInstalling] = createSignal(false);
  const [installFailed, setInstallFailed] = createSignal(false);
  // Starts from the logo on screen; each click locks or unlocks it with a new expression.
  const [face, setFace] = createSignal(untrack(() => props.logoFace));
  const button = (): JSX.CSSProperties => ({ ...buttonStyle, font: tokens.font, ...(narrow() ? { 'min-height': `${TOUCH_TARGET_PX}px` } : {}) });

  const runCheck = async (run: () => Promise<UpdateCheck>): Promise<void> => {
    setCheck({ kind: 'checking' });
    setInstallFailed(false);
    try {
      setCheck(await run());
    } catch (error) {
      console.info('Update check failed', error);
      setCheck(failedCheck());
    }
  };
  const install = async (apply: () => Promise<void>): Promise<void> => {
    setInstalling(true);
    setInstallFailed(false);
    try {
      await apply();
    } catch (error) {
      console.error('Update failed', error);
      setInstallFailed(true);
      setInstalling(false);
    }
  };
  const link = (label: string, url: string): JSX.Element => (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: tokens.accent, display: 'inline-block', padding: narrow() ? '10px 0' : '2px 0' }}
      onClick={(event) => {
        event.preventDefault();
        props.openLink(url);
      }}
    >
      {label}
    </a>
  );

  return (
    <Portal>
      <div
        style={{ position: 'fixed', inset: '0', 'z-index': '1500', display: 'grid', 'place-items': 'center', background: tokens.overlay }}
        onClick={(event) => event.target === event.currentTarget && props.onClose()}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          props.onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('about.title')}
          style={{
            position: 'relative',
            width: '400px',
            'max-width': 'calc(100% - 32px)',
            'max-height': 'calc(100% - 32px)',
            'overflow-y': 'auto',
            padding: '20px 18px 16px',
            'box-sizing': 'border-box',
            font: tokens.font,
            color: tokens.text,
            'text-align': 'center',
            background: tokens.surface,
            border: `1px solid ${tokens.border}`,
            'border-radius': tokens.radiusPanel,
            'box-shadow': `0 8px 24px ${tokens.shadow}`,
          }}
        >
          <button
            type="button"
            ref={(el) => queueMicrotask(() => el.focus())}
            style={{ ...button(), position: 'absolute', top: '12px', right: '12px' }}
            onClick={() => props.onClose()}
          >
            {t('guide.close')}
          </button>
          <button
            type="button"
            aria-label={t('about.playLogo')}
            title={t('about.playLogo')}
            style={{ display: 'block', margin: `${narrow() ? 40 : 24}px auto 0`, padding: '6px', border: 'none', background: 'transparent', cursor: 'pointer', 'border-radius': tokens.radiusPanel }}
            onClick={() => setFace((current) => nextLogoFace(current, !current.unlocked, Math.random))}
          >
            <AnkyLogo face={face()} size={140} background={tokens.surface} />
          </button>
          <div style={{ 'font-family': tokens.brandFamily, 'font-size': '26px', 'font-weight': '600', 'margin-top': '6px' }}>AnkyLock</div>
          <div data-version style={{ color: tokens.muted, 'font-size': '13px', 'margin-top': '2px' }}>
            {t('about.version', { version: props.about.build.version })}
          </div>

          <ul
            style={{
              'list-style': 'none',
              margin: '16px 0 0',
              padding: '0',
              display: 'flex',
              'flex-wrap': 'wrap',
              'justify-content': 'center',
              gap: '2px 14px',
            }}
          >
            <For each={aboutLinks(props.about.build)}>{(item) => <li>{link(t(item.label), item.url)}</li>}</For>
          </ul>

          {/* Nothing to say about updates in a web development build (no ServiceWorker). */}
          <Show when={props.about.checkForUpdates || props.about.build.kind === 'desktop'}>
            <section style={{ 'margin-top': '14px', 'padding-top': '12px', 'border-top': `1px solid ${tokens.border}` }}>
              <Show
                when={props.about.checkForUpdates}
                fallback={
                  <Show when={props.about.build.kind === 'desktop' ? props.about.build : null}>
                    {(desktop) => (
                      <p style={{ margin: '0', color: tokens.muted }}>
                        {desktop().install === 'deb' || desktop().install === 'rpm'
                          ? t('about.packageUpdates', { package: t(PACKAGE_LABELS[desktop().install as 'deb' | 'rpm']) })
                          : t('about.noSelfUpdate')}{' '}
                        {link(t('about.downloadPage'), downloadPage(locale()))}
                      </p>
                    )}
                  </Show>
                }
              >
                {(checkForUpdates) => (
                  <div role="status" style={{ display: 'flex', gap: '10px', 'align-items': 'center', 'justify-content': 'center', 'flex-wrap': 'wrap' }}>
                    <Switch>
                      <Match when={check().kind === 'idle' || check().kind === 'checking'}>
                        <button
                          type="button"
                          disabled={check().kind === 'checking'}
                          aria-busy={ariaBool(check().kind === 'checking')}
                          style={button()}
                          onClick={() => void runCheck(checkForUpdates())}
                        >
                          {check().kind === 'checking' ? t('about.checking') : t('about.check')}
                        </button>
                      </Match>
                      <Match when={(() => { const state = check(); return state.kind === 'available' ? state.update : null; })()}>
                        {(update) => (
                          <>
                            <span>{installFailed() ? t('update.failed') : update().message}</span>
                            <button type="button" disabled={installing()} style={button()} onClick={() => void install(update().apply)}>
                              {installing() ? update().busy : update().action}
                            </button>
                          </>
                        )}
                      </Match>
                      <Match when={check().kind !== 'available'}>
                        <span style={{ color: check().kind === 'current' ? tokens.text : tokens.danger }}>
                          {check().kind === 'current' ? t('about.current') : check().kind === 'offline' ? t('about.offline') : t('about.failed')}
                        </span>
                        <button type="button" style={button()} onClick={() => void runCheck(checkForUpdates())}>
                          {t('about.check')}
                        </button>
                      </Match>
                    </Switch>
                  </div>
                )}
              </Show>
            </section>
          </Show>
        </div>
      </div>
    </Portal>
  );
}
