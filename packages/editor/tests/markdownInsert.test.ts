import { acceptCompletion, closeCompletion, completionStatus, currentCompletions, startCompletion } from '@codemirror/autocomplete';
import { ensureSyntaxTree, type LanguageSupport } from '@codemirror/language';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { editorBasics, insertElement, markdownFormatting, markdownInsertMenu, runMarkdownAction, type InsertItem } from '../src/index.js';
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

function open(doc: string, anchor: number, head = anchor, options: { extensions?: Extension; readOnly?: boolean } = {}): EditorView {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: EditorSelection.range(anchor, head),
      extensions: [
        editorBasics,
        options.extensions ?? markdown,
        markdownFormatting,
        markdownInsertMenu(),
        EditorState.readOnly.of(options.readOnly ?? false),
      ],
    }),
  });
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  views.push(view);
  return view;
}

function press(view: EditorView, key: string, modifiers: { ctrlKey?: boolean; shiftKey?: boolean } = {}): boolean {
  return runScopeHandlers(view, new KeyboardEvent('keydown', { key, ...modifiers, cancelable: true }), 'editor');
}

const text = (view: EditorView): string => view.state.doc.toString();
const selected = (view: EditorView): string => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
/** The note with `|` where the cursor is. */
const withCursor = (view: EditorView): string => {
  const { head } = view.state.selection.main;
  return `${text(view).slice(0, head)}|${text(view).slice(head)}`;
};

/** `insertElement` for the text before and after the cursor, `/query` included in `before`. */
function insert(before: string, after: string, item: InsertItem, query = ''): string {
  const doc = before + after;
  const state = EditorState.create({ doc, extensions: markdown });
  const to = before.length;
  const result = state.update(insertElement(state, item, to - query.length, to)).state;
  const head = result.selection.main.head;
  return `${result.doc.toString().slice(0, head)}|${result.doc.toString().slice(head)}`;
}

describe('formatting shortcuts', () => {
  it('wraps the selection, leaving spaces at its edges outside the marks', () => {
    const view = open('a word here', 1, 7);
    press(view, 'b', { ctrlKey: true });
    expect(text(view)).toBe('a **word** here');
    expect(selected(view)).toBe('word');
  });

  it('unwraps a selection that is already in that format, without mixing up * and **', () => {
    const view = open('a **bold** b', 4, 8);
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    press(view, 'i', { ctrlKey: true });
    expect(text(view)).toBe('a ***bold*** b');
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    press(view, 'b', { ctrlKey: true });
    expect(text(view)).toBe('a *bold* b');
    expect(selected(view)).toBe('bold');
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    press(view, 'i', { ctrlKey: true });
    expect(text(view)).toBe('a bold b');
  });

  it('offers strikethrough, inline code and an empty pair at a cursor', () => {
    const view = open('x', 1);
    press(view, 'x', { ctrlKey: true, shiftKey: true });
    expect(withCursor(view)).toBe('x~~|~~');
    const code = open('run npm test now', 4, 12);
    press(code, 'e', { ctrlKey: true });
    expect(text(code)).toBe('run `npm test` now');
  });

  it('makes links: the address selected for typing, a selected address goes in the brackets', () => {
    const view = open('see docs', 4, 8);
    press(view, 'k', { ctrlKey: true });
    expect(text(view)).toBe('see [docs](https://)');
    expect(selected(view)).toBe('https://');
    const address = open('https://ankylock.com', 0, 20);
    press(address, 'k', { ctrlKey: true });
    expect(withCursor(address)).toBe('[|](https://ankylock.com)');
    const unlink = open('[docs](https://a.example) x', 2);
    press(unlink, 'k', { ctrlKey: true });
    expect(text(unlink)).toBe('docs x');
  });

  it('keeps CodeMirror meanings in other notes and changes nothing in read-only ones', () => {
    const plain = open('a word', 2, 6, { extensions: [] });
    expect(press(plain, 'b', { ctrlKey: true })).toBe(false);
    expect(text(plain)).toBe('a word');
    const trashed = open('a word', 2, 6, { readOnly: true });
    press(trashed, 'b', { ctrlKey: true });
    expect(text(trashed)).toBe('a word');
  });
});

describe('inserting elements', () => {
  it('puts line marks at the start of the line, replacing a mark already there', () => {
    expect(insert('/', '', 'todo', '/')).toBe('- [ ] |');
    expect(insert('  /', '', 'bullet', '/')).toBe('  - |');
    expect(insert('Plan /h', ' for May', 'heading2', '/h')).toBe('## Plan | for May');
    expect(insert('- [x] done /', '', 'heading1', '/')).toBe('# done |');
    expect(insert('12. step', '', 'quote')).toBe('> step|');
  });

  it('puts blocks on lines of their own, with a blank line above a divider under text', () => {
    expect(insert('/', '', 'code', '/')).toBe('```\n|\n```');
    expect(insert('see this /', '', 'code', '/')).toBe('see this\n```\n|\n```');
    expect(insert('para\n/', '', 'divider', '/')).toBe('para\n\n---\n|');
    expect(insert('/', '', 'divider', '/')).toBe('---\n|');
  });

  it('inserts a link where the cursor is', () => {
    expect(insert('read /', ' later', 'link', '/')).toBe('read [|](https://) later');
  });

  it('runs toolbar actions on the selection as one edit, and gives focus back', () => {
    const view = open('task\nnote', 2);
    runMarkdownAction(view, 'todo');
    expect(text(view)).toBe('- [ ] task\nnote');
    runMarkdownAction(view, 'bold');
    expect(withCursor(view)).toBe('- [ ] ta**|**sk\nnote');
    expect(view.hasFocus).toBe(true);
  });
});

describe('the / menu', () => {
  /** Types `text` at the cursor the way the keyboard does, so the menu sees it. */
  function type(view: EditorView, text: string): void {
    for (const char of text) {
      const { head } = view.state.selection.main;
      view.dispatch({ changes: { from: head, insert: char }, selection: { anchor: head + 1 }, userEvent: 'input.type' });
    }
  }
  const labels = (view: EditorView): string[] => currentCompletions(view.state).map((c) => c.label);

  it('opens at the start of a line or after a space, filters as you type and inserts the choice', async () => {
    const view = open('', 0);
    type(view, '/');
    startCompletion(view);
    await expect.poll(() => completionStatus(view.state)).toBe('active');
    expect(labels(view)).toEqual(['To-do', 'Bullet list', 'Numbered list', 'Heading 1', 'Heading 2', 'Heading 3', 'Table', 'Code block', 'Quote', 'Divider', 'Link']);
    type(view, 'quo');
    await expect.poll(() => labels(view)).toEqual(['Quote']);
    // The menu ignores a choice in its first moments, so a keypress meant for the text never picks one.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(acceptCompletion(view)).toBe(true);
    expect(withCursor(view)).toBe('> |');
  });

  it('leaves the / and the typed text when closed with Escape', async () => {
    const view = open('a ', 2);
    type(view, '/he');
    startCompletion(view);
    await expect.poll(() => completionStatus(view.state)).toBe('active');
    closeCompletion(view);
    expect(text(view)).toBe('a /he');
    expect(completionStatus(view.state)).toBeNull();
  });

  it('never opens inside a word, an address or code', async () => {
    for (const [doc, cursor] of [
      ['a/b', 3],
      ['https:/', 7],
      ['`x /`', 4],
      ['```\nls /', 8],
    ] as const) {
      const view = open(doc, cursor);
      ensureSyntaxTree(view.state, view.state.doc.length, 5000);
      startCompletion(view);
      await expect.poll(() => completionStatus(view.state)).toBeNull();
    }
  });
});
