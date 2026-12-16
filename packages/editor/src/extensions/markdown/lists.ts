import { indentLess, indentMore } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { Prec, type EditorState, type Extension, type StateCommand, type TransactionSpec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { isMarkdown } from './language.js';

/** A `[ ]` or `[x]` task box: `from` is its `[`. */
export interface TaskBox {
  readonly from: number;
  readonly checked: boolean;
}

/** The task boxes that start on the lines `from`–`to` touch, from the Markdown syntax tree. */
export function taskBoxes(state: EditorState, from: number, to: number): TaskBox[] {
  if (!isMarkdown(state)) return [];
  const start = state.doc.lineAt(from).from;
  const end = state.doc.lineAt(to).to;
  const boxes: TaskBox[] = [];
  syntaxTree(state).iterate({
    from: start,
    to: end,
    enter(node) {
      if (node.name !== 'TaskMarker' || node.from < start || node.from > end) return;
      boxes.push({ from: node.from, checked: state.sliceDoc(node.from + 1, node.from + 2).toLowerCase() === 'x' });
    },
  });
  return boxes;
}

/**
 * Ticks or unticks boxes by rewriting only the character between the brackets, as one undoable
 * edit, so edits elsewhere in the note merge as usual.
 */
export function toggleTasks(state: EditorState, boxes: readonly TaskBox[]): TransactionSpec {
  return {
    changes: boxes.map((box) => ({ from: box.from + 1, to: box.from + 2, insert: box.checked ? ' ' : 'x' })),
    userEvent: 'input.toggle',
  };
}

/** Mod+Enter: toggles the boxes of the items at the cursors; elsewhere the key keeps its usual meaning. */
export const toggleTaskAtCursor: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false;
  const boxes = state.selection.ranges.flatMap((range) => taskBoxes(state, range.from, range.to));
  if (boxes.length === 0) return false;
  // Two cursors on one line must not toggle its box twice.
  const unique = boxes.filter((box, index) => boxes.findIndex((other) => other.from === box.from) === index);
  dispatch(state.update(toggleTasks(state, unique)));
  return true;
};

/** Whether every line a cursor or selection touches is a list item of a Markdown note. */
function inListItems(state: EditorState): boolean {
  if (!isMarkdown(state)) return false;
  const tree = syntaxTree(state);
  return state.selection.ranges.every((range) => {
    for (let pos = range.from; pos <= range.to; ) {
      const line = state.doc.lineAt(pos);
      const text = line.text.trimStart();
      const markAt = line.from + line.text.length - text.length;
      if (tree.resolveInner(markAt, 1).name !== 'ListMark') return false;
      pos = line.to + 1;
    }
    return true;
  });
}

/**
 * Tab and Shift+Tab move a whole list item in or out a level, wherever the cursor is in it, so
 * it nests under the item above. Other lines keep the note's usual Tab.
 */
const indentItem: StateCommand = (target) => inListItems(target.state) && indentMore(target);
const outdentItem: StateCommand = (target) => inListItems(target.state) && indentLess(target);

/**
 * List editing in Markdown notes, with or without preview. Enter continuing a list (a bullet,
 * the next number or a new unchecked box) and ending it on an empty item comes with the Markdown
 * language itself; this adds indenting items and toggling boxes.
 */
export const markdownLists: Extension = Prec.high(
  keymap.of([
    { key: 'Mod-Enter', run: toggleTaskAtCursor },
    { key: 'Tab', run: indentItem, shift: outdentItem },
  ]),
);
