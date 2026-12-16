import type { EditorView } from '@codemirror/view';
import { toggleFormat, type InlineFormat } from './format.js';
import { insertAtCursor, type InsertItem } from './insert.js';
import { addColumn, addRow, deleteColumn, deleteRow } from './table/commands.js';

export type TableAction = 'addRow' | 'addColumn' | 'deleteRow' | 'deleteColumn';

/** What the Markdown toolbar can do: insert an element, format the selection or change a table. */
export type MarkdownAction = InsertItem | InlineFormat | TableAction;

const FORMATS: ReadonlySet<string> = new Set<InlineFormat>(['bold', 'italic', 'strikethrough', 'code']);
const isFormat = (action: MarkdownAction): action is InlineFormat => FORMATS.has(action);
const TABLE_COMMANDS = { addRow, addColumn, deleteRow, deleteColumn } as const;
const isTableAction = (action: MarkdownAction): action is TableAction => action in TABLE_COMMANDS;

/** Runs a toolbar action on the open note and gives the editor its focus back. */
export function runMarkdownAction(view: EditorView, action: MarkdownAction): void {
  if (isFormat(action)) toggleFormat(action)(view);
  else if (isTableAction(action)) TABLE_COMMANDS[action](view);
  else insertAtCursor(view, action);
  view.focus();
}
