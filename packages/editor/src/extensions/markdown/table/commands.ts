import { EditorSelection, EditorState, Prec, type Extension, type StateCommand, type Transaction } from '@codemirror/state';
import { keymap, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { cellAt, cellTexts, columnAligns, formatTable, rewriteTable, tableAt, tableChange, type Align } from './model.js';

interface Edited {
  readonly rows: string[][];
  readonly aligns: Align[];
  /** The cell the cursor goes to; null leaves the table for a new line below it. */
  readonly target: { row: number; column: number } | null;
}

type TableEdit = (rows: string[][], aligns: Align[], at: { row: number; column: number }) => Edited | null;

/** A command that rewrites the table at the cursor (aligned) as one undoable edit. */
function tableCommand(edit: TableEdit): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false;
    const { head } = state.selection.main;
    const table = tableAt(state, head);
    if (!table) return false;
    const rows = cellTexts(table);
    const result = edit(rows, columnAligns(table, rows[0]?.length ?? 1), cellAt(state, table, head));
    if (!result) return true;
    if (result.target) {
      dispatch(state.update(rewriteTable(state, table, result.rows, result.aligns, result.target)));
      return true;
    }
    // Leaving: a new line below the table, after a blank line, or text there would join the table.
    const change = tableChange(state, table, formatTable(table.prefix, result.rows, result.aligns).text);
    const exit = { from: table.to, insert: `\n\n${table.prefix.replace(/[^\s>]/g, ' ')}` };
    const changes = state.changes([change, exit]);
    dispatch(
      state.update({
        changes,
        selection: EditorSelection.cursor(changes.mapPos(table.to, 1)),
        userEvent: 'input.table',
        scrollIntoView: true,
      }),
    );
    return true;
  };
}

const emptyRow = (columns: number): string[] => Array.from({ length: columns }, () => '');

/** A copy of `items` with `count` items at `start` replaced by `added`. */
function spliced<T>(items: readonly T[], start: number, count: number, ...added: T[]): T[] {
  return [...items.slice(0, start), ...added, ...items.slice(start + count)];
}

/** Tab: the next cell, the first cell of the next row after the last column, a new row after the last cell. */
export const nextCell = tableCommand((rows, aligns, { row, column }) => {
  if (column + 1 < aligns.length) return { rows, aligns, target: { row, column: column + 1 } };
  if (row + 1 < rows.length) return { rows, aligns, target: { row: row + 1, column: 0 } };
  return { rows: [...rows, emptyRow(aligns.length)], aligns, target: { row: rows.length, column: 0 } };
});

/** Shift+Tab: the previous cell; it stays in the first cell. */
export const previousCell = tableCommand((rows, aligns, { row, column }) => {
  if (column > 0) return { rows, aligns, target: { row, column: column - 1 } };
  if (row > 0) return { rows, aligns, target: { row: row - 1, column: aligns.length - 1 } };
  return { rows, aligns, target: { row, column } };
});

/**
 * Enter: the same column one row down, adding a row after the last. On an empty last row it
 * removes that row and leaves the table, as Enter on an empty list item ends the list.
 */
export const nextRow = tableCommand((rows, aligns, { row, column }) => {
  if (row + 1 < rows.length) return { rows, aligns, target: { row: row + 1, column } };
  if (row > 0 && rows[row]?.every((cell) => cell === '')) return { rows: rows.slice(0, -1), aligns, target: null };
  return { rows: [...rows, emptyRow(aligns.length)], aligns, target: { row: rows.length, column } };
});

/** A row below the cursor's (the first body row when it is in the header). */
export const addRow = tableCommand((rows, aligns, { row, column }) => ({
  rows: spliced(rows, row + 1, 0, emptyRow(aligns.length)),
  aligns,
  target: { row: row + 1, column },
}));

/** A column right of the cursor's. */
export const addColumn = tableCommand((rows, aligns, { row, column }) => ({
  rows: rows.map((cells) => spliced(cells, column + 1, 0, '')),
  aligns: spliced(aligns, column + 1, 0, 'none'),
  target: { row, column: column + 1 },
}));

/** Deletes the cursor's row; the header row stays, it is what makes a table. */
export const deleteRow = tableCommand((rows, aligns, { row, column }) => {
  if (row === 0) return null;
  const next = spliced(rows, row, 1);
  return { rows: next, aligns, target: { row: Math.min(row, next.length - 1), column } };
});

/** Deletes the cursor's column; the last one stays. */
export const deleteColumn = tableCommand((rows, aligns, { row, column }) => {
  if (aligns.length <= 1) return null;
  return {
    rows: rows.map((cells) => spliced(cells, column, 1)),
    aligns: spliced(aligns, column, 1),
    target: { row, column: Math.min(column, aligns.length - 2) },
  };
});

/**
 * When the cursor leaves a table (moving, clicking or typing elsewhere), the table is aligned in
 * the same transaction, so undo takes both back. Remote changes never move the cursor, so they
 * never align anything, and a change inside the table is left alone.
 */
const alignOnLeave = EditorState.transactionFilter.of((tr: Transaction) => {
  const { startState } = tr;
  if (!tr.selection || startState.readOnly || tr.isUserEvent('input.table')) return tr;
  if (!(tr.isUserEvent('select') || tr.isUserEvent('input') || tr.isUserEvent('delete'))) return tr;
  const table = tableAt(startState, startState.selection.main.head);
  if (!table || tr.changes.touchesRange(table.from, table.to)) return tr;
  const head = tr.newSelection.main.head;
  if (head >= tr.changes.mapPos(table.from, -1) && head <= tr.changes.mapPos(table.to, 1)) return tr;
  const rows = cellTexts(table);
  const text = formatTable(table.prefix, rows, columnAligns(table, rows[0]?.length ?? 1)).text;
  const change = tableChange(startState, table, text);
  if (change.from === change.to && change.insert === '') return tr;
  const mapped = { from: tr.changes.mapPos(change.from, -1), to: tr.changes.mapPos(change.to, 1), insert: change.insert };
  return [tr, { changes: mapped, sequential: true }];
});

/** Reports whether the cursor is in a table, for the toolbar's table buttons. */
export function tableListener(onChange: (inTable: boolean) => void): Extension {
  return ViewPlugin.define((view) => {
    let current = tableAt(view.state, view.state.selection.main.head) !== null;
    onChange(current);
    return {
      update(update: ViewUpdate) {
        if (!update.selectionSet && !update.docChanged) return;
        const next = tableAt(update.state, update.state.selection.main.head) !== null;
        if (next === current) return;
        current = next;
        onChange(next);
      },
    };
  });
}

/**
 * Table editing in Markdown notes, with or without preview: Tab and Shift+Tab move between
 * cells, Enter moves down a row, and each move aligns the table, as leaving it does.
 */
export const markdownTables: Extension = [
  Prec.high(
    keymap.of([
      { key: 'Tab', run: nextCell, shift: previousCell },
      { key: 'Enter', run: nextRow },
    ]),
  ),
  alignOnLeave,
];

