import type { ThemeId } from '@ankylock/editor';

export interface ThemeColors {
  /** Editor and main panes; matches the editor's own background. */
  readonly background: string;
  /** Bars and the sidebar, one step off the background. */
  readonly surface: string;
  readonly text: string;
  readonly muted: string;
  /** Dividers between panes and bars. */
  readonly border: string;
  /** Outline of sidebar rows. */
  readonly rowBorder: string;
  /** Fields and buttons, drawn by the app so they take the radius scale. */
  readonly fieldBorder: string;
  readonly fieldBackground: string;
  readonly buttonBackground: string;
  readonly buttonHoverBackground: string;
  readonly hoverBackground: string;
  readonly activeBackground: string;
  readonly accent: string;
  readonly danger: string;
  readonly overlay: string;
  readonly shadow: string;
}

/**
 * The app's colors for each editor theme (`EDITOR_THEMES` in @ankylock/editor, where each
 * palette's source is noted). Background and text match the theme's editor; tokens a theme
 * doesn't define are mixed from its own colors ("derived"). Text and muted text reach WCAG AA
 * (4.5:1) on the backgrounds they sit on; where a theme's own text color doesn't, the nearest of
 * its colors that does is used.
 */
export const APP_COLORS: Record<ThemeId, ThemeColors> = {
  // Neutral greys matching the default editor palettes, one blue accent.
  'default-light': {
    background: '#ffffff',
    surface: '#f3f3f3',
    text: '#1f1f1f',
    muted: '#6b6b6b',
    border: '#dcdcdc',
    rowBorder: '#e1e1e1',
    fieldBorder: '#c4c4c4',
    fieldBackground: '#ffffff',
    buttonBackground: '#ececec',
    buttonHoverBackground: '#e0e0e0',
    hoverBackground: 'rgba(0, 0, 0, 0.05)',
    activeBackground: 'rgba(0, 120, 212, 0.14)',
    accent: '#0067c0',
    danger: '#b3261e',
    overlay: 'rgba(0, 0, 0, 0.3)',
    shadow: 'rgba(0, 0, 0, 0.18)',
  },
  'default-dark': {
    background: '#1e1e1e',
    surface: '#252526',
    text: '#d4d4d4',
    muted: '#9d9d9d',
    border: '#3c3c3c',
    rowBorder: '#363636',
    fieldBorder: '#4a4a4a',
    fieldBackground: '#2a2a2b',
    buttonBackground: '#333334',
    buttonHoverBackground: '#3d3d3e',
    hoverBackground: 'rgba(255, 255, 255, 0.06)',
    activeBackground: 'rgba(55, 148, 255, 0.24)',
    accent: '#4fa3ff',
    danger: '#f28b82',
    overlay: 'rgba(0, 0, 0, 0.5)',
    shadow: 'rgba(0, 0, 0, 0.5)',
  },
  // From the theme's workbench colors (sideBar, input, button.secondary, list, textLink).
  'github-light': {
    background: '#ffffff',
    surface: '#f6f8fa',
    text: '#24292e',
    muted: '#586069', // the theme's #6a737d is 4.5:1 only on white
    border: '#e1e4e8',
    rowBorder: '#e1e4e8',
    fieldBorder: '#d1d5da',
    fieldBackground: '#fafbfc',
    buttonBackground: '#e1e4e8',
    buttonHoverBackground: '#d1d5da',
    hoverBackground: '#ebf0f4',
    activeBackground: '#e2e5e9',
    accent: '#0366d6',
    danger: '#cb2431',
    overlay: 'rgba(27, 31, 35, 0.3)', // derived
    shadow: 'rgba(27, 31, 35, 0.15)', // derived
  },
  'github-dark': {
    background: '#24292e',
    surface: '#1f2428',
    text: '#e1e4e8',
    muted: '#959da5',
    border: '#1b1f23',
    rowBorder: '#2f363d',
    fieldBorder: '#444d56',
    fieldBackground: '#2f363d',
    buttonBackground: '#444d56',
    buttonHoverBackground: '#586069',
    hoverBackground: '#282e34',
    activeBackground: '#39414a',
    accent: '#79b8ff',
    danger: '#f97583',
    overlay: 'rgba(0, 0, 0, 0.5)', // derived
    shadow: 'rgba(0, 0, 0, 0.5)', // derived
  },
  // Solarized's body text (base00 on base3) is 4.1:1, so the app uses its darker tones.
  'solarized-light': {
    background: '#fdf6e3',
    surface: '#eee8d5',
    text: '#073642', // base02
    muted: '#4c666d', // derived: base01 with 15% base02
    border: '#cecfc3', // derived: base2 with 35% base1
    rowBorder: '#dcdacb', // derived: base2 with 20% base1
    fieldBorder: '#93a1a1',
    fieldBackground: '#fdf6e3',
    buttonBackground: '#e0ddcd', // derived: base2 with 15% base1
    buttonHoverBackground: '#d3d3c5', // derived: base2 with 30% base1
    hoverBackground: 'rgba(7, 54, 66, 0.06)', // derived: base02
    activeBackground: 'rgba(38, 139, 210, 0.18)', // derived: blue
    accent: '#268bd2',
    danger: '#dc322f',
    overlay: 'rgba(0, 43, 54, 0.3)', // derived: base03
    shadow: 'rgba(0, 43, 54, 0.18)', // derived: base03
  },
  'solarized-dark': {
    background: '#002b36',
    surface: '#002028', // derived: base03, darker, so base0 stays readable on it
    text: '#93a1a1', // base1
    muted: '#839496', // base0
    border: '#073642',
    rowBorder: '#073642',
    fieldBorder: '#586e75',
    fieldBackground: '#073642',
    buttonBackground: '#073642',
    buttonHoverBackground: '#04303c', // derived: halfway between base02 and base03
    hoverBackground: 'rgba(147, 161, 161, 0.08)', // derived: base1
    activeBackground: 'rgba(38, 139, 210, 0.28)', // derived: blue
    accent: '#268bd2',
    danger: '#dc322f',
    overlay: 'rgba(0, 0, 0, 0.5)', // derived
    shadow: 'rgba(0, 0, 0, 0.5)', // derived
  },
  // Catppuccin's style guide: Base pane, Mantle/Crust secondary panes, Surface elements.
  'catppuccin-latte': {
    background: '#eff1f5',
    surface: '#e6e9ef',
    text: '#4c4f69',
    muted: '#5c5f77', // Subtext 1
    border: '#ccd0da',
    rowBorder: '#dce0e8',
    fieldBorder: '#bcc0cc',
    fieldBackground: '#eff1f5',
    buttonBackground: '#ccd0da',
    buttonHoverBackground: '#c4c8d3', // derived: halfway between Surface 0 and Surface 1
    hoverBackground: 'rgba(76, 79, 105, 0.06)', // derived: Text
    activeBackground: 'rgba(30, 102, 245, 0.15)', // derived: Blue
    accent: '#1e66f5',
    danger: '#d20f39',
    overlay: 'rgba(76, 79, 105, 0.3)', // derived: Text
    shadow: 'rgba(76, 79, 105, 0.2)', // derived: Text
  },
  'catppuccin-mocha': {
    background: '#1e1e2e',
    surface: '#181825',
    text: '#cdd6f4',
    muted: '#a6adc8', // Subtext 0
    border: '#313244',
    rowBorder: '#313244',
    fieldBorder: '#45475a',
    fieldBackground: '#181825',
    buttonBackground: '#313244',
    buttonHoverBackground: '#45475a',
    hoverBackground: 'rgba(205, 214, 244, 0.06)', // derived: Text
    activeBackground: 'rgba(137, 180, 250, 0.22)', // derived: Blue
    accent: '#89b4fa',
    danger: '#f38ba8',
    overlay: 'rgba(17, 17, 27, 0.6)', // derived: Crust
    shadow: 'rgba(17, 17, 27, 0.6)', // derived: Crust
  },
  // Dracula's comment color is 3:1 on its background, too faint for app text.
  dracula: {
    background: '#282a36',
    surface: '#21222c',
    text: '#f8f8f2',
    muted: '#96a1bf', // derived: comment with 35% foreground
    border: '#191a21',
    rowBorder: '#343746',
    fieldBorder: '#424450',
    fieldBackground: '#21222c',
    buttonBackground: '#44475a',
    buttonHoverBackground: '#4d5470', // derived: selection with 30% comment
    hoverBackground: '#44475a75',
    activeBackground: '#44475a',
    accent: '#bd93f9',
    danger: '#ff5555',
    overlay: 'rgba(0, 0, 0, 0.5)', // derived
    shadow: 'rgba(0, 0, 0, 0.5)', // derived
  },
  // One Dark defines a syntax palette only; the app's panes are mixed from it.
  'one-dark': {
    background: '#282c34',
    surface: '#22252c', // derived: background, darker
    text: '#abb2bf',
    muted: '#8e95a3', // derived: mono-2 with 30% mono-1
    border: '#1c1f24', // derived: background, darker
    rowBorder: '#3e4451',
    fieldBorder: '#424852', // derived: halfway between background and mono-3
    fieldBackground: '#22252c', // derived
    buttonBackground: '#3e4451',
    buttonHoverBackground: '#353a45', // derived: selection with 40% background
    hoverBackground: 'rgba(171, 178, 191, 0.06)', // derived: mono-1
    activeBackground: 'rgba(82, 139, 255, 0.25)', // derived: accent
    accent: '#61afef',
    danger: '#e06c75',
    overlay: 'rgba(0, 0, 0, 0.5)', // derived
    shadow: 'rgba(0, 0, 0, 0.5)', // derived
  },
  // Nord's comment color (nord3) is meant for low-key text and fails AA for app text.
  nord: {
    background: '#2e3440',
    surface: '#3b4252',
    text: '#d8dee9',
    muted: '#a8b1c2', // derived: the comment color with 60% nord4
    border: '#434c5e',
    rowBorder: '#434c5e',
    fieldBorder: '#4c566a',
    fieldBackground: '#2e3440',
    buttonBackground: '#434c5e',
    buttonHoverBackground: '#4c566a',
    hoverBackground: 'rgba(216, 222, 233, 0.06)', // derived: nord4
    activeBackground: 'rgba(136, 192, 208, 0.2)', // derived: nord8
    accent: '#88c0d0',
    danger: '#bf616a',
    overlay: 'rgba(0, 0, 0, 0.5)', // derived
    shadow: 'rgba(0, 0, 0, 0.5)', // derived
  },
};
