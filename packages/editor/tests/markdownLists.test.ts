import { ensureSyntaxTree, type LanguageSupport } from '@codemirror/language';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { editorBasics, markdownLists, markdownPreview } from '../src/index.js';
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

function open(doc: string, cursor: number, options: { preview?: boolean; readOnly?: boolean; extensions?: Extension } = {}): EditorView {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(cursor),
      extensions: [
        editorBasics,
        options.extensions ?? markdown,
        markdownLists,
        markdownPreview(options.preview ?? false),
        EditorState.readOnly.of(options.readOnly ?? false),
      ],
    }),
  });
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  view.dispatch({});
  views.push(view);
  return view;
}

/** Presses a key as the keymaps see it. */
function press(view: EditorView, key: string, modifiers: { ctrlKey?: boolean; shiftKey?: boolean } = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, ...modifiers, cancelable: true });
  const handled = runScopeHandlers(view, event, 'editor');
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  return handled;
}

const text = (view: EditorView): string => view.state.doc.toString();
const endOf = (doc: string, line: string): number => doc.indexOf(line) + line.length;

describe('to-do boxes', () => {
  const note = '- [ ] milk\n- [x] eggs\n* [X] bread\n1. [ ] numbered\nplain line';

  it('toggles the box of the item at the cursor with Mod+Enter, by its one character', () => {
    const changed: [number, number, string][] = [];
    const view = open(note, endOf(note, 'milk'), {
      extensions: [
        markdown,
        EditorView.updateListener.of((update) =>
          update.changes.iterChanges((from, to, _f, _t, inserted) => changed.push([from, to, inserted.toString()])),
        ),
      ],
    });
    expect(press(view, 'Enter', { ctrlKey: true })).toBe(true);
    expect(text(view)).toBe(note.replace('- [ ] milk', '- [x] milk'));
    // One change of a single character: concurrent edits elsewhere merge as usual.
    expect(changed).toEqual([[3, 4, 'x']]);
    press(view, 'Enter', { ctrlKey: true });
    expect(text(view)).toBe(note);
  });

  it('toggles every box a selection touches, also with preview off, and both cases of x', () => {
    const view = open(note, 0);
    view.dispatch({ selection: { anchor: 2, head: endOf(note, 'numbered') } });
    press(view, 'Enter', { ctrlKey: true });
    expect(text(view)).toBe('- [x] milk\n- [ ] eggs\n* [ ] bread\n1. [x] numbered\nplain line');
  });

  it('leaves Mod+Enter to its usual meaning outside to-do items and in other notes', () => {
    const view = open(note, note.length);
    press(view, 'Enter', { ctrlKey: true });
    expect(text(view)).toBe(`${note}\n`);
    const plain = open('- [ ] milk', 3, { extensions: [] });
    press(plain, 'Enter', { ctrlKey: true });
    expect(text(plain)).toBe('- [ ] milk\n');
  });

  it('never toggles a read-only note', () => {
    const view = open(note, 3, { readOnly: true });
    press(view, 'Enter', { ctrlKey: true });
    expect(text(view)).toBe(note);
  });
});

describe('to-do boxes in preview', () => {
  const note = '- [ ] **milk**\n- [x] eggs\n1. [ ] numbered\n\nend';
  const boxes = (view: EditorView): HTMLElement[] => Array.from(view.contentDOM.querySelectorAll<HTMLElement>('[role="checkbox"]'));

  it('shows a labelled checkbox instead of the bullet and the brackets, and strikes done items', () => {
    const view = open(note, note.length, { preview: true });
    const lines = view.contentDOM.querySelectorAll('.cm-line');
    expect(lines[0]?.textContent).toBe(' milk');
    expect(lines[2]?.textContent).toBe('1.  numbered');
    expect(boxes(view).map((box) => [box.getAttribute('aria-label'), box.getAttribute('aria-checked')])).toEqual([
      ['milk', 'false'],
      ['eggs', 'true'],
      ['numbered', 'false'],
    ]);
    expect(lines[1]?.querySelector('.cm-md-done')?.textContent).toBe('eggs');
    expect(lines[0]?.querySelector('.cm-md-done')).toBeNull();
  });

  it('toggles on click without moving the cursor, and shows the source of the cursor line', () => {
    const view = open(note, note.length, { preview: true });
    const [milk] = boxes(view);
    milk?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    milk?.click();
    expect(text(view)).toBe(note.replace('- [ ] **milk**', '- [x] **milk**'));
    expect(view.state.selection.main.head).toBe(note.length);
    expect(boxes(view)[0]?.getAttribute('aria-checked')).toBe('true');

    view.dispatch({ selection: { anchor: 3 } });
    expect(view.contentDOM.querySelector('.cm-line')?.textContent).toBe('- [x] **milk**');
    expect(boxes(view)).toHaveLength(2);
  });

  it('shows the boxes of a read-only note disabled, and a click changes nothing', () => {
    const view = open(note, note.length, { preview: true, readOnly: true });
    const [milk] = boxes(view);
    expect(milk?.getAttribute('aria-disabled')).toBe('true');
    milk?.click();
    expect(text(view)).toBe(note);
  });
});

describe('list editing', () => {
  it('continues bullets, numbers and to-dos on Enter, with a new unchecked box', () => {
    for (const [line, next] of [
      ['- apples', '- apples\n- '],
      ['1. first', '1. first\n2. '],
      ['- [x] done', '- [x] done\n- [ ] '],
    ] as const) {
      const view = open(line, line.length);
      press(view, 'Enter');
      expect(text(view)).toBe(next);
    }
  });

  it('ends the list on Enter in an empty item', () => {
    const doc = '- apples\n- ';
    const view = open(doc, doc.length);
    press(view, 'Enter');
    expect(text(view)).toBe('- apples\n');
  });

  it('indents and outdents the whole item with Tab and Shift+Tab, wherever the cursor is', () => {
    const doc = '- apples\n- pears';
    const view = open(doc, endOf(doc, 'pe'));
    press(view, 'Tab');
    expect(text(view)).toBe('- apples\n    - pears');
    press(view, 'Tab', { shiftKey: true });
    expect(text(view)).toBe(doc);
  });

  it('keeps the usual Tab outside list items', () => {
    const doc = 'ab';
    const view = open(doc, 1);
    press(view, 'Tab');
    expect(text(view)).toBe('a   b');
  });
});
