import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createSignal, Match, onCleanup, onSettled, Switch } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { bytesToBase64, createWorkerSealer } from '@ankylock/crypto';
import CryptoWorker from '@ankylock/crypto/worker?worker';
import { TauriVaultDirectory } from '@ankylock/storage';
import { createAuthSession } from '@ankylock/sync';
import {
  AnkyLockApp,
  buttonStyle,
  CLOSE_BACKUP_WAIT_MS,
  createRelayPreference,
  createRuntime,
  buildRelayUrl,
  t,
  tokens,
  UpdateBanner,
  type AboutInfo,
  type PendingUpdate,
} from '@ankylock/web/workspace';
import { guardWindowClose, type CloseState, type WindowCloseGuard } from './closeGuard.js';
import { drawsWindowCorners, frameStyle, watchWindowFill } from './windowFrame.js';
import { tauriFileDrops } from './fileDrops.js';
import { createTauriAuthTransport } from './googleAuthTransport.js';
import { TitleBar } from './TitleBar.jsx';
import { checkDesktopUpdate, desktopBuild, findDesktopUpdate } from './updates.js';

/**
 * Desktop composition: notes persist through Tauri IPC into one SQLite database per vault in the
 * Rust host, and all
 * encryption runs in a Dedicated Web Worker holding the vault key.
 */
export function App(): JSX.Element {
  const worker = new CryptoWorker();
  const sealer = createWorkerSealer(worker);
  const auth = createAuthSession(createTauriAuthTransport(), { onError: (error) => console.error(error) });
  const runtime = createRuntime({
    vaults: new TauriVaultDirectory(),
    sealer,
    auth,
    relayPreference: createRelayPreference(),
    ...buildRelayUrl(import.meta.env),
    onError: (message) => console.error(message),
  });
  const [closing, setClosing] = createSignal<CloseState>('open');
  const ownCorners = drawsWindowCorners();
  const [filled, setFilled] = createSignal(false);
  if (ownCorners) onCleanup(watchWindowFill(getCurrentWindow(), setFilled));
  const closeGuard = guardWindowClose(getCurrentWindow(), runtime, setClosing, CLOSE_BACKUP_WAIT_MS);
  // Checked once per launch; installing asks first (the banner) and saves notes before restarting.
  const [update, setUpdate] = createSignal<PendingUpdate | null>(null);
  // Only the AppImage updates itself; .deb and .rpm installs point to their package instead.
  const [about, setAbout] = createSignal<AboutInfo | null>(null);
  onSettled(() => {
    void findDesktopUpdate(() => runtime.flush()).then(setUpdate);
    desktopBuild()
      .then((build) =>
        setAbout({
          build,
          ...(build.install === 'appimage'
            ? { checkForUpdates: () => checkDesktopUpdate(() => runtime.flush()) }
            : {}),
        }),
      )
      .catch((error: unknown) => console.error('Could not read the app version', error));
  });
  onCleanup(() => {
    closeGuard.dispose();
    auth.dispose();
    sealer.dispose();
    worker.terminate();
  });

  return (
    <div style={frameStyle(tokens, ownCorners, filled())}>
      <TitleBar logoFace={runtime.logoFace} />
      <div style={{ flex: '1', 'min-height': '0' }}>
        <AnkyLockApp
          runtime={runtime}
          platform="desktop"
          about={about()}
          // The host checks the scheme again and hands the link to the system browser.
          openLink={(url) => void invoke('link_open', { url }).catch((error: unknown) => console.error(error))}
          // Native save dialog; the host writes the file where the user picks.
          saveFile={(file) => invoke<boolean>('export_save', { file: { name: file.name, bytes: bytesToBase64(file.bytes) } })}
          // WebKitGTK never hands dropped files to the page; the host takes the drop instead.
          nativeFileDrops={tauriFileDrops()}
        />
      </div>
      <CloseDialog state={closing()} guard={closeGuard} />
      <UpdateBanner update={update()} />
    </div>
  );
}

const dialogButton: JSX.CSSProperties = { ...buttonStyle, font: tokens.font, padding: '6px 14px' };

/** Shown while the last backup runs on close, and when it could not finish. */
function CloseDialog(props: { readonly state: CloseState; readonly guard: WindowCloseGuard }): JSX.Element {
  return (
    <Switch>
      <Match when={props.state !== 'open'}>
        <div
          style={{ position: 'fixed', inset: '0', 'z-index': '2000', display: 'grid', 'place-items': 'center', background: tokens.overlay }}
        >
          <div
            role={props.state === 'unbacked' ? 'alertdialog' : 'status'}
            aria-label={props.state === 'unbacked' ? t('close.notBackedUp') : t('close.backingUp')}
            style={{
              width: '360px',
              'max-width': 'calc(100% - 32px)',
              padding: '16px 18px',
              'box-sizing': 'border-box',
              font: tokens.font,
              color: tokens.text,
              background: tokens.surface,
              border: `1px solid ${tokens.border}`,
              'border-radius': tokens.radiusPanel,
              'box-shadow': `0 8px 24px ${tokens.shadow}`,
            }}
          >
            <Switch>
              <Match when={props.state === 'backing-up'}>{t('close.backingUpLong')}</Match>
              <Match when={props.state === 'unbacked'}>
                <strong>{t('close.unbackedTitle')}</strong>
                <p style={{ margin: '8px 0 14px', color: tokens.muted }}>{t('close.unbackedIntro')}</p>
                <div style={{ display: 'flex', gap: '8px', 'justify-content': 'flex-end' }}>
                  <button type="button" style={dialogButton} onClick={() => void props.guard.quit()}>
                    {t('close.quitAnyway')}
                  </button>
                  <button type="button" style={dialogButton} autofocus onClick={() => props.guard.stay()}>
                    {t('close.wait')}
                  </button>
                </div>
              </Match>
            </Switch>
          </div>
        </div>
      </Match>
    </Switch>
  );
}
