import { defaultKeymap } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import {
  crosshairCursor,
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  scrollPastEnd,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { indentation } from './indentation.js';
import { EDITOR_THEMES, type SyntaxPalette, type ThemeId } from './themes.js';

function highlightStyle(c: SyntaxPalette): HighlightStyle {
  return HighlightStyle.define([
    { tag: [tags.keyword, tags.modifier, tags.definitionKeyword, tags.bool, tags.null, tags.atom, tags.self], color: c.keyword },
    { tag: [tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: c.control },
    { tag: [tags.string, tags.special(tags.string), tags.character, tags.attributeValue], color: c.string },
    { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: c.comment, fontStyle: 'italic' },
    { tag: [tags.number, tags.integer, tags.float, tags.unit], color: c.number },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName], color: c.function },
    { tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.typeName)], color: c.type },
    { tag: [tags.variableName, tags.propertyName, tags.labelName], color: c.variable },
    { tag: [tags.regexp, tags.escape], color: c.regexp },
    { tag: [tags.tagName, tags.angleBracket], color: c.tag },
    { tag: tags.attributeName, color: c.attribute },
    { tag: tags.heading, color: c.heading, fontWeight: 'bold' },
    { tag: tags.strong, fontWeight: 'bold' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: [tags.link, tags.url], textDecoration: 'underline' },
    { tag: [tags.meta, tags.processingInstruction, tags.annotation], color: c.control },
    { tag: [tags.inserted], color: c.number },
    { tag: [tags.deleted, tags.invalid], color: c.invalid },
  ]);
}

// Each theme's highlighting is defined once, on first use: every definition mints new CSS classes.
const highlighting = new Map<ThemeId, Extension>();
function highlightingFor(id: ThemeId): Extension {
  let extension = highlighting.get(id);
  if (!extension) {
    extension = syntaxHighlighting(highlightStyle(EDITOR_THEMES[id].syntax));
    highlighting.set(id, extension);
  }
  return extension;
}

/** Left padding of every line; wrapped rows of indented lines build on it (see `wordWrap`). */
export const LINE_PADDING_LEFT = '8px';

// The app registers "JetBrains Mono Variable" and "Plus Jakarta Sans Variable" (Fontsource names).
const FONT_STACK =
  '"JetBrains Mono Variable", "JetBrains Mono", "Cascadia Code", "Fira Code", Menlo, Consolas, "DejaVu Sans Mono", monospace';
const UI_FONT_STACK = '"Plus Jakarta Sans Variable", system-ui, -apple-system, "Segoe UI", sans-serif';

/**
 * Scoped CodeMirror theme (no global CSS): one of `EDITOR_THEMES`' colors and syntax colors,
 * monospace font and line padding. Narrow screens pass 16 px: iOS zooms into any focused text
 * smaller than that.
 */
export function editorTheme(id: ThemeId, fontSizePx = 14): Extension {
  const { palette: p, scheme } = EDITOR_THEMES[id];
  return [highlightingFor(id), EditorView.theme(
    {
      '&': { height: '100%', color: p.foreground, backgroundColor: p.background, fontSize: `${fontSizePx}px` },
      '&.cm-focused': { outline: 'none' },
      // Ligatures off: `->` and `!=` stay the characters that were typed.
      '.cm-scroller': { fontFamily: FONT_STACK, lineHeight: '1.6', fontVariantLigatures: 'none' },
      '.cm-content': { padding: '6px 0', caretColor: p.cursor },
      '.cm-line': { padding: `0 12px 0 ${LINE_PADDING_LEFT}` },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: p.cursor },
      '.cm-gutters': { backgroundColor: p.gutterBackground, color: p.gutterForeground, border: 'none' },
      '.cm-activeLine': { backgroundColor: p.activeLine },
      '.cm-activeLineGutter': { backgroundColor: p.activeLine },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
        backgroundColor: p.selection,
      },
      '.cm-link': { color: p.link, textDecoration: 'underline' },
      // Markdown live preview (see `markdownPreview`).
      '.cm-md-h1': { fontSize: '1.6em' },
      '.cm-md-h2': { fontSize: '1.4em' },
      '.cm-md-h3': { fontSize: '1.2em' },
      '.cm-md-h4': { fontSize: '1.1em' },
      '.cm-line.cm-md-quote': { borderLeft: `3px solid ${p.tooltipBorder}`, paddingLeft: '10px', color: p.gutterForeground },
      '.cm-md-codeblock': { backgroundColor: p.gutterBackground },
      '.cm-md-code': { backgroundColor: p.gutterBackground, borderRadius: '3px' },
      '.cm-md-bullet': { color: p.gutterForeground },
      '.cm-md-hr': {
        backgroundImage: `linear-gradient(${p.tooltipBorder}, ${p.tooltipBorder})`,
        backgroundSize: '100% 1px',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      },
      '.cm-md-image': { color: p.gutterForeground, fontStyle: 'italic' },
      '.cm-md-task': {
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        width: '1.05em',
        height: '1.05em',
        verticalAlign: '-0.15em',
        border: `1.5px solid ${p.gutterForeground}`,
        borderRadius: '3px',
        color: p.background,
        fontFamily: UI_FONT_STACK,
        fontSize: '0.9em',
        lineHeight: '1',
        cursor: 'pointer',
      },
      // A larger invisible hit area, 40 px on narrow (touch) screens, without moving any text.
      '.cm-md-task::before': { content: '""', position: 'absolute', inset: fontSizePx >= 16 ? '-12px' : '-4px' },
      '.cm-md-task[aria-checked="true"]': { backgroundColor: p.link, borderColor: p.link },
      '.cm-md-task[aria-disabled="true"]': { cursor: 'default', opacity: '0.6' },
      '.cm-md-done': { color: p.gutterForeground, textDecoration: 'line-through' },
      // Tables in preview, lined up with the text around them; wide ones scroll sideways.
      '.cm-md-table': { overflowX: 'auto', padding: `4px 12px 4px ${LINE_PADDING_LEFT}`, cursor: 'text' },
      '.cm-md-table table': { borderCollapse: 'collapse' },
      '.cm-md-table th, .cm-md-table td': { border: `1px solid ${p.tooltipBorder}`, padding: '2px 10px', verticalAlign: 'top' },
      '.cm-md-table th': { backgroundColor: p.gutterBackground, fontWeight: '700' },
      '.cm-md-table code': { backgroundColor: p.gutterBackground, borderRadius: '3px' },
      // The `/` insert menu.
      '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: UI_FONT_STACK, maxHeight: '24em' },
      '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '4px 10px',
        minHeight: fontSizePx >= 16 ? '40px' : '0',
        boxSizing: 'border-box',
      },
      '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: p.selection, color: p.foreground },
      '.cm-completionLabel': { flex: '1' },
      '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '600' },
      '.cm-completionDetail': { marginLeft: '0', fontStyle: 'normal', fontFamily: FONT_STACK, color: p.gutterForeground },
      '.cm-tooltip': {
        backgroundColor: p.tooltipBackground,
        color: p.foreground,
        border: `1px solid ${p.tooltipBorder}`,
        borderRadius: '8px',
        fontFamily: UI_FONT_STACK,
        fontSize: '12px',
      },
      '.cm-link-hint': { padding: '3px 8px' },
      '.cm-searchMatch': { backgroundColor: p.searchMatch },
      '.cm-searchMatch-selected, .cm-searchMatch-selected .cm-searchMatch': { backgroundColor: p.searchMatchSelected },
      '.cm-panels': { backgroundColor: p.tooltipBackground, color: p.foreground, fontFamily: UI_FONT_STACK, fontSize: '12px' },
      '.cm-panels-top': { borderBottom: `1px solid ${p.tooltipBorder}` },
      '.cm-panel.cm-search': { padding: '6px 32px 6px 8px' },
      // At least 16 px on narrow screens, like the text: iOS zooms into smaller focused fields.
      '.cm-textfield': {
        backgroundColor: p.background,
        color: p.foreground,
        border: `1px solid ${p.tooltipBorder}`,
        borderRadius: '4px',
        fontFamily: FONT_STACK,
        fontSize: fontSizePx >= 16 ? '16px' : '12px',
      },
      '.cm-textfield:focus': { outline: `1px solid ${p.link}`, outlineOffset: '-1px' },
      '.cm-button': {
        backgroundImage: 'none',
        backgroundColor: p.background,
        color: p.foreground,
        border: `1px solid ${p.tooltipBorder}`,
        borderRadius: '4px',
        fontFamily: 'inherit',
        cursor: 'pointer',
      },
      '.cm-panel.cm-search [name=close]': { color: p.gutterForeground, fontSize: '18px', cursor: 'pointer' },
      '.cm-link-open': {
        minHeight: '40px',
        padding: '0 14px',
        border: 'none',
        background: 'transparent',
        color: p.link,
        font: 'inherit',
        fontSize: '15px',
        cursor: 'pointer',
      },
    },
    { dark: scheme === 'dark' },
  )];
}

/**
 * Editing basics. CodeMirror already renders only the lines in the viewport, so multi-megabyte
 * scratchpads stay cheap. Syntax colors come with the theme, languages with `noteLanguage`.
 * Tab indents (before the default keymap, so it wins). Alt+drag (⌥+drag on macOS) selects a
 * column, one cursor per line, so the same position on every line is edited at once.
 */
export const editorBasics: Extension = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  EditorState.allowMultipleSelections.of(true),
  drawSelection(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  scrollPastEnd(),
  indentation,
  keymap.of(defaultKeymap),
];
