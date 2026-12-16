export type ColorScheme = 'light' | 'dark';

export const LIGHT_THEMES = ['default-light', 'github-light', 'solarized-light', 'catppuccin-latte'] as const;
export const DARK_THEMES = ['default-dark', 'github-dark', 'solarized-dark', 'catppuccin-mocha', 'dracula', 'one-dark', 'nord'] as const;
export type LightThemeId = (typeof LIGHT_THEMES)[number];
export type DarkThemeId = (typeof DARK_THEMES)[number];
export type ThemeId = LightThemeId | DarkThemeId;

export const DEFAULT_THEME: Record<ColorScheme, ThemeId> = { light: 'default-light', dark: 'default-dark' };

export interface Palette {
  readonly background: string;
  readonly foreground: string;
  readonly gutterBackground: string;
  readonly gutterForeground: string;
  /**
   * Translucent: the active line's band sits above the selection layer, so an opaque color would
   * hide a selection within that line.
   */
  readonly activeLine: string;
  readonly selection: string;
  readonly cursor: string;
  readonly link: string;
  readonly tooltipBackground: string;
  readonly tooltipBorder: string;
  /** Translucent where the theme's own color would hide the matched text. */
  readonly searchMatch: string;
  readonly searchMatchSelected: string;
}

/** Token colors for syntax highlighting, as each theme defines them. */
export interface SyntaxPalette {
  readonly keyword: string;
  readonly control: string;
  readonly string: string;
  readonly comment: string;
  readonly number: string;
  readonly function: string;
  readonly type: string;
  readonly variable: string;
  readonly regexp: string;
  readonly tag: string;
  readonly attribute: string;
  readonly heading: string;
  readonly invalid: string;
}

export interface EditorThemeDefinition {
  readonly scheme: ColorScheme;
  /** The theme's own name; the defaults are named by the app in the user's language. */
  readonly name: string;
  readonly palette: Palette;
  readonly syntax: SyntaxPalette;
}

/**
 * Every theme the editor and the app can show. Palettes come from each theme's MIT-licensed
 * source (see THIRD_PARTY_NOTICES.md); colors a source doesn't define, or defines opaque where
 * the editor needs a translucent one, are mixed from the theme's own colors and marked "derived".
 */
export const EDITOR_THEMES: Record<ThemeId, EditorThemeDefinition> = {
  // VS Code's Light+ token colors, which most developers read without thinking, on a plain
  // Notepad++-like background.
  'default-light': {
    scheme: 'light',
    name: 'Default',
    palette: {
      background: '#ffffff',
      foreground: '#1f1f1f',
      gutterBackground: '#f3f3f3',
      gutterForeground: '#8a8a8a',
      activeLine: 'rgba(0, 110, 220, 0.09)',
      selection: '#c0d8f5',
      cursor: '#1f1f1f',
      link: '#0067c0',
      tooltipBackground: '#f3f3f3',
      tooltipBorder: '#c8c8c8',
      searchMatch: '#f8e08e',
      searchMatchSelected: '#f5b867',
    },
    syntax: {
      keyword: '#0000ff',
      control: '#af00db',
      string: '#a31515',
      comment: '#008000',
      number: '#098658',
      function: '#795e26',
      type: '#267f99',
      variable: '#001080',
      regexp: '#811f3f',
      tag: '#800000',
      attribute: '#e50000',
      heading: '#800000',
      invalid: '#cd3131',
    },
  },
  // VS Code's Dark+.
  'default-dark': {
    scheme: 'dark',
    name: 'Default',
    palette: {
      background: '#1e1e1e',
      foreground: '#d4d4d4',
      gutterBackground: '#252526',
      gutterForeground: '#6e7681',
      activeLine: 'rgba(255, 255, 255, 0.055)',
      selection: '#264f78',
      cursor: '#aeafad',
      link: '#4fa3ff',
      tooltipBackground: '#252526',
      tooltipBorder: '#454545',
      searchMatch: '#623315',
      searchMatchSelected: '#9e6a03',
    },
    syntax: {
      keyword: '#569cd6',
      control: '#c586c0',
      string: '#ce9178',
      comment: '#6a9955',
      number: '#b5cea8',
      function: '#dcdcaa',
      type: '#4ec9b0',
      variable: '#9cdcfe',
      regexp: '#d16969',
      tag: '#569cd6',
      attribute: '#9cdcfe',
      heading: '#569cd6',
      invalid: '#f44747',
    },
  },
  // primer/github-vscode-theme 6.6.1, themes/light.json ("GitHub Light").
  'github-light': {
    scheme: 'light',
    name: 'GitHub Light',
    palette: {
      background: '#ffffff',
      foreground: '#24292e',
      gutterBackground: '#ffffff',
      gutterForeground: '#1b1f234d',
      activeLine: 'rgba(36, 41, 46, 0.04)', // derived: the theme's #f6f8fa band, made translucent
      selection: '#0366d625',
      cursor: '#044289',
      link: '#0366d6',
      tooltipBackground: '#f6f8fa',
      tooltipBorder: '#e1e4e8',
      searchMatch: '#ffdf5d66',
      searchMatchSelected: '#ffdf5d',
    },
    syntax: {
      keyword: '#d73a49',
      control: '#d73a49',
      string: '#032f62',
      comment: '#6a737d',
      number: '#005cc5',
      function: '#6f42c1',
      type: '#6f42c1',
      variable: '#24292e',
      regexp: '#032f62',
      tag: '#22863a',
      attribute: '#6f42c1',
      heading: '#005cc5',
      invalid: '#b31d28',
    },
  },
  // primer/github-vscode-theme 6.6.1, themes/dark.json ("GitHub Dark").
  'github-dark': {
    scheme: 'dark',
    name: 'GitHub Dark',
    palette: {
      background: '#24292e',
      foreground: '#e1e4e8',
      gutterBackground: '#24292e',
      gutterForeground: '#444d56',
      activeLine: 'rgba(255, 255, 255, 0.03)', // derived: the theme's #2b3036 band, made translucent
      selection: '#3392ff44',
      cursor: '#c8e1ff',
      link: '#79b8ff',
      tooltipBackground: '#1f2428',
      tooltipBorder: '#444d56',
      searchMatch: '#ffd33d22',
      searchMatchSelected: '#ffd33d44',
    },
    syntax: {
      keyword: '#f97583',
      control: '#f97583',
      string: '#9ecbff',
      comment: '#6a737d',
      number: '#79b8ff',
      function: '#b392f0',
      type: '#b392f0',
      variable: '#e1e4e8',
      regexp: '#dbedff',
      tag: '#85e89d',
      attribute: '#b392f0',
      heading: '#79b8ff',
      invalid: '#fdaeb7',
    },
  },
  // altercation/solarized: base3 background, base00 body text, base1 comments; syntax by the
  // palette's own groups (Statement green, Constant cyan, Identifier blue, Type yellow, PreProc
  // orange, Special red).
  'solarized-light': {
    scheme: 'light',
    name: 'Solarized Light',
    palette: {
      background: '#fdf6e3',
      foreground: '#657b83',
      gutterBackground: '#eee8d5',
      gutterForeground: '#93a1a1',
      activeLine: 'rgba(147, 161, 161, 0.15)', // derived: base1, translucent
      selection: '#e0ddcd', // derived: base2 with 15% base1, so it shows on base3
      cursor: '#657b83',
      link: '#268bd2',
      tooltipBackground: '#eee8d5',
      tooltipBorder: '#93a1a1',
      searchMatch: 'rgba(181, 137, 0, 0.25)', // derived: yellow
      searchMatchSelected: 'rgba(203, 75, 22, 0.35)', // derived: orange
    },
    syntax: {
      keyword: '#859900',
      control: '#859900',
      string: '#2aa198',
      comment: '#93a1a1',
      number: '#2aa198',
      function: '#268bd2',
      type: '#b58900',
      variable: '#268bd2',
      regexp: '#dc322f',
      tag: '#268bd2',
      attribute: '#b58900',
      heading: '#cb4b16',
      invalid: '#dc322f',
    },
  },
  // altercation/solarized: base03 background, base0 body text, base01 comments.
  'solarized-dark': {
    scheme: 'dark',
    name: 'Solarized Dark',
    palette: {
      background: '#002b36',
      foreground: '#839496',
      gutterBackground: '#073642',
      gutterForeground: '#586e75',
      activeLine: 'rgba(147, 161, 161, 0.07)', // derived: base1, translucent
      selection: '#1b444f', // derived: base02 with 25% base01, so it shows on base03
      cursor: '#839496',
      link: '#268bd2',
      tooltipBackground: '#073642',
      tooltipBorder: '#586e75',
      searchMatch: 'rgba(181, 137, 0, 0.3)', // derived: yellow
      searchMatchSelected: 'rgba(203, 75, 22, 0.45)', // derived: orange
    },
    syntax: {
      keyword: '#859900',
      control: '#859900',
      string: '#2aa198',
      comment: '#586e75',
      number: '#2aa198',
      function: '#268bd2',
      type: '#b58900',
      variable: '#268bd2',
      regexp: '#dc322f',
      tag: '#268bd2',
      attribute: '#b58900',
      heading: '#cb4b16',
      invalid: '#dc322f',
    },
  },
  // catppuccin/palette (Latte) with the language defaults of catppuccin's style guide.
  'catppuccin-latte': {
    scheme: 'light',
    name: 'Catppuccin Latte',
    palette: {
      background: '#eff1f5',
      foreground: '#4c4f69',
      gutterBackground: '#eff1f5',
      gutterForeground: '#8c8fa1',
      activeLine: 'rgba(76, 79, 105, 0.1)', // Text at 10%
      selection: 'rgba(124, 127, 147, 0.25)', // Overlay 2 at 25%
      cursor: '#dc8a78',
      link: '#1e66f5',
      tooltipBackground: '#e6e9ef',
      tooltipBorder: '#9ca0b0',
      searchMatch: 'rgba(23, 146, 153, 0.3)', // Teal, translucent
      searchMatchSelected: 'rgba(210, 15, 57, 0.3)', // Red, translucent
    },
    syntax: {
      keyword: '#8839ef',
      control: '#8839ef',
      string: '#40a02b',
      comment: '#7c7f93',
      number: '#fe640b',
      function: '#1e66f5',
      type: '#df8e1d',
      variable: '#4c4f69',
      regexp: '#ea76cb',
      tag: '#1e66f5',
      attribute: '#df8e1d',
      heading: '#d20f39',
      invalid: '#d20f39',
    },
  },
  // catppuccin/palette (Mocha) with the language defaults of catppuccin's style guide.
  'catppuccin-mocha': {
    scheme: 'dark',
    name: 'Catppuccin Mocha',
    palette: {
      background: '#1e1e2e',
      foreground: '#cdd6f4',
      gutterBackground: '#1e1e2e',
      gutterForeground: '#7f849c',
      activeLine: 'rgba(205, 214, 244, 0.1)', // Text at 10%
      selection: 'rgba(147, 153, 178, 0.25)', // Overlay 2 at 25%
      cursor: '#f5e0dc',
      link: '#89b4fa',
      tooltipBackground: '#181825',
      tooltipBorder: '#6c7086',
      searchMatch: 'rgba(148, 226, 213, 0.3)', // Teal, translucent
      searchMatchSelected: 'rgba(243, 139, 168, 0.4)', // Red, translucent
    },
    syntax: {
      keyword: '#cba6f7',
      control: '#cba6f7',
      string: '#a6e3a1',
      comment: '#9399b2',
      number: '#fab387',
      function: '#89b4fa',
      type: '#f9e2af',
      variable: '#cdd6f4',
      regexp: '#f5c2e7',
      tag: '#89b4fa',
      attribute: '#f9e2af',
      heading: '#f38ba8',
      invalid: '#f38ba8',
    },
  },
  // dracula/visual-studio-code, src/dracula.yml.
  dracula: {
    scheme: 'dark',
    name: 'Dracula',
    palette: {
      background: '#282a36',
      foreground: '#f8f8f2',
      gutterBackground: '#282a36',
      gutterForeground: '#6272a4',
      activeLine: 'rgba(68, 71, 90, 0.18)', // derived: the theme's #44475a75 band is too strong over a selection
      selection: '#44475a',
      cursor: '#f8f8f2',
      link: '#8be9fd',
      tooltipBackground: '#21222c',
      tooltipBorder: '#424450',
      searchMatch: '#ffffff40',
      searchMatchSelected: '#ffb86c80',
    },
    syntax: {
      keyword: '#ff79c6',
      control: '#ff79c6',
      string: '#f1fa8c',
      comment: '#6272a4',
      number: '#bd93f9',
      function: '#50fa7b',
      type: '#8be9fd',
      variable: '#f8f8f2',
      regexp: '#f1fa8c',
      tag: '#ff79c6',
      attribute: '#50fa7b',
      heading: '#bd93f9',
      invalid: '#ff5555',
    },
  },
  // atom/one-dark-syntax, styles/colors.less and syntax/_base.less (HSL values as hex).
  'one-dark': {
    scheme: 'dark',
    name: 'One Dark',
    palette: {
      background: '#282c34',
      foreground: '#abb2bf',
      gutterBackground: '#282c34',
      gutterForeground: '#636d83',
      activeLine: 'rgba(153, 187, 255, 0.04)',
      selection: '#3e4451',
      cursor: '#528bff',
      link: '#61afef',
      tooltipBackground: '#22252c', // derived: background, darker
      tooltipBorder: '#3e4451',
      searchMatch: 'rgba(82, 139, 255, 0.24)',
      searchMatchSelected: 'rgba(82, 139, 255, 0.5)', // derived: the accent, translucent
    },
    syntax: {
      keyword: '#c678dd',
      control: '#c678dd',
      string: '#98c379',
      comment: '#5c6370',
      number: '#d19a66',
      function: '#61afef',
      type: '#e5c07b',
      variable: '#e06c75',
      regexp: '#56b6c2',
      tag: '#e06c75',
      attribute: '#d19a66',
      heading: '#e06c75',
      invalid: '#e06c75',
    },
  },
  // nordtheme/visual-studio-code, themes/nord-color-theme.json.
  nord: {
    scheme: 'dark',
    name: 'Nord',
    palette: {
      background: '#2e3440',
      foreground: '#d8dee9',
      gutterBackground: '#2e3440',
      gutterForeground: '#4c566a',
      activeLine: 'rgba(76, 86, 106, 0.18)', // derived: the theme's nord1 band, made translucent
      selection: '#434c5ecc',
      cursor: '#d8dee9',
      link: '#88c0d0',
      tooltipBackground: '#3b4252',
      tooltipBorder: '#4c566a',
      searchMatch: '#88c0d033',
      searchMatchSelected: '#88c0d066',
    },
    syntax: {
      keyword: '#81a1c1',
      control: '#81a1c1',
      string: '#a3be8c',
      comment: '#616e88',
      number: '#b48ead',
      function: '#88c0d0',
      type: '#8fbcbb',
      variable: '#d8dee9',
      regexp: '#ebcb8b',
      tag: '#81a1c1',
      attribute: '#8fbcbb',
      heading: '#88c0d0',
      invalid: '#bf616a',
    },
  },
};

export const isThemeId = (value: string | null): value is ThemeId => value !== null && Object.hasOwn(EDITOR_THEMES, value);
