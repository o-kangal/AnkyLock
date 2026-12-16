import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension, Range } from '@codemirror/state';
import { Decoration, ViewPlugin, WidgetType, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';
import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common';
import { isMarkdown } from './language.js';
import { taskBoxes, toggleTasks } from './lists.js';
import { tablePreview } from './table/widget.js';

class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const dom = document.createElement('span');
    dom.className = 'cm-md-bullet';
    dom.textContent = '•';
    return dom;
  }
}

/**
 * The box of a to-do item. A click or tap toggles it without moving the cursor there, so the line
 * stays in preview; the keyboard uses Mod+Enter on the line. Read-only notes show it disabled.
 */
class TaskBoxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly label: string,
    readonly readOnly: boolean,
  ) {
    super();
  }
  override eq(other: TaskBoxWidget): boolean {
    return other.checked === this.checked && other.label === this.label && other.readOnly === this.readOnly;
  }
  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('span');
    box.className = 'cm-md-task';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', String(this.checked));
    box.setAttribute('aria-label', this.label);
    if (this.readOnly) box.setAttribute('aria-disabled', 'true');
    box.textContent = this.checked ? '✓' : '';
    // Keeps the cursor (and the browser's caret) where it is.
    box.addEventListener('mousedown', (event) => event.preventDefault());
    box.addEventListener('click', (event) => {
      event.preventDefault();
      if (view.state.readOnly) return;
      const pos = view.posAtDOM(box);
      const [first] = taskBoxes(view.state, pos, pos);
      if (first) view.dispatch(toggleTasks(view.state, [first]));
    });
    return box;
  }
}

/** An item's text for its box's label, without the most common inline marks. */
const plainLabel = (text: string): string => text.replace(/[*_~`]/g, '').trim();

const hidden = Decoration.replace({});
const bullet = Decoration.replace({ widget: new BulletWidget() });
const mark = (className: string): Decoration => Decoration.mark({ class: className });
const line = (className: string): Decoration => Decoration.line({ class: className });
const linkText = mark('cm-link');
const imageText = mark('cm-md-image');
const inlineCode = mark('cm-md-code');
const doneItem = mark('cm-md-done');
const quoteLine = line('cm-md-quote');
const codeLine = line('cm-md-codeblock');
const ruleLine = line('cm-md-hr');
const headingLine = (level: number): Decoration => line(`cm-md-h${level}`);

/** Numbers of the lines that hold a cursor or that a selection touches: those show their source. */
function sourceLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
  }
  return lines;
}

const children = (node: SyntaxNode, name: string): SyntaxNode[] => node.getChildren(name);

/**
 * The decorations for the part of the note on screen. Marks are hidden and their result styled
 * from the incremental syntax tree; lines in `sourceLines` keep their marks so they edit as
 * Markdown. HTML stays text and images are never loaded.
 */
function previewDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  if (!isMarkdown(state)) return Decoration.none;
  const { doc } = state;
  const source = sourceLines(state);
  const { from: top, to: bottom } = view.viewport;
  const decorations: Range<Decoration>[] = [];
  const isSource = (pos: number): boolean => source.has(doc.lineAt(pos).number);
  // Plugins may not replace line breaks, so a range that spans lines stays visible.
  const hide = (from: number, to: number): void => {
    if (from < to && !isSource(from) && doc.lineAt(from).number === doc.lineAt(to).number) decorations.push(hidden.range(from, to));
  };
  /** A line decoration on every line of `from`–`to` that is on screen. */
  const eachLine = (from: number, to: number, decoration: Decoration): void => {
    for (let pos = Math.max(from, top); pos <= Math.min(to, bottom); ) {
      const current = doc.lineAt(pos);
      decorations.push(decoration.range(current.from));
      pos = current.to + 1;
    }
  };
  /** A mark and the space after it, as in `# Title` or `> quote`. */
  const hideWithSpace = (node: SyntaxNodeRef): void => hide(node.from, doc.sliceString(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to);

  const linkLike = (node: SyntaxNode, text: Decoration): void => {
    const marks = children(node, 'LinkMark');
    const open = marks[0];
    const close = marks[1];
    if (!open || !close) return;
    const textFrom = open.to;
    const textTo = close.from;
    if (textFrom < textTo) {
      decorations.push(text.range(textFrom, textTo));
      hide(node.from, textFrom);
      hide(textTo, node.to);
      return;
    }
    // Without text (an image without alt text) the address shows instead.
    const url = node.getChild('URL');
    if (!url) return;
    decorations.push(text.range(url.from, url.to));
    hide(node.from, url.from);
    hide(url.to, node.to);
  };

  syntaxTree(state).iterate({
    from: top,
    to: bottom,
    enter(node) {
      const heading = /^ATXHeading([1-6])$/.exec(node.name);
      if (heading) {
        decorations.push(headingLine(Number(heading[1])).range(doc.lineAt(node.from).from));
        return;
      }
      switch (node.name) {
        case 'SetextHeading1':
        case 'SetextHeading2': {
          const underline = node.node.getChild('HeaderMark');
          const textEnd = underline ? underline.from - 1 : node.to;
          eachLine(node.from, textEnd, headingLine(node.name === 'SetextHeading1' ? 1 : 2));
          if (underline) hide(underline.from, underline.to);
          return false;
        }
        case 'HeaderMark': {
          // A closing `## Title ##` mark takes the space before it instead.
          const closing = node.from > doc.lineAt(node.from).from;
          if (closing) hide(doc.sliceString(node.from - 1, node.from) === ' ' ? node.from - 1 : node.from, node.to);
          else hideWithSpace(node);
          return;
        }
        case 'EmphasisMark':
        case 'StrikethroughMark':
          hide(node.from, node.to);
          return;
        case 'InlineCode':
          decorations.push(inlineCode.range(node.from, node.to));
          for (const codeMark of children(node.node, 'CodeMark')) hide(codeMark.from, codeMark.to);
          return false;
        case 'FencedCode': {
          eachLine(node.from, node.to, codeLine);
          // The fence lines go blank; the code between them keeps its highlighting.
          for (const fence of children(node.node, 'CodeMark')) {
            const fenceLine = doc.lineAt(fence.from);
            hide(fenceLine.from, fenceLine.to);
          }
          return false;
        }
        case 'CodeBlock':
          eachLine(node.from, node.to, codeLine);
          return false;
        case 'Blockquote':
          eachLine(node.from, node.to, quoteLine);
          return;
        case 'QuoteMark':
          hideWithSpace(node);
          return;
        case 'ListMark':
          // A to-do item shows only its box (see TaskMarker).
          if (node.node.parent?.parent?.name === 'BulletList' && !node.node.parent.getChild('Task') && !isSource(node.from)) {
            decorations.push(bullet.range(node.from, node.to));
          }
          return;
        case 'TaskMarker': {
          const task = node.node.parent;
          const item = task?.parent;
          if (!task || !item) return;
          const checked = state.sliceDoc(node.from + 1, node.from + 2).toLowerCase() === 'x';
          // The strike starts at the text, not at the space after the box.
          let textFrom = node.to;
          while (textFrom < task.to && /\s/.test(state.sliceDoc(textFrom, textFrom + 1))) textFrom++;
          if (checked && textFrom < task.to) decorations.push(doneItem.range(textFrom, task.to));
          if (isSource(node.from)) return;
          const listMark = item.parent?.name === 'BulletList' ? item.getChild('ListMark') : null;
          const label = plainLabel(state.sliceDoc(node.to, doc.lineAt(node.from).to));
          decorations.push(
            Decoration.replace({ widget: new TaskBoxWidget(checked, label, state.readOnly) }).range(listMark?.from ?? node.from, node.to),
          );
          return;
        }
        case 'HorizontalRule':
          if (!isSource(node.from)) {
            decorations.push(ruleLine.range(doc.lineAt(node.from).from));
            hide(node.from, node.to);
          }
          return false;
        case 'Link':
          linkLike(node.node, linkText);
          return;
        case 'Image':
          linkLike(node.node, imageText);
          return false;
        case 'Autolink':
          for (const linkMark of children(node.node, 'LinkMark')) hide(linkMark.from, linkMark.to);
          return false;
        case 'Escape':
          hide(node.from, node.from + 1);
          return false;
        default:
          return;
      }
    },
  });
  return Decoration.set(decorations, true);
}

const preview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = previewDecorations(view);
    }
    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.selectionSet ||
        update.startState.readOnly !== update.state.readOnly ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = previewDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/**
 * Live preview for Markdown notes: away from the cursor, Markdown marks are hidden and headings,
 * emphasis, code, quotes, lists, rules, links and tables show as their result, while the text itself
 * stays plain Markdown. Off, or in any other note, it adds nothing.
 */
export const markdownPreview = (on: boolean): Extension => (on ? [preview, tablePreview] : []);
