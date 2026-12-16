import { ensureSyntaxTree, type LanguageSupport } from '@codemirror/language';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { isMarkdown, links, markdownListener, markdownPreview } from '../src/index.js';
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

/** An editor on `text` with the cursor at `cursor` (default: the end, on a line of its own). */
function open(text: string, options: { cursor?: number; extensions?: Extension; preview?: boolean } = {}): EditorView {
  const doc = `${text}\n`;
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(options.cursor ?? doc.length),
      extensions: [options.extensions ?? markdown, markdownPreview(options.preview ?? true)],
    }),
  });
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  // The tree arrived after the first build; any update rebuilds the decorations.
  view.dispatch({});
  views.push(view);
  return view;
}

const line = (view: EditorView, n: number): HTMLElement => {
  const found = view.contentDOM.querySelectorAll<HTMLElement>('.cm-line')[n - 1];
  if (!found) throw new Error(`no line ${n}`);
  return found;
};
const shown = (view: EditorView, n: number): string => line(view, n).textContent ?? '';

describe('markdownPreview', () => {
  it('hides the marks of headings, emphasis and inline code away from the cursor', () => {
    const view = open('# Title\n### Small *one* ##\nSome **bold**, _italic_, ~~gone~~ and `code`.\nA \\*literal\\* star');
    expect(shown(view, 1)).toBe('Title');
    expect(line(view, 1).classList.contains('cm-md-h1')).toBe(true);
    expect(shown(view, 2)).toBe('Small one');
    expect(line(view, 2).classList.contains('cm-md-h3')).toBe(true);
    expect(shown(view, 3)).toBe('Some bold, italic, gone and code.');
    expect(line(view, 3).querySelector('.cm-md-code')?.textContent).toBe('code');
    expect(shown(view, 4)).toBe('A *literal* star');
  });

  it('shows the source of the lines that hold a cursor or a selection', () => {
    const view = open('# One\n**two**\n# Three\n> four');
    view.dispatch({ selection: { anchor: 0 } });
    expect(shown(view, 1)).toBe('# One');
    // The heading keeps its size while it is edited.
    expect(line(view, 1).classList.contains('cm-md-h1')).toBe(true);
    expect(shown(view, 2)).toBe('two');

    view.dispatch({ selection: { anchor: view.state.doc.line(2).from + 3, head: view.state.doc.line(3).from + 1 } });
    expect(shown(view, 1)).toBe('One');
    expect(shown(view, 2)).toBe('**two**');
    expect(shown(view, 3)).toBe('# Three');
    expect(shown(view, 4)).toBe('four');
  });

  it('shows quotes, bullet lists and rules, and leaves numbered lists as typed', () => {
    const view = open('> quoted\n\n- first\n* second\n\n1. one\n2. two\n\n---\nafter');
    expect(shown(view, 1)).toBe('quoted');
    expect(line(view, 1).classList.contains('cm-md-quote')).toBe(true);
    expect(shown(view, 3)).toBe('• first');
    expect(shown(view, 4)).toBe('• second');
    expect(shown(view, 6)).toBe('1. one');
    expect(shown(view, 9)).toBe('');
    expect(line(view, 9).classList.contains('cm-md-hr')).toBe(true);
  });

  it('keeps fenced code highlighted and blanks its fence lines', () => {
    const view = open('```js\nconst a = 1;\n```\ntext');
    expect(shown(view, 1)).toBe('');
    expect(shown(view, 2)).toBe('const a = 1;');
    expect(shown(view, 3)).toBe('');
    for (const n of [1, 2, 3]) expect(line(view, n).classList.contains('cm-md-codeblock')).toBe(true);
    expect(line(view, 4).classList.contains('cm-md-codeblock')).toBe(false);
  });

  it('shows links as their text, and images as alt text or address without loading them', () => {
    const view = open('See [the docs](https://ankylock.com/docs "Docs") now\n![a diagram](https://example.com/x.png)\n![](https://example.com/y.png)\n<https://ankylock.com>');
    expect(shown(view, 1)).toBe('See the docs now');
    expect(line(view, 1).querySelector('.cm-link')?.textContent).toBe('the docs');
    expect(shown(view, 2)).toBe('a diagram');
    expect(line(view, 2).querySelector('.cm-md-image')?.textContent).toBe('a diagram');
    expect(shown(view, 3)).toBe('https://example.com/y.png');
    expect(shown(view, 4)).toBe('https://ankylock.com');
    // CodeMirror's own cursor helpers next to widgets are empty images; nothing else may be one.
    expect(view.contentDOM.querySelector('img:not(.cm-widgetBuffer)')).toBeNull();
  });

  it('never renders HTML in a note', () => {
    const view = open('<b>bold?</b> <img src="https://example.com/t.png">\n<div onclick="x()">block</div>');
    expect(shown(view, 1)).toBe('<b>bold?</b> <img src="https://example.com/t.png">');
    expect(shown(view, 2)).toBe('<div onclick="x()">block</div>');
    expect(view.contentDOM.querySelector('img:not(.cm-widgetBuffer), b, div[onclick]')).toBeNull();
  });

  it('changes nothing when off or when the note is not Markdown', () => {
    const text = '# Title\n**bold**';
    expect(shown(open(text, { preview: false }), 1)).toBe('# Title');
    const plain = open(text, { extensions: [] });
    expect(isMarkdown(plain.state)).toBe(false);
    expect(shown(plain, 1)).toBe('# Title');
    expect(shown(plain, 2)).toBe('**bold**');
  });

  it('leaves the note text as it was', () => {
    const text = '# Title\n- [link](https://a.example) and **b**';
    const view = open(text);
    expect(view.state.doc.toString()).toBe(`${text}\n`);
  });
});

describe('markdownListener', () => {
  it('reports whether the note is Markdown when it opens and when its language changes', () => {
    const reports: boolean[] = [];
    const view = open('# x', { extensions: [markdown, markdownListener((m) => reports.push(m))] });
    view.dispatch({ changes: { from: 0, insert: 'more ' } });
    expect(reports).toEqual([true]);
  });

  it('reports plain text notes as not Markdown', () => {
    const reports: boolean[] = [];
    open('# x', { extensions: markdownListener((m) => reports.push(m)) });
    expect(reports).toEqual([false]);
  });
});

describe('Markdown links', () => {
  it('opens the address of a [text](url) link with Ctrl+click on its text, web addresses only', () => {
    const opened = vi.fn<(url: string) => void>();
    const view = open('[docs](https://ankylock.com/docs) [bad](javascript:alert(1)) [angle](<https://a.example/x>)', {
      extensions: [markdown, links({ modifier: 'ctrl', open: opened })],
    });
    const press = (pos: number): void => {
      vi.spyOn(view, 'posAtCoords').mockReturnValue(pos);
      view.contentDOM.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }));
    };
    press(2);
    press(view.state.doc.toString().indexOf('bad') + 1);
    press(view.state.doc.toString().indexOf('angle') + 1);
    expect(opened.mock.calls).toEqual([['https://ankylock.com/docs'], ['https://a.example/x']]);
  });
});
