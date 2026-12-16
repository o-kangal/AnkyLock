import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import { type JSX, Portal } from '@solidjs/web';
import { shortcutGuide, type GuideEntry } from '../keyboard/shortcutGuide.js';
import { formatKeys, isApplePlatform, type Platform } from '../keyboard/shortcuts.js';
import { locale, t, type MessageKey } from '../i18n/index.js';
import { touchSized, useNarrowScreen } from '../layout/screen.js';
import { buttonStyle, createHover, fieldStyle, tokens } from './sidebar/styles.js';

const kbdStyle: JSX.CSSProperties = {
  display: 'inline-block',
  'min-width': '1.4em',
  padding: '1px 5px',
  'text-align': 'center',
  font: tokens.font,
  'font-size': '12px',
  color: tokens.text,
  background: tokens.background,
  border: `1px solid ${tokens.border}`,
  'border-bottom-width': '2px',
  'border-radius': '4px',
};

/** Mouse actions are words, translated; keys stay as printed on the keyboard. */
const keyName = (key: string): string => (key === 'Click' ? t('keys.click') : key === 'Drag' ? t('keys.drag') : key);

/**
 * Text folded for matching: lower case in the app's language, without spaces, and Turkish dotless
 * and dotted i read as i, so "ctrl+I", "Ctrl + ı" and "çoklu İMLEÇ" all match.
 */
const fold = (text: string): string =>
  text
    .toLocaleLowerCase(locale())
    .replace(/ı/g, 'i')
    .replace(/\u0307/g, '')
    .replace(/\s+/g, '');

/** Whether the entry's action name or one of its keys, as printed, contains the folded query. */
function matches(entry: GuideEntry, query: string, apple: boolean): boolean {
  if (fold(t(entry.action)).includes(query)) return true;
  // Keys are compared without their `+`, so `ctrl+b`, `ctrlb` and `⌘b` all find theirs.
  const bare = query.replace(/\+/g, '');
  return bare !== '' && entry.keys.some((keys) => fold(formatKeys(keys, apple).map(keyName).join('')).includes(bare));
}

function Keys(props: { readonly keys: string; readonly apple: boolean }): JSX.Element {
  return (
    <span style={{ display: 'inline-flex', gap: '3px', 'align-items': 'center' }}>
      <For each={formatKeys(props.keys, props.apple)}>{(key) => <kbd style={kbdStyle}>{keyName(key)}</kbd>}</For>
    </span>
  );
}

function Entry(props: { readonly entry: GuideEntry; readonly apple: boolean }): JSX.Element {
  return (
    <div style={{ display: 'flex', 'justify-content': 'space-between', gap: '12px', padding: '4px 0', 'border-bottom': `1px solid ${tokens.border}` }}>
      <span>{t(props.entry.action)}</span>
      <span style={{ display: 'inline-flex', gap: '6px', 'align-items': 'center', 'flex-wrap': 'wrap', 'justify-content': 'flex-end' }}>
        <For each={props.entry.keys}>
          {(keys, index) => (
            <>
              {index() > 0 && <span style={{ color: tokens.muted, 'font-size': '12px' }}>{t('keys.or')}</span>}
              <Keys keys={keys} apple={props.apple} />
            </>
          )}
        </For>
      </span>
    </div>
  );
}

/** A group's heading: a button that shows or hides its shortcuts. */
function GroupHeading(props: {
  readonly title: MessageKey;
  readonly count: number;
  readonly expanded: boolean;
  readonly controls: string;
  readonly narrow: boolean;
  readonly onToggle: () => void;
}): JSX.Element {
  const [hovered, hover] = createHover();
  return (
    <h3 style={{ margin: '0' }}>
      <button
        type="button"
        {...hover}
        aria-expanded={props.expanded ? 'true' : 'false'}
        aria-controls={props.controls}
        onClick={() => props.onToggle()}
        style={{
          display: 'flex',
          'align-items': 'center',
          gap: '8px',
          width: '100%',
          'min-height': props.narrow ? '40px' : '30px',
          padding: '0 6px',
          border: 'none',
          'border-radius': tokens.radiusChip,
          background: hovered() ? tokens.hoverBackground : 'transparent',
          color: tokens.text,
          font: tokens.font,
          'font-size': '12px',
          'font-weight': '600',
          'text-transform': 'uppercase',
          'text-align': 'left',
          cursor: 'pointer',
        }}
      >
        <span aria-hidden="true" style={{ display: 'inline-block', width: '10px', color: tokens.muted }}>
          {props.expanded ? '▾' : '▸'}
        </span>
        <span style={{ flex: '1' }}>{t(props.title)}</span>
        <span style={{ color: tokens.muted, 'font-weight': '400' }}>{props.count}</span>
      </button>
    </h3>
  );
}

/**
 * Every keyboard shortcut (F1 or the status bar button), in groups that start collapsed, with a
 * filter on top; Escape or a click outside closes it.
 */
export function ShortcutGuide(props: {
  readonly platform: Platform;
  readonly onClose: () => void;
  /** Opens the About dialog in place of the guide. */
  readonly onAbout?: () => void;
}): JSX.Element {
  const apple = isApplePlatform();
  const narrow = useNarrowScreen();
  const ids = createUniqueId();
  const groups = createMemo(() => shortcutGuide(props.platform, apple));
  const [query, setQuery] = createSignal('');
  /** The groups the user opened; a filter shows its matches without changing them. */
  const [opened, setOpened] = createSignal<ReadonlySet<MessageKey>>(new Set());
  const filtering = (): boolean => fold(query()) !== '';
  const shown = createMemo(() => {
    const folded = fold(query());
    if (folded === '') return groups();
    return groups()
      // A group's name shows all of it ("markdown"); otherwise only its matching rows show.
      .map((group) => (fold(t(group.title)).includes(folded) ? group : { ...group, entries: group.entries.filter((entry) => matches(entry, folded, apple)) }))
      .filter((group) => group.entries.length > 0);
  });
  const toggle = (title: MessageKey): void => {
    if (filtering()) return;
    const next = new Set(opened());
    if (!next.delete(title)) next.add(title);
    setOpened(next);
  };
  return (
    <Portal>
      <div
        // One bounded column, so the dialog's max-width holds on narrow screens.
        style={{
          position: 'fixed',
          inset: '0',
          'z-index': '1500',
          display: 'grid',
          'grid-template-columns': 'minmax(0, 1fr)',
          'place-items': 'center',
          background: tokens.overlay,
        }}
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
          aria-label={t('guide.title')}
          style={{
            width: '560px',
            'max-width': 'calc(100% - 32px)',
            'max-height': 'calc(100% - 32px)',
            'overflow-y': 'auto',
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
          <div style={{ display: 'flex', 'justify-content': 'space-between', 'align-items': 'center', 'margin-bottom': '8px' }}>
            <strong style={{ 'font-size': '15px', 'margin-right': 'auto' }}>{t('guide.title')}</strong>
            <Show when={props.onAbout}>
              {(open) => (
                <button type="button" style={touchSized({ ...buttonStyle, font: tokens.font, 'margin-right': '8px' }, narrow())} onClick={() => open()()}>
                  {t('about.title')}
                </button>
              )}
            </Show>
            <button type="button" style={touchSized({ ...buttonStyle, font: tokens.font }, narrow())} onClick={() => props.onClose()}>
              {t('guide.close')}
            </button>
          </div>
          <input
            type="search"
            ref={(el) => queueMicrotask(() => el.focus())}
            aria-label={t('guide.filter')}
            placeholder={t('guide.filter')}
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            style={touchSized(
              { ...fieldStyle, width: '100%', 'box-sizing': 'border-box', padding: '6px 8px', margin: '4px 0 8px', font: tokens.font },
              narrow(),
            )}
          />
          <For each={shown()}>
            {(group, index) => {
              const expanded = (): boolean => filtering() || opened().has(group.title);
              const id = (): string => `${ids}-${index()}`;
              return (
                <section>
                  <GroupHeading
                    title={group.title}
                    count={group.entries.length}
                    expanded={expanded()}
                    controls={id()}
                    narrow={narrow()}
                    onToggle={() => toggle(group.title)}
                  />
                  <div id={id()} hidden={!expanded()} style={{ padding: '0 6px 8px 24px' }}>
                    <Show when={expanded()}>
                      <For each={group.entries}>{(entry) => <Entry entry={entry} apple={apple} />}</For>
                    </Show>
                  </div>
                </section>
              );
            }}
          </For>
          <Show when={shown().length === 0}>
            <p style={{ margin: '12px 6px', color: tokens.muted }}>{t('guide.noMatch')}</p>
          </Show>
        </div>
      </div>
    </Portal>
  );
}
