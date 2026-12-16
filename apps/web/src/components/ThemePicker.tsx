import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EDITOR_THEMES, type ThemeId } from '@ankylock/editor';
import { APP_COLORS } from '../theme/appColors.js';
import { themeName } from '../theme/colorScheme.js';
import { touchSized, useNarrowScreen } from '../layout/screen.js';
import { tokens } from './sidebar/styles.js';

/** A theme in miniature: its background and text, accent and three syntax colors. */
function Swatch(props: { readonly id: ThemeId }): JSX.Element {
  const colors = (): (typeof APP_COLORS)[ThemeId] => APP_COLORS[props.id];
  const syntax = (): (typeof EDITOR_THEMES)[ThemeId]['syntax'] => EDITOR_THEMES[props.id].syntax;
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        'align-items': 'center',
        gap: '3px',
        padding: '2px 6px',
        'border-radius': tokens.radiusChip,
        border: `1px solid ${colors().border}`,
        background: colors().background,
        color: colors().text,
        'font-size': '11px',
        'font-weight': '600',
        'flex-shrink': '0',
      }}
    >
      Aa
      <For each={[syntax().keyword, syntax().string, syntax().function, colors().accent]}>
        {(color) => <span style={{ width: '7px', height: '7px', 'border-radius': '50%', background: color }} />}
      </For>
    </span>
  );
}

/**
 * One theme per scheme, picked with native radio buttons: arrow keys move between them and
 * screen readers announce the group, the theme and whether it is chosen.
 */
export function ThemePicker<T extends ThemeId>(props: {
  readonly label: string;
  readonly name: string;
  readonly themes: readonly T[];
  readonly chosen: T;
  readonly onChoose: (id: T) => void;
}): JSX.Element {
  const narrow = useNarrowScreen();
  return (
    <fieldset style={{ border: 'none', margin: '10px 0 0', padding: '0' }}>
      <legend style={{ color: tokens.muted, 'font-size': '12px', padding: '0' }}>{props.label}</legend>
      <For each={props.themes}>
        {(id) => (
          <label
            style={touchSized(
              {
                display: 'flex',
                'align-items': 'center',
                gap: '8px',
                padding: '4px 6px',
                'margin-top': '2px',
                'border-radius': tokens.radiusControl,
                border: `1px solid ${props.chosen === id ? tokens.accent : 'transparent'}`,
                cursor: 'pointer',
              },
              narrow(),
            )}
          >
            <input
              type="radio"
              name={props.name}
              value={id}
              checked={props.chosen === id}
              onChange={() => props.onChoose(id)}
              style={{ margin: '0', 'accent-color': tokens.accent }}
            />
            <Swatch id={id} />
            <span>{themeName(id)}</span>
          </label>
        )}
      </For>
    </fieldset>
  );
}
