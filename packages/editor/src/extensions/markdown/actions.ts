import type { EditorView } from '@codemirror/view';
import { toggleFormat, type InlineFormat } from './format.js';
import { insertAtCursor, type InsertItem } from './insert.js';

/** What the Markdown toolbar can do: insert an element or format the selection. */
export type MarkdownAction = InsertItem | InlineFormat;

const FORMATS: ReadonlySet<string> = new Set<InlineFormat>(['bold', 'italic', 'strikethrough', 'code']);
const isFormat = (action: MarkdownAction): action is InlineFormat => FORMATS.has(action);

/** Runs a toolbar action on the open note and gives the editor its focus back. */
export function runMarkdownAction(view: EditorView, action: MarkdownAction): void {
  if (isFormat(action)) toggleFormat(action)(view);
  else insertAtCursor(view, action);
  view.focus();
}
