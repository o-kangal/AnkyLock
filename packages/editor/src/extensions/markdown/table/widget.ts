import { syntaxTree } from '@codemirror/language';
import { EditorSelection, Prec, StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, WidgetType, type Command, type DecorationSet } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { isMarkdown } from '../language.js';
import { readTable, tableAt, type Cell, type Table } from './model.js';

/** Inline nodes a cell shows as their result; everything else shows as text. */
const ELEMENTS: Readonly<Record<string, string>> = {
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Strikethrough: 's',
  InlineCode: 'code',
};
const MARKS = new Set(['EmphasisMark', 'StrikethroughMark', 'CodeMark', 'LinkMark', 'URL', 'LinkTitle', 'LinkLabel']);

/**
 * Appends `from`–`to` to `parent` as text and inline elements built from the syntax tree. Only
 * text nodes and a fixed set of elements are created: a note's HTML is never rendered and images
 * are never loaded (their alt text shows).
 */
function appendInline(state: EditorState, parent: HTMLElement, container: SyntaxNode | null, from: number, to: number): void {
  let pos = from;
  const text = (end: number): void => {
    if (end > pos) parent.append(state.sliceDoc(pos, end));
  };
  for (let child = container?.firstChild ?? null; child; child = child.nextSibling) {
    if (child.to <= from || child.from >= to) continue;
    text(child.from);
    pos = child.to;
    if (MARKS.has(child.name)) continue;
    if (child.name === 'Escape') {
      parent.append(state.sliceDoc(child.from + 1, child.to));
      continue;
    }
    const tag = ELEMENTS[child.name] ?? (child.name === 'Link' || child.name === 'Image' ? 'span' : null);
    if (!tag) {
      parent.append(state.sliceDoc(child.from, child.to));
      continue;
    }
    const element = document.createElement(tag);
    if (child.name === 'Link') element.className = 'cm-link';
    if (child.name === 'Image') element.className = 'cm-md-image';
    // Link and image texts sit between their first two marks.
    const marks = child.getChildren('LinkMark');
    const inner = child.name === 'Link' || child.name === 'Image' ? { from: marks[0]?.to ?? child.from, to: marks[1]?.from ?? child.to } : child;
    appendInline(state, element, child, inner.from, inner.to);
    parent.append(element);
  }
  text(to);
}

/** The `TableCell` node holding `cell`, for its inline formatting; empty cells have none. */
function cellNode(state: EditorState, cell: Cell): SyntaxNode | null {
  if (cell.from === cell.to) return null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(cell.from, 1); node; node = node.parent) {
    if (node.name === 'TableCell') return node;
  }
  return null;
}

class TableWidget extends WidgetType {
  constructor(
    /** The table's source: equal sources draw the same table, so the DOM is kept. */
    readonly source: string,
    readonly build: (dom: HTMLElement) => void,
  ) {
    super();
  }
  override eq(other: TableWidget): boolean {
    return other.source === this.source;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'cm-md-table';
    this.build(wrap);
    // A click puts the cursor in that cell; the table then shows its Markdown to edit.
    wrap.addEventListener('mousedown', (event) => {
      const cell = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-row]') : null;
      if (!cell || event.button !== 0) return;
      event.preventDefault();
      const table = tableAt(view.state, view.posAtDOM(wrap));
      const target = table?.rows[Number(cell.dataset['row'])]?.[Number(cell.dataset['column'])];
      if (!target) return;
      view.dispatch({ selection: EditorSelection.cursor(target.to), userEvent: 'select.pointer' });
      view.focus();
    });
    return wrap;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

function tableWidget(state: EditorState, table: Table): Decoration {
  const build = (wrap: HTMLElement): void => {
    const element = document.createElement('table');
    table.rows.forEach((cells, row) => {
      const tr = document.createElement('tr');
      const columns = Math.max(table.aligns.length, cells.length);
      for (let column = 0; column < columns; column++) {
        const cell = cells[column];
        const td = document.createElement(row === 0 ? 'th' : 'td');
        td.dataset['row'] = String(row);
        td.dataset['column'] = String(column);
        const align = table.aligns[column];
        if (align && align !== 'none') td.style.textAlign = align;
        if (cell) appendInline(state, td, cellNode(state, cell), cell.from, cell.to);
        tr.append(td);
      }
      if (row === 0) {
        const head = document.createElement('thead');
        head.append(tr);
        element.append(head);
      } else {
        let body = element.tBodies[0];
        if (!body) {
          body = document.createElement('tbody');
          element.append(body);
        }
        body.append(tr);
      }
    });
    wrap.append(element);
  };
  return Decoration.replace({ widget: new TableWidget(state.sliceDoc(table.from, table.to), build), block: true });
}

/** Block nodes a table can sit in; the walk never goes into anything else. */
const CONTAINERS = new Set(['Document', 'BulletList', 'OrderedList', 'ListItem', 'Blockquote']);

/** Tables shown as tables: all but those a cursor or a selection touches, which show their Markdown. */
function tableDecorations(state: EditorState): DecorationSet {
  if (!isMarkdown(state)) return Decoration.none;
  const decorations: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter(node) {
      if (CONTAINERS.has(node.name)) return;
      if (node.name !== 'Table') return false;
      const table = readTable(state, node.node);
      const editing = state.selection.ranges.some((range) => range.to >= table.from && range.from <= table.to);
      if (!editing) decorations.push(tableWidget(state, table).range(table.from, table.to));
      return false;
    },
  });
  return Decoration.set(decorations, true);
}

/**
 * Block decorations that span lines have to come from the state, not a view plugin. Only block
 * nodes are walked, so a long note costs one step per paragraph, list item or block.
 */
const tables = StateField.define<DecorationSet>({
  create: tableDecorations,
  update(decorations, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state) || tr.startState.readOnly !== tr.state.readOnly) {
      return tableDecorations(tr.state);
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * The arrow keys step over a block widget, so Up and Down from the line next to a shown table go
 * into it instead: Down to the start of its first cell, Up to the start of its last row's.
 */
function enterTable(down: boolean): Command {
  return (view) => {
    const { state } = view;
    const { main } = state.selection;
    if (state.selection.ranges.length > 1 || !main.empty) return false;
    const line = state.doc.lineAt(main.head);
    const number = line.number + (down ? 1 : -1);
    if (number < 1 || number > state.doc.lines) return false;
    const next = state.doc.line(number);
    const shown = state.field(tables).iter(next.from);
    const table = shown.value && shown.from <= next.to ? tableAt(state, down ? next.from : next.to) : null;
    const cells = table && (down ? table.rows[0] : table.rows.at(-1));
    const cell = cells?.[0];
    if (!cell) return false;
    view.dispatch({ selection: EditorSelection.cursor(cell.from), userEvent: 'select', scrollIntoView: true });
    return true;
  };
}

/** Tables shown as tables in preview, and the arrow keys that go into them. */
export const tablePreview: Extension = [
  tables,
  Prec.high(keymap.of([{ key: 'ArrowDown', run: enterTable(true) }, { key: 'ArrowUp', run: enterTable(false) }])),
];
