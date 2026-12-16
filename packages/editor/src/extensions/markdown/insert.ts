import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, type Extension, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { toggleLink } from './format.js';
import { formatTable } from './table/model.js';
import { isMarkdown } from './language.js';

/** The elements the `/` menu and the toolbar insert, in menu order. */
export const INSERT_ITEMS = ['todo', 'bullet', 'numbered', 'heading1', 'heading2', 'heading3', 'table', 'code', 'quote', 'divider', 'link'] as const;
export type InsertItem = (typeof INSERT_ITEMS)[number];

/** Menu texts in the app's language; `menu` names the menu for screen readers. */
export type InsertLabels = Readonly<Record<InsertItem | 'menu', string>>;

const ENGLISH_LABELS: InsertLabels = {
  menu: 'Insert',
  todo: 'To-do',
  bullet: 'Bullet list',
  numbered: 'Numbered list',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  table: 'Table',
  code: 'Code block',
  quote: 'Quote',
  divider: 'Divider',
  link: 'Link',
};

/** Items that put a mark at the start of their line. */
const LINE_PREFIX: Partial<Record<InsertItem, string>> = {
  todo: '- [ ] ',
  bullet: '- ',
  numbered: '1. ',
  heading1: '# ',
  heading2: '## ',
  heading3: '### ',
  quote: '> ',
};

/** The syntax each item writes, shown beside its name in the menu. */
const SYNTAX: Record<InsertItem, string> = {
  todo: '- [ ]',
  bullet: '-',
  numbered: '1.',
  heading1: '#',
  heading2: '##',
  heading3: '###',
  table: '| |',
  code: '```',
  quote: '>',
  divider: '---',
  link: '[](…)',
};

// A heading, quote or list mark (with its box) already at the start of a line, which a new line
// mark replaces. Each part is bounded, so it runs in linear time on any line.
const EXISTING_PREFIX = /^(#{1,6} +|> ?|[-*+] +(\[[ xX]\] +)?|\d{1,9}[.)] +(\[[ xX]\] +)?)/;

/**
 * Inserts `item` for the cursor's line as one undoable edit, after deleting `from`–`to` (the
 * typed `/query`; empty from the toolbar). Line marks go at the start of the line, replacing a
 * mark already there; blocks go on lines of their own; a link goes where the cursor is.
 */
export function insertElement(state: EditorState, item: InsertItem, from: number, to: number): TransactionSpec {
  const line = state.doc.lineAt(from);
  const before = state.sliceDoc(line.from, from);
  const after = state.sliceDoc(to, line.to);
  const rest = before + after;
  const prefix = LINE_PREFIX[item];
  if (prefix !== undefined) {
    const indent = /^[ \t]*/.exec(rest)?.[0] ?? '';
    const existing = EXISTING_PREFIX.exec(rest.slice(indent.length))?.[0] ?? '';
    const body = rest.slice(indent.length + existing.length);
    const cursorInBody = Math.max(0, before.length - indent.length - existing.length);
    const insert = indent + prefix + body;
    return {
      changes: { from: line.from, to: line.to, insert },
      selection: EditorSelection.cursor(line.from + indent.length + prefix.length + cursorInBody),
    };
  }
  if (item === 'link') return { changes: { from, to, insert: '[](https://)' }, selection: EditorSelection.cursor(from + 1) };
  const blank = rest.trim() === '';
  if (item === 'table') return insertTable(state, line.number, blank ? '' : rest.trimEnd());
  // Blocks: the line keeps its text and the block starts on a line of its own after it. A divider
  // needs a blank line above it, or `---` under text would turn that text into a heading.
  const previous = line.number > 1 ? state.doc.line(line.number - 1).text.trim() : '';
  const lead = blank ? (item === 'divider' && previous !== '' ? '\n' : '') : `${rest.trimEnd()}\n${item === 'divider' ? '\n' : ''}`;
  const block = item === 'code' ? '```\n\n```' : '---\n';
  const insert = lead + block;
  const cursor = line.from + lead.length + (item === 'code' ? 4 : block.length);
  return { changes: { from: line.from, to: line.to, insert }, selection: EditorSelection.cursor(cursor) };
}

/**
 * A small table (a header and two rows of three columns) on lines of its own, the cursor in its
 * first header cell. A blank line goes below it when text follows, or that text would become a
 * row; `keep` is text of the line that stays above it.
 */
function insertTable(state: EditorState, lineNumber: number, keep: string): TransactionSpec {
  const line = state.doc.line(lineNumber);
  const next = lineNumber < state.doc.lines ? state.doc.line(lineNumber + 1).text.trim() : '';
  const { text } = formatTable('', [['', '', ''], ['', '', ''], ['', '', '']], ['none', 'none', 'none']);
  const lead = keep === '' ? '' : `${keep}\n\n`;
  const insert = `${lead}${text}${next === '' ? '' : '\n'}`;
  return { changes: { from: line.from, to: line.to, insert }, selection: EditorSelection.cursor(line.from + lead.length + 2) };
}

/** The toolbar's insert, which has no `/query` to replace; its link wraps the selection. */
export function insertAtCursor(view: EditorView, item: InsertItem): boolean {
  if (view.state.readOnly || !isMarkdown(view.state)) return false;
  if (item === 'link') return toggleLink(view);
  const { from } = view.state.selection.main;
  view.dispatch({ ...insertElement(view.state, item, from, from), scrollIntoView: true, userEvent: 'input.insert' });
  return true;
}

const CODE_NODES = new Set(['FencedCode', 'CodeBlock', 'InlineCode', 'CodeText', 'HTMLBlock', 'CommentBlock']);

/** Whether `pos` is inside code, where a `/` is a path or an operator, never a menu. */
function inCode(state: EditorState, pos: number): boolean {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node.parent; node = node.parent) {
    if (CODE_NODES.has(node.name)) return true;
  }
  return false;
}

/**
 * The `/` menu: a `/` at the start of a line or after a space opens it, typing filters it, and
 * a space or a query that matches nothing closes it. The `/` is ordinary text until an item is
 * chosen, so Escape leaves it (and what follows) in the note. `a/b` and `https://` never open it.
 */
function slashSource(labels: InsertLabels) {
  return (context: CompletionContext): CompletionResult | null => {
    const { state, pos } = context;
    if (state.readOnly || !isMarkdown(state)) return null;
    const typed = context.matchBefore(/(^|\s)\/[\p{L}\p{N}]*$/u);
    if (!typed) return null;
    const slash = state.sliceDoc(typed.from, typed.to).lastIndexOf('/') + typed.from;
    if (inCode(state, slash)) return null;
    const options: Completion[] = INSERT_ITEMS.map((item, index) => ({
      label: labels[item],
      detail: SYNTAX[item],
      // Keeps the menu order instead of the alphabetical one.
      boost: INSERT_ITEMS.length - index,
      apply: (view: EditorView, _completion: Completion, from: number, to: number) => {
        // `from` is just after the `/`, which goes too.
        view.dispatch({ ...insertElement(view.state, item, from - 1, to), scrollIntoView: true, userEvent: 'input.insert' });
      },
    }));
    return { from: slash + 1, to: pos, options, validFor: /^[\p{L}\p{N}]*$/u };
  };
}

/**
 * The `/` insert menu for Markdown notes, a listbox screen readers follow. It offers nothing
 * else: no word or language completions.
 */
export const markdownInsertMenu = (labels: InsertLabels = ENGLISH_LABELS): Extension => [
  autocompletion({ override: [slashSource(labels)], icons: false, activateOnTypingDelay: 0 }),
  EditorState.phrases.of({ Completions: labels.menu }),
];
