import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { MarkdownAction } from '@ankylock/editor';
import { formatKeys, isApplePlatform } from '../keyboard/shortcuts.js';
import { TOUCH_TARGET_PX } from '../layout/screen.js';
import { t, type MessageKey } from '../i18n/index.js';
import { createHover, tokens } from './sidebar/styles.js';

interface ToolbarButton {
  readonly action: MarkdownAction;
  readonly label: MessageKey;
  readonly glyph: JSX.Element;
  /** Keys like `Mod+B`, shown in the tooltip. */
  readonly keys?: string;
}

const LINK_ICON = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
    <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
  </svg>
);

const icon = (...paths: string[]): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <For each={paths}>{(d) => <path d={d} />}</For>
  </svg>
);

const GRID = 'M4 5h16v14H4z';
const TABLE_ICON = icon(GRID, 'M4 10h16', 'M4 15h16', 'M10 5v14');

/** In groups: inline formats, headings, lists, blocks. */
const GROUPS: readonly (readonly ToolbarButton[])[] = [
  [
    { action: 'bold', label: 'editor.format.bold', glyph: <b>B</b>, keys: 'Mod+B' },
    { action: 'italic', label: 'editor.format.italic', glyph: <i style={{ 'font-family': 'serif' }}>I</i>, keys: 'Mod+I' },
    { action: 'strikethrough', label: 'editor.format.strikethrough', glyph: <span style={{ 'text-decoration': 'line-through' }}>S</span>, keys: 'Mod+Shift+X' },
    { action: 'code', label: 'editor.format.code', glyph: '</>', keys: 'Mod+E' },
    { action: 'link', label: 'editor.insert.link', glyph: LINK_ICON, keys: 'Mod+K' },
  ],
  [
    { action: 'heading1', label: 'editor.insert.heading1', glyph: 'H1' },
    { action: 'heading2', label: 'editor.insert.heading2', glyph: 'H2' },
    { action: 'heading3', label: 'editor.insert.heading3', glyph: 'H3' },
  ],
  [
    { action: 'todo', label: 'editor.insert.todo', glyph: '☑' },
    { action: 'bullet', label: 'editor.insert.bullet', glyph: '•' },
    { action: 'numbered', label: 'editor.insert.numbered', glyph: '1.' },
  ],
  [
    { action: 'table', label: 'editor.insert.table', glyph: TABLE_ICON },
    { action: 'quote', label: 'editor.insert.quote', glyph: '❝' },
    { action: 'code', label: 'editor.insert.code', glyph: '{ }' },
    { action: 'divider', label: 'editor.insert.divider', glyph: '—' },
  ],
];

/** Shown while the cursor is in a table. */
const TABLE_GROUP: readonly ToolbarButton[] = [
  { action: 'addRow', label: 'editor.table.addRow', glyph: icon('M4 4h16v8H4z', 'M4 8h16', 'M12 15v6', 'M9 18h6') },
  { action: 'addColumn', label: 'editor.table.addColumn', glyph: icon('M4 4h8v16H4z', 'M8 4v16', 'M15 12h6', 'M18 9v6') },
  { action: 'deleteRow', label: 'editor.table.deleteRow', glyph: icon('M4 4h16v8H4z', 'M4 8h16', 'M9 18h6') },
  { action: 'deleteColumn', label: 'editor.table.deleteColumn', glyph: icon('M4 4h8v16H4z', 'M8 4v16', 'M15 12h6') },
];

const Separator = (): JSX.Element => (
  <span aria-hidden="true" style={{ width: '1px', height: '16px', margin: '0 4px', background: tokens.border, 'flex-shrink': '0' }} />
);

function Button(props: { readonly button: ToolbarButton; readonly compact: boolean; readonly run: (action: MarkdownAction) => void }): JSX.Element {
  const [hovered, hover] = createHover();
  const apple = isApplePlatform();
  const name = (): string => t(props.button.label);
  const title = (): string => {
    const keys = props.button.keys;
    return keys ? t('editor.withShortcut', { label: name(), shortcut: formatKeys(keys, apple).join(apple ? '' : '+') }) : name();
  };
  return (
    <button
      type="button"
      {...hover}
      aria-label={name()}
      title={title()}
      // The editor keeps its focus and selection; the action gives focus back to it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => props.run(props.button.action)}
      style={{
        display: 'inline-flex',
        'align-items': 'center',
        'justify-content': 'center',
        'flex-shrink': '0',
        'min-width': props.compact ? `${TOUCH_TARGET_PX}px` : '28px',
        height: props.compact ? `${TOUCH_TARGET_PX}px` : '28px',
        padding: '0 6px',
        border: 'none',
        'border-radius': tokens.radiusChip,
        background: hovered() ? tokens.hoverBackground : 'transparent',
        color: tokens.text,
        font: tokens.font,
        'font-size': props.compact ? '15px' : '13px',
        cursor: 'pointer',
      }}
    >
      {props.button.glyph}
    </button>
  );
}

/**
 * Formatting and insert buttons above a Markdown note, and row and column buttons while the
 * cursor is in a table. Each runs the same command as its shortcut or `/` menu item, as one
 * undoable edit.
 */
export function MarkdownToolbar(props: {
  readonly compact: boolean;
  readonly inTable: boolean;
  readonly run: (action: MarkdownAction) => void;
}): JSX.Element {
  return (
    <div
      role="toolbar"
      aria-label={t('editor.toolbar')}
      style={{
        display: 'flex',
        'align-items': 'center',
        gap: '2px',
        padding: '2px 6px',
        'overflow-x': 'auto',
        'border-bottom': `1px solid ${tokens.border}`,
        background: tokens.surface,
      }}
    >
      <For each={GROUPS}>
        {(group, index) => (
          <>
            {index() > 0 && <Separator />}
            <For each={group}>{(button) => <Button button={button} compact={props.compact} run={(action) => props.run(action)} />}</For>
          </>
        )}
      </For>
      <Show when={props.inTable}>
        <Separator />
        <For each={TABLE_GROUP}>{(button) => <Button button={button} compact={props.compact} run={(action) => props.run(action)} />}</For>
      </Show>
    </div>
  );
}
