import { ensureSyntaxTree, type LanguageSupport } from '@codemirror/language';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  editorBasics,
  formatTable,
  insertElement,
  markdownLists,
  markdownPreview,
  markdownTables,
  nextCell,
  nextRow,
  splitCells,
} from '../src/index.js';
import { loadMarkdown } from '../src/extensions/markdown/language.js';

let markdown: LanguageSupport;

beforeAll(async () => {
  // jsdom has no layout; CodeMirror only needs these to exist.
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () => Object.assign([] as DOMRect[], { item: () => null });
  markdown = await loadMarkdown();
});

const views: EditorView[] = [];
afterEach(() => {
  while (views.length) views.pop()?.destroy();
});

/** An editor on `doc`, the cursor at the `|` written as `¦` (or the end). */
function open(doc: string, options: { preview?: boolean; readOnly?: boolean; extensions?: Extension } = {}): EditorView {
  const cursor = doc.includes('¦') ? doc.indexOf('¦') : doc.replace(/¦/g, '').length;
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: doc.replace('¦', ''),
      selection: EditorSelection.cursor(cursor),
      extensions: [
        editorBasics,
        options.extensions ?? markdown,
        markdownTables,
        markdownLists,
        markdownPreview(options.preview ?? false),
        EditorState.readOnly.of(options.readOnly ?? false),
      ],
    }),
  });
  settle(view);
  views.push(view);
  return view;
}

function settle(view: EditorView): void {
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  view.dispatch({});
}

function press(view: EditorView, key: string, shiftKey = false): void {
  runScopeHandlers(view, new KeyboardEvent('keydown', { key, shiftKey, cancelable: true }), 'editor');
  settle(view);
}

/** The note with `¦` where the cursor is. */
const withCursor = (view: EditorView): string => {
  const text = view.state.doc.toString();
  const { head } = view.state.selection.main;
  return `${text.slice(0, head)}¦${text.slice(head)}`;
};

const messy = '|a|bb|\n|-|:-:|\n|1|2|';
const aligned = '| a   | bb  |\n| --- | :-: |\n| 1   |  2  |';

describe('reading and writing tables', () => {
  it('splits cells at unescaped pipes, with or without outer pipes', () => {
    expect(splitCells('| a | b \\| c |', 0).map((c) => c.text)).toEqual(['a', 'b \\| c']);
    expect(splitCells('a | b', 0).map((c) => c.text)).toEqual(['a', 'b']);
    expect(splitCells('| | x |', 10)).toEqual([
      { text: '', from: 12, to: 12 },
      { text: 'x', from: 14, to: 15 },
    ]);
  });

  it('pads columns to their widest cell, keeps alignments and escapes, and counts an emoji as one', () => {
    const { text } = formatTable('', [['Name', 'n'], ['a \\| b', '10'], ['👩‍💻', '2']], ['left', 'right']);
    expect(text).toBe('| Name   |   n |\n| :----- | --: |\n| a \\| b |  10 |\n| 👩‍💻      |   2 |');
  });
});

describe('moving through a table', () => {
  it('aligns the table and goes to the next and previous cell with Tab and Shift+Tab', () => {
    const view = open(`${messy.replace('|a|', '|a¦|')}\n\nafter`);
    press(view, 'Tab');
    expect(withCursor(view)).toBe(`${aligned.replace('bb ', 'bb¦ ')}\n\nafter`);
    press(view, 'Tab');
    expect(withCursor(view)).toBe(`${aligned.replace('1 ', '1¦ ')}\n\nafter`);
    press(view, 'Tab', true);
    press(view, 'Tab', true);
    expect(withCursor(view)).toBe(`${aligned.replace('a ', 'a¦ ')}\n\nafter`);
  });

  it('adds a row after the last cell with Tab, and Enter goes down a row', () => {
    const view = open(aligned.replace(' 2 ', ' 2¦ '));
    press(view, 'Tab');
    expect(withCursor(view)).toBe(`${aligned}\n| ¦    |     |`);
    const down = open(aligned.replace('bb ', 'bb¦ '));
    press(down, 'Enter');
    expect(withCursor(down)).toBe(aligned.replace(' 2 ', ' 2¦ '));
  });

  it('leaves the table on Enter in an empty last row, removing that row', () => {
    const view = open(`${aligned}\n| ¦    |     |`);
    press(view, 'Enter');
    expect(withCursor(view)).toBe(`${aligned}\n\n¦`);
  });

  it('keeps Tab and Enter as they were outside tables and in other notes', () => {
    const view = open('text¦');
    press(view, 'Enter');
    expect(view.state.doc.toString()).toBe('text\n');
    const plain = open(`${messy}¦`, { extensions: [] });
    press(plain, 'Enter');
    expect(plain.state.doc.toString()).toBe(`${messy}\n`);
  });
});

describe('table commands', () => {
  it('adds and removes rows and columns at the cursor, keeping a header and one column', () => {
    const view = open(aligned.replace('bb ', 'bb¦ '));
    addRow(view);
    settle(view);
    expect(view.state.doc.toString()).toBe('| a   | bb  |\n| --- | :-: |\n|     |     |\n| 1   |  2  |');
    addColumn(view);
    settle(view);
    expect(view.state.doc.toString()).toBe('| a   | bb  |     |\n| --- | :-: | --- |\n|     |     |     |\n| 1   |  2  |     |');
    deleteColumn(view);
    deleteColumn(view);
    settle(view);
    expect(view.state.doc.toString()).toBe('| a   |\n| --- |\n|     |\n| 1   |');
    deleteColumn(view);
    expect(view.state.doc.toString()).toBe('| a   |\n| --- |\n|     |\n| 1   |');
    deleteRow(view);
    settle(view);
    expect(view.state.doc.toString()).toBe('| a   |\n| --- |\n| 1   |');
    view.dispatch({ selection: { anchor: 2 } });
    deleteRow(view);
    expect(view.state.doc.toString()).toBe('| a   |\n| --- |\n| 1   |');
  });

  it('changes nothing in read-only notes', () => {
    const view = open(aligned.replace('bb ', 'bb¦ '), { readOnly: true });
    expect(addRow(view)).toBe(false);
    expect(nextCell(view)).toBe(false);
    expect(nextRow(view)).toBe(false);
    expect(view.state.doc.toString()).toBe(aligned);
  });
});

describe('aligning when the cursor leaves', () => {
  it('aligns a table the cursor leaves, as one undoable step with the move', () => {
    const view = open(`${messy.replace('|1|', '|1¦|')}\n\nafter`);
    view.dispatch({ selection: { anchor: view.state.doc.length }, userEvent: 'select' });
    expect(view.state.doc.toString()).toBe(`${aligned}\n\nafter`);
  });

  it('never aligns on changes from another device', () => {
    const view = open(`${messy.replace('|1|', '|1¦|')}\n\nafter`);
    view.dispatch({ changes: { from: view.state.doc.length, insert: '!' } });
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.state.doc.toString()).toBe(`${messy}\n\nafter!`);
  });
});

describe('tables in preview', () => {
  const note = '| Name | **Bold** \\| x |\n| :-- | --: |\n| [docs](https://a.example) | `c` <b>h</b> |\n\nafter';
  const table = (view: EditorView): HTMLTableElement | null => view.contentDOM.querySelector('.cm-md-table table');

  it('shows a table away from the cursor, with alignments and inline formats, never HTML', () => {
    const view = open(note, { preview: true });
    const rendered = table(view);
    expect(Array.from(rendered?.querySelectorAll('th') ?? []).map((th) => th.textContent)).toEqual(['Name', 'Bold | x']);
    expect(rendered?.querySelector('th strong')?.textContent).toBe('Bold');
    expect(rendered?.querySelectorAll('th')[1]?.style.textAlign).toBe('right');
    const cells = rendered?.querySelectorAll('td');
    expect(cells?.[0]?.querySelector('.cm-link')?.textContent).toBe('docs');
    expect(cells?.[1]?.querySelector('code')?.textContent).toBe('c');
    expect(cells?.[1]?.textContent).toBe('c <b>h</b>');
    expect(rendered?.querySelector('b')).toBeNull();
  });

  it('shows the Markdown while the cursor is in it, and a click puts the cursor in that cell', () => {
    const view = open(note, { preview: true });
    const cell = table(view)?.querySelectorAll('td')[1];
    cell?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    settle(view);
    expect(table(view)).toBeNull();
    expect(withCursor(view).split('\n')[2]).toBe('| [docs](https://a.example) | `c` <b>h</b>¦ |');
  });

  it('goes into a shown table with the arrow keys from the lines next to it', () => {
    const view = open(`before\n${aligned}\nafter`.replace('before', 'before¦').replace('after', '\nafter'), { preview: true });
    expect(table(view)).not.toBeNull();
    press(view, 'ArrowDown');
    expect(withCursor(view)).toBe(`before\n| ¦a   | bb  |\n| --- | :-: |\n| 1   |  2  |\n\nafter`);
    view.dispatch({ selection: { anchor: view.state.doc.length - 'after'.length - 1 } });
    settle(view);
    press(view, 'ArrowUp');
    expect(withCursor(view).split('\n')[3]).toBe('| ¦1   |  2  |');
  });

  it('leaves a malformed table as text', () => {
    const view = open('| a | b |\n|---|\n| 1 | 2 |', { preview: true });
    expect(table(view)).toBeNull();
  });
});

describe('inserting a table', () => {
  const insert = (doc: string, item = 'table' as const): string => {
    const state = EditorState.create({ doc: doc.replace('¦', ''), extensions: markdown });
    const at = doc.indexOf('¦');
    const result = state.update(insertElement(state, item, at - 1, at)).state;
    const head = result.selection.main.head;
    return `${result.doc.toString().slice(0, head)}¦${result.doc.toString().slice(head)}`;
  };
  const empty = '|     |     |     |\n| --- | --- | --- |\n|     |     |     |\n|     |     |     |';

  it('puts a small table on lines of its own, the cursor in the first header cell', () => {
    expect(insert('/¦')).toBe(`| ¦${empty.slice(2)}`);
    expect(insert('Plan /¦')).toBe(`Plan\n\n| ¦${empty.slice(2)}`);
    expect(insert('/¦\nnext')).toBe(`| ¦${empty.slice(2)}\n\nnext`);
  });
});
