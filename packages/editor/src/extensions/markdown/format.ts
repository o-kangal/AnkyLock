import { syntaxTree } from '@codemirror/language';
import { EditorSelection, Prec, type ChangeSpec, type EditorState, type Extension, type SelectionRange, type StateCommand } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { isOpenableUrl } from '../links.js';
import { isMarkdown } from './language.js';

/** Inline formats that wrap the selection in a pair of marks. */
export type InlineFormat = 'bold' | 'italic' | 'strikethrough' | 'code';

const FORMATS: Record<InlineFormat, { readonly mark: string; readonly node: string; readonly markNode: string }> = {
  bold: { mark: '**', node: 'StrongEmphasis', markNode: 'EmphasisMark' },
  italic: { mark: '*', node: 'Emphasis', markNode: 'EmphasisMark' },
  strikethrough: { mark: '~~', node: 'Strikethrough', markNode: 'StrikethroughMark' },
  code: { mark: '`', node: 'InlineCode', markNode: 'CodeMark' },
};

/** The innermost node named `name` around `range`, from the syntax tree. */
function enclosing(state: EditorState, range: SelectionRange, name: string): SyntaxNode | null {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(range.from, 1); node; node = node.parent) {
    if (node.name === name && node.from <= range.from && node.to >= range.to) return node;
  }
  return null;
}

/** Leading and trailing spaces stay outside the marks: `** bold**` is not bold in Markdown. */
function trimmed(state: EditorState, range: SelectionRange): { from: number; to: number } {
  let { from, to } = range;
  while (from < to && /\s/.test(state.sliceDoc(from, from + 1))) from++;
  while (to > from && /\s/.test(state.sliceDoc(to - 1, to))) to--;
  return { from, to };
}

/**
 * Wraps each selection in the format's marks, or unwraps it when it already sits in that format
 * (found in the syntax tree, so `**` is never mistaken for two `*`). An empty selection gets an
 * empty pair with the cursor between. One undoable edit for all cursors.
 */
export function toggleFormat(format: InlineFormat): StateCommand {
  const { mark, node: nodeName, markNode } = FORMATS[format];
  return ({ state, dispatch }) => {
    if (state.readOnly || !isMarkdown(state)) return false;
    const tr = state.changeByRange((range) => {
      const inside = enclosing(state, range, nodeName);
      const marks = inside?.getChildren(markNode) ?? [];
      const open = marks[0];
      const close = marks[marks.length - 1];
      if (inside && open && close && open !== close) {
        const changes: ChangeSpec[] = [
          { from: open.from, to: open.to },
          { from: close.from, to: close.to },
        ];
        const removed = open.to - open.from;
        const map = (pos: number): number => (pos <= open.from ? pos : pos >= close.to ? pos - removed * 2 : Math.max(open.from, pos - removed));
        return { changes, range: EditorSelection.range(map(range.anchor), map(range.head)) };
      }
      const { from, to } = trimmed(state, range);
      return {
        changes: [
          { from, insert: mark },
          { from: to, insert: mark },
        ],
        range: EditorSelection.range(from + mark.length, to + mark.length),
      };
    });
    dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input.format' }));
    return true;
  };
}

/**
 * Makes each selection a link: `[text](https://)` with the address selected for typing, or, for
 * a selected web address, `[](address)` with the cursor in the brackets. In a link it turns it
 * back into its text.
 */
export const toggleLink: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly || !isMarkdown(state)) return false;
  const tr = state.changeByRange((range) => {
    const link = enclosing(state, range, 'Link');
    const marks = link?.getChildren('LinkMark') ?? [];
    const open = marks[0];
    const close = marks[1];
    if (link && open && close) {
      const text = state.sliceDoc(open.to, close.from);
      return { changes: { from: link.from, to: link.to, insert: text }, range: EditorSelection.range(link.from, link.from + text.length) };
    }
    const { from, to } = trimmed(state, range);
    const selected = state.sliceDoc(from, to);
    if (selected !== '' && isOpenableUrl(selected)) {
      return { changes: { from, to, insert: `[](${selected})` }, range: EditorSelection.cursor(from + 1) };
    }
    const insert = `[${selected}](https://)`;
    const address = from + selected.length + 3;
    return {
      changes: { from, to, insert },
      range: selected === '' ? EditorSelection.cursor(from + 1) : EditorSelection.range(address, address + 'https://'.length),
    };
  });
  dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input.format' }));
  return true;
};

/**
 * Formatting keys of Markdown notes. In other notes they keep CodeMirror's meaning (Mod+I selects
 * the enclosing syntax there).
 */
export const markdownFormatting: Extension = Prec.high(
  keymap.of([
    { key: 'Mod-b', run: toggleFormat('bold') },
    { key: 'Mod-i', run: toggleFormat('italic') },
    { key: 'Mod-Shift-x', run: toggleFormat('strikethrough') },
    { key: 'Mod-e', run: toggleFormat('code') },
    { key: 'Mod-k', run: toggleLink },
  ]),
);
