import { syntaxTree } from '@codemirror/language';
import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isMarkdown } from '../language.js';

export type Align = 'none' | 'left' | 'center' | 'right';

/** One cell of a table line, with its text's position in the note. */
export interface Cell {
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

/** A GFM table as the syntax tree found it: header, delimiter and body lines, and their cells. */
export interface Table {
  readonly from: number;
  readonly to: number;
  /** What precedes the table on each of its lines: indentation in a list, `> ` in a quote. */
  readonly prefix: string;
  /** The header row, then the body rows; the delimiter line is not a row. */
  readonly rows: readonly (readonly Cell[])[];
  readonly aligns: readonly Align[];
}

/**
 * Splits a table line into cells at every `|` that is not escaped (GFM splits inside inline code
 * too), dropping the outer pipes. `offset` is the line text's position in the note.
 */
export function splitCells(text: string, offset: number): Cell[] {
  const bounds: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '|') bounds.push(i);
  }
  const first = text.trimStart();
  const start = first.startsWith('|') ? (bounds.shift() ?? -1) : -1;
  const trimmedEnd = text.trimEnd().length;
  const last = bounds.at(-1);
  const end = last !== undefined && last === trimmedEnd - 1 ? (bounds.pop() ?? text.length) : text.length;
  const cells: Cell[] = [];
  let from = start + 1;
  for (const bound of [...bounds, end]) {
    const raw = text.slice(from, bound);
    const lead = raw.length - raw.trimStart().length;
    const content = raw.trim();
    cells.push({ text: content, from: offset + from + lead, to: offset + from + lead + content.length });
    from = bound + 1;
  }
  return cells;
}

function parseAlign(cell: string): Align {
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  return left && right ? 'center' : left ? 'left' : right ? 'right' : 'none';
}

/** The table around `pos` in a Markdown note, or null. */
export function tableAt(state: EditorState, pos: number): Table | null {
  if (!isMarkdown(state)) return null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'Table') return readTable(state, node);
  }
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === 'Table') return readTable(state, node);
  }
  return null;
}

/** Reads a `Table` node into cells; each line's cells come from its text, so empty cells count. */
export function readTable(state: EditorState, node: SyntaxNode): Table {
  const firstLine = state.doc.lineAt(node.from);
  const prefix = state.sliceDoc(firstLine.from, node.from);
  const rows: Cell[][] = [];
  let aligns: Align[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    const line = state.doc.lineAt(child.from);
    const cells = splitCells(state.sliceDoc(child.from, line.to), child.from);
    if (child.name === 'TableDelimiter') aligns = cells.map((cell) => parseAlign(cell.text));
    else if (child.name === 'TableHeader' || child.name === 'TableRow') rows.push(cells);
  }
  return { from: firstLine.from, to: state.doc.lineAt(node.to).to, prefix, rows, aligns };
}

/** The row (0 is the header) and column of the cell at `pos`; the delimiter line counts as the header. */
export function cellAt(state: EditorState, table: Table, pos: number): { row: number; column: number } {
  const lineNumber = state.doc.lineAt(pos).number - state.doc.lineAt(table.from).number;
  const row = Math.max(0, lineNumber <= 1 ? 0 : lineNumber - 1);
  const cells = table.rows[row] ?? [];
  let column = cells.findIndex((cell, index) => pos <= cell.to || index === cells.length - 1);
  if (column < 0) column = 0;
  return { row, column };
}

const graphemes = new Intl.Segmenter();
/** Characters as they show, so an emoji made of several code points pads as one. */
const width = (text: string): number => {
  let count = 0;
  for (const _ of graphemes.segment(text)) count++;
  return count;
};

function delimiter(align: Align, size: number): string {
  if (align === 'center') return `:${'-'.repeat(size - 2)}:`;
  if (align === 'left') return `:${'-'.repeat(size - 1)}`;
  if (align === 'right') return `${'-'.repeat(size - 1)}:`;
  return '-'.repeat(size);
}

/**
 * Writes rows back as an aligned table: every row as wide as the widest, each column padded to
 * its longest cell (at least 3, as the delimiter needs). Cell text is kept as it is, escapes too.
 * Returns the text and where each cell's text starts in it.
 */
export function formatTable(
  prefix: string,
  rows: readonly (readonly string[])[],
  aligns: readonly Align[],
): { text: string; cellStarts: number[][] } {
  const columns = Math.max(aligns.length, ...rows.map((row) => row.length), 1);
  const sizes = Array.from({ length: columns }, (_, c) => Math.max(3, ...rows.map((row) => width(row[c] ?? ''))));
  const lines: string[] = [];
  const cellStarts: number[][] = [];
  let offset = 0;
  const writeLine = (cells: readonly string[], pad: (text: string, c: number) => string): number[] => {
    const starts: number[] = [];
    let line = `${prefix}|`;
    for (let c = 0; c < columns; c++) {
      starts.push(offset + line.length + 1);
      line += ` ${pad(cells[c] ?? '', c)} |`;
    }
    lines.push(line);
    offset += line.length + 1;
    return starts;
  };
  const padCell = (text: string, c: number): string => {
    const missing = (sizes[c] ?? 3) - width(text);
    const align = aligns[c] ?? 'none';
    if (align === 'right') return ' '.repeat(missing) + text;
    if (align === 'center') return ' '.repeat(Math.floor(missing / 2)) + text + ' '.repeat(Math.ceil(missing / 2));
    return text + ' '.repeat(missing);
  };
  rows.forEach((row, index) => {
    cellStarts.push(writeLine(row, padCell));
    if (index === 0) writeLine([], (_text, c) => delimiter(aligns[c] ?? 'none', sizes[c] ?? 3));
  });
  return { text: lines.join('\n'), cellStarts };
}

/**
 * Replaces `table` with `rows` written out aligned and puts the cursor at the end of the text in
 * cell `target`. One undoable edit.
 */
export function rewriteTable(
  state: EditorState,
  table: Table,
  rows: readonly (readonly string[])[],
  aligns: readonly Align[],
  target: { row: number; column: number } | null,
): TransactionSpec {
  const { text, cellStarts } = formatTable(table.prefix, rows, aligns);
  const spec: TransactionSpec = { changes: tableChange(state, table, text), userEvent: 'input.table', scrollIntoView: true };
  if (!target) return spec;
  const cellStart = cellStarts[target.row]?.[target.column] ?? 0;
  const cellText = rows[target.row]?.[target.column] ?? '';
  const align = aligns[target.column] ?? 'none';
  // Padding before the text of right-aligned and centered cells.
  const size = Math.max(3, ...rows.map((row) => width(row[target.column] ?? '')));
  const lead = align === 'right' ? size - width(cellText) : align === 'center' ? Math.floor((size - width(cellText)) / 2) : 0;
  return { ...spec, selection: EditorSelection.cursor(table.from + cellStart + lead + cellText.length) };
}

/**
 * The change that turns `table` into `text`: only the part that differs, so edits elsewhere in
 * the table by another device merge as usual.
 */
export function tableChange(state: EditorState, table: Table, text: string): { from: number; to: number; insert: string } {
  const old = state.sliceDoc(table.from, table.to);
  let start = 0;
  while (start < old.length && start < text.length && old[start] === text[start]) start++;
  let end = 0;
  while (end < old.length - start && end < text.length - start && old[old.length - 1 - end] === text[text.length - 1 - end]) end++;
  return { from: table.from + start, to: table.to - end, insert: text.slice(start, text.length - end) };
}

/** Each column's alignment, one per column of `rows`. */
export const columnAligns = (table: Table, columns: number): Align[] =>
  Array.from({ length: columns }, (_, c) => table.aligns[c] ?? 'none');

/** The table's cell texts, every row as wide as the widest. */
export function cellTexts(table: Table): string[][] {
  const columns = Math.max(table.aligns.length, ...table.rows.map((row) => row.length), 1);
  return table.rows.map((row) => Array.from({ length: columns }, (_, c) => row[c]?.text ?? ''));
}
