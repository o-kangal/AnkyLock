import { onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { TOUCH_TARGET_PX, touchSized, useNarrowScreen } from '../../layout/screen.js';
import { t } from '../../i18n/index.js';
import { fieldStyle, tokens } from './styles.js';

const iconButtonStyle: JSX.CSSProperties = {
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
  font: tokens.font,
  color: 'inherit',
};

/** The magnifier that opens the name filter, beside the tree header's other buttons. */
export function FilterButton(props: { readonly onClick: () => void }): JSX.Element {
  const narrow = useNarrowScreen();
  return (
    <button
      type="button"
      aria-label={t('sidebar.filter')}
      title={t('sidebar.filter')}
      style={narrow() ? { ...iconButtonStyle, 'min-width': `${TOUCH_TARGET_PX}px`, 'min-height': `${TOUCH_TARGET_PX}px` } : iconButtonStyle}
      onClick={(event) => {
        event.stopPropagation();
        props.onClick();
      }}
    >
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" style={{ display: 'block' }}>
        <circle cx="6.5" cy="6.5" r="4.75" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M10 10l4.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </button>
  );
}

export interface TreeFilterProps {
  readonly value: string;
  readonly onInput: (value: string) => void;
  /** Escape or the close button: the tree clears the filter and hides the field. */
  readonly onClose: () => void;
  readonly ref?: (input: HTMLInputElement) => void;
}

/** The name filter above the tree; it takes the focus when it opens. */
export function TreeFilter(props: TreeFilterProps): JSX.Element {
  const narrow = useNarrowScreen();
  let input!: HTMLInputElement;
  onSettled(() => input.focus());

  return (
    <div style={{ display: 'flex', 'align-items': 'center', gap: '4px', padding: '2px 8px 4px' }}>
      <input
        ref={(el) => {
          input = el;
          props.ref?.(el);
        }}
        type="text"
        role="searchbox"
        aria-label={t('sidebar.filter')}
        placeholder={t('sidebar.filter')}
        value={props.value}
        onInput={(event) => props.onInput(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          // The filter's Escape: it must not also close the navigation drawer.
          event.preventDefault();
          event.stopPropagation();
          props.onClose();
        }}
        style={touchSized(
          { ...fieldStyle, flex: '1', 'min-width': '0', padding: '3px 8px', font: tokens.font, 'box-sizing': 'border-box' },
          narrow(),
        )}
      />
      <button
        type="button"
        aria-label={t('sidebar.filterClose')}
        title={t('sidebar.filterClose')}
        style={narrow() ? { ...iconButtonStyle, 'min-width': `${TOUCH_TARGET_PX}px`, 'min-height': `${TOUCH_TARGET_PX}px` } : iconButtonStyle}
        onClick={() => props.onClose()}
      >
        ×
      </button>
    </div>
  );
}
