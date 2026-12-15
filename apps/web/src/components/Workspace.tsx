import { createEffect, createSignal, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type * as Y from 'yjs';
import type { NoteId } from '@ankylock/core';
import { CodeMirrorView, type SearchLabels } from '@ankylock/editor';
import { linkModifier, shortcutLabel, workspaceCommand, type Platform } from '../keyboard/shortcuts.js';
import { useNarrowScreen } from '../layout/screen.js';
import { createWordWrapPreference } from '../preferences/devicePreferences.js';
import type { Runtime } from '../runtime/createRuntime.js';
import { useTheme } from '../theme/colorScheme.js';
import type { ExportScope } from '../export/exportPlan.js';
import { ExportContext } from '../export/saveFile.js';
import { ExportDialog } from './ExportDialog.jsx';
import { ShortcutGuide } from './ShortcutGuide.jsx';
import { AboutDialog } from './AboutDialog.jsx';
import type { AboutInfo } from '../about/about.js';
import { Sidebar } from './sidebar/Sidebar.jsx';
import { SyncStatusBar } from './SyncStatusBar.jsx';
import { tokens } from './sidebar/styles.js';
import { TabBar } from './tabs/TabBar.jsx';
import { t } from '../i18n/index.js';

/** The editor's find/replace panel in the app's language (reads the locale signal). */
const searchLabels = (): SearchLabels => ({
  Find: t('editor.search.find'),
  Replace: t('editor.search.replace'),
  next: t('editor.search.next'),
  previous: t('editor.search.previous'),
  all: t('editor.search.all'),
  'match case': t('editor.search.matchCase'),
  regexp: t('editor.search.regexp'),
  'by word': t('editor.search.byWord'),
  replace: t('editor.search.replaceOne'),
  'replace all': t('editor.search.replaceAll'),
  close: t('editor.search.close'),
  'current match': t('editor.search.currentMatch'),
  'on line': t('editor.search.onLine'),
  'replaced $ matches': t('editor.search.replacedMatches'),
  'replaced match on line $': t('editor.search.replacedMatchOnLine'),
  'Go to line': t('editor.search.goToLine'),
  go: t('editor.search.go'),
});

/**
 * Main layout: sidebar, tab bar and a single editor for the active tab. Background tabs keep
 * only their headless Y.Doc in the runtime; closing a tab closes its doc.
 */
/** Web default: a new tab that cannot reach back into AnkyLock (`noopener`) or learn where it came from. */
export function openInNewTab(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function Workspace(props: {
  readonly runtime: Runtime;
  readonly platform: Platform;
  /** Opens an http(s) link from a note; the desktop app hands it to the system browser. */
  readonly openLink?: (url: string) => void;
  readonly about: AboutInfo | null;
}): JSX.Element {
  // The runtime is the app's for its lifetime, and the open vault's store; the workspace is
  // remounted for another vault.
  const runtime = untrack(() => props.runtime);
  const store = untrack(() => props.runtime.store);
  const theme = useTheme();
  const wrap = createWordWrapPreference();
  const narrow = useNarrowScreen();
  /** On narrow screens the sidebar is a drawer over the editor. */
  const [drawer, setDrawer] = createSignal(false);
  const [filterRequests, setFilterRequests] = createSignal(0);
  const [exporting, setExporting] = createSignal<{ scope: ExportScope; label: string } | null>(null);
  const [guide, setGuide] = createSignal(false);
  const [aboutOpen, setAboutOpen] = createSignal(false);
  const [searchRequests, setSearchRequests] = createSignal(0);
  const activeId = (): NoteId | undefined => store.state.tabs[store.state.activeTabIndex]?.noteId;
  const [doc, setDoc] = createSignal<{ readonly id: NoteId; readonly doc: Y.Doc } | null>(null);

  createEffect(activeId, (id) => {
    if (id === undefined) {
      setDoc(null);
      return;
    }
    let current = true;
    void runtime.openDoc(id).then((opened) => {
      if (current) setDoc({ id, doc: opened });
    });
    return () => {
      current = false;
    };
  });

  // Docs follow tabs: a closed or purged tab releases its doc after saving pending edits.
  createEffect(
    () => store.state.tabs.map((t) => t.noteId),
    (ids) => void runtime.retainDocs(ids),
  );

  const closeTab = (index: number): void => {
    const tab = store.state.tabs[index];
    if (tab) void store.closeTab(index, props.runtime.isEmptyAndUnmodified(tab.noteId));
  };

  onSettled(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && drawer()) {
        setDrawer(false);
        return;
      }
      const command = workspaceCommand(event, props.platform);
      const { tabs, activeTabIndex } = store.state;
      if (command === 'toggle-wrap') wrap.toggle();
      else if (command === 'shortcut-guide') setGuide(true);
      else if (command === 'filter-tree') {
        if (narrow()) setDrawer(true);
        setFilterRequests((count) => count + 1);
      }
      else if (command === 'new-tab') void store.createTab();
      else if (command === 'close-tab' && activeTabIndex >= 0) closeTab(activeTabIndex);
      else if ((command === 'next-tab' || command === 'previous-tab') && tabs.length > 0) {
        store.activateTab((activeTabIndex + (command === 'previous-tab' ? tabs.length - 1 : 1)) % tabs.length);
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Opening a note is what the drawer is for; it also closes when the screen widens.
  createEffect(
    activeId,
    () => {
      setDrawer(false);
    },
    { defer: true },
  );
  createEffect(
    narrow,
    (isNarrow) => {
      if (!isNarrow) setDrawer(false);
    },
    { defer: true },
  );

  /** The sidebar stays mounted (its tree keeps its state); on narrow screens it slides in and out. */
  const sidebarStyle = (): JSX.CSSProperties =>
    narrow()
      ? {
          position: 'absolute',
          top: '0',
          bottom: '0',
          left: '0',
          width: 'min(85%, 320px)',
          'z-index': '2',
          background: tokens.surface,
          'box-shadow': drawer() ? `2px 0 12px ${tokens.shadow}` : 'none',
          transform: drawer() ? 'none' : 'translateX(-100%)',
          visibility: drawer() ? 'visible' : 'hidden',
          transition: 'transform 160ms ease-out, visibility 160ms',
        }
      : { 'min-width': '0' };

  return (
    <ExportContext value={(scope, label) => setExporting({ scope, label })}>
      <div style={{ display: 'flex', 'flex-direction': 'column', height: '100%', font: tokens.font }}>
        {/* The single row takes exactly the space above the status bar; content scrolls inside it. */}
        <div
          style={{
            position: 'relative',
            display: 'grid',
            'grid-template-columns': narrow() ? 'minmax(0, 1fr)' : '260px minmax(0, 1fr)',
            'grid-template-rows': 'minmax(0, 1fr)',
            flex: '1',
            'min-height': '0',
          }}
        >
          <div role={narrow() ? 'dialog' : undefined} aria-label={narrow() ? t('tabs.navigation') : undefined} style={sidebarStyle()}>
            <Sidebar
              store={store}
              logoFace={props.runtime.logoFace}
              renameNote={(id, name) => props.runtime.renameNote(id, name)}
              filterRequests={filterRequests}
            />
          </div>
          <Show when={narrow() && drawer()}>
            <div
              data-testid="drawer-backdrop"
              aria-hidden="true"
              style={{ position: 'absolute', inset: '0', 'z-index': '1', background: tokens.overlay }}
              onClick={() => setDrawer(false)}
            />
          </Show>
          <section style={{ display: 'flex', 'flex-direction': 'column', 'min-width': '0' }}>
            <TabBar
              store={store}
              isEmptyAndUnmodified={(id) => props.runtime.isEmptyAndUnmodified(id)}
              compact={narrow()}
              {...(narrow() ? { onOpenNavigation: () => setDrawer(true) } : {})}
              {...(narrow() && doc() ? { onSearch: () => setSearchRequests((n) => n + 1) } : {})}
            />
            <div style={{ flex: '1', 'min-height': '0' }}>
              <Show
                when={doc()}
                fallback={
                  <div style={{ display: 'grid', 'place-items': 'center', height: '100%', color: tokens.muted }}>
                    {narrow()
                      ? t('workspace.emptyTouch')
                      : t('workspace.empty', { shortcut: shortcutLabel('new-tab', props.platform) })}
                  </div>
                }
              >
                {(open) => (
                  <CodeMirrorView
                    doc={open().doc}
                    active={true}
                    autoFocus={true}
                    readOnly={store.state.notes[open().id]?.deletedAt != null}
                    colorScheme={theme.scheme()}
                    wordWrap={wrap.wordWrap()}
                    fontSize={narrow() ? 16 : 14}
                    readOnlyNotice={t('editor.readOnly')}
                    links={{
                      modifier: linkModifier(),
                      open: (url) => (props.openLink ?? openInNewTab)(url),
                      labels: { open: t('editor.openLink'), hint: t('editor.linkHint') },
                    }}
                    searchLabels={searchLabels()}
                    searchRequests={searchRequests()}
                    onTitleChange={(title) => store.setTitle(open().id, title)}
                  />
                )}
              </Show>
            </div>
          </section>
        </div>
        <SyncStatusBar
          runtime={props.runtime}
          wordWrap={{ on: wrap.wordWrap, toggle: () => wrap.toggle(), shortcut: shortcutLabel('toggle-wrap', props.platform) }}
          theme={theme}
          shortcuts={{ open: () => setGuide(true), shortcut: shortcutLabel('shortcut-guide', props.platform) }}
          {...(props.about ? { onAbout: () => setAboutOpen(true) } : {})}
          compact={narrow()}
        />
      </div>
      <Show when={guide()}>
        <ShortcutGuide
          platform={props.platform}
          onClose={() => setGuide(false)}
          {...(props.about
            ? {
                onAbout: () => {
                  setGuide(false);
                  setAboutOpen(true);
                },
              }
            : {})}
        />
      </Show>
      <Show when={aboutOpen() ? props.about : null}>
        {(about) => (
          <AboutDialog
            about={about()}
            logoFace={props.runtime.logoFace()}
            openLink={(url) => (props.openLink ?? openInNewTab)(url)}
            onClose={() => setAboutOpen(false)}
          />
        )}
      </Show>
      <Show when={exporting()}>
        {(open) => <ExportDialog runtime={props.runtime} scope={open().scope} label={open().label} onClose={() => setExporting(null)} />}
      </Show>
    </ExportContext>
  );
}
