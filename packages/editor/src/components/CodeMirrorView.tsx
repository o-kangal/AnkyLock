import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { openSearchPanel } from '@codemirror/search';
import { createEffect, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type * as Y from 'yjs';
import { TRASHED_READ_ONLY_MESSAGE } from '@ankylock/core';
import { editorBasics, editorTheme } from '../extensions/theme.js';
import type { ThemeId } from '../extensions/themes.js';
import { noteLanguage } from '../extensions/language.js';
import { links, type LinkOptions } from '../extensions/links.js';
import { markdownListener } from '../extensions/markdown/language.js';
import { markdownLists } from '../extensions/markdown/lists.js';
import { markdownTables, tableListener } from '../extensions/markdown/table/commands.js';
import { markdownFormatting } from '../extensions/markdown/format.js';
import { markdownInsertMenu, type InsertLabels } from '../extensions/markdown/insert.js';
import { runMarkdownAction, type MarkdownAction } from '../extensions/markdown/actions.js';
import { markdownPreview } from '../extensions/markdown/preview.js';
import { noteSearch, type SearchLabels } from '../extensions/search.js';
import { titleListener } from '../extensions/title.js';
import { wordWrap } from '../extensions/wordWrap.js';
import { noteText, yjsBinding } from '../extensions/yjsBinding.js';

export interface CodeMirrorViewProps {
  /** Headless doc of the tab, owned by the sync DocManager; it outlives this component's view. */
  readonly doc: Y.Doc;
  /** Only the focused tab is active. Inactive tabs hold no EditorView and no DOM. */
  readonly active: boolean;
  /** Trashed notes are read-only (BR-LIFE-02). */
  readonly readOnly?: boolean;
  /** Shown above a read-only note, in the app's language (default: the English message). */
  readonly readOnlyNotice?: string;
  /** One of `EDITOR_THEMES`; changing it restyles the open view in place. */
  readonly theme: ThemeId;
  /** The note's name, or else its BR-NOTE-03 title from line 1; null when both are empty. */
  readonly onTitleChange?: (title: string | null) => void;
  /** Focus the editor when it mounts, so a new or opened note accepts typing immediately. */
  readonly autoFocus?: boolean;
  /** Soft-wrap long lines; toggling it reconfigures the open editor without remounting it. */
  readonly wordWrap?: boolean;
  /** Text size in px (default 13); narrow screens use 16 so iOS does not zoom on focus. */
  readonly fontSize?: number;
  /** Makes http(s) links clickable with the modifier key; without it, links are plain text. */
  readonly links?: LinkOptions;
  /** Find/replace panel text in the app's language (default: English). */
  readonly searchLabels?: SearchLabels;
  /** Each increase opens the find panel: a button for touch screens, which have no Ctrl+F. */
  readonly searchRequests?: number;
  /** Live preview of Markdown notes; toggling it restyles the open editor without remounting it. */
  readonly preview?: boolean;
  /** Whether the note is Markdown, when the view opens and whenever that changes (rename, line 1). */
  readonly onMarkdownChange?: (markdown: boolean) => void;
  /** Whether the cursor is in a Markdown table, when the view opens and whenever that changes. */
  readonly onTableChange?: (inTable: boolean) => void;
  /** The `/` menu's item names in the app's language (default: English). */
  readonly insertLabels?: InsertLabels;
  /** Receives the runner of toolbar actions while a view is mounted, and null once it is gone. */
  readonly onActions?: (run: ((action: MarkdownAction) => void) | null) => void;
}

const readOnlyExtension = (readOnly: boolean): Extension => [
  EditorState.readOnly.of(readOnly),
  EditorView.editable.of(!readOnly),
];

const containerStyle: JSX.CSSProperties = {
  display: 'flex',
  'flex-direction': 'column',
  height: '100%',
  'min-height': '0',
};

const noticeStyle: JSX.CSSProperties = {
  padding: '6px 12px',
  'font-size': '12px',
  background: '#fff4ce',
  color: '#5c4400',
  'border-bottom': '1px solid #e6d28f',
};

/**
 * CodeMirror 6 editor for the active tab. Mounting is driven by `active` and `doc`: the view is
 * created when the tab becomes active and destroyed (with its Yjs binding) when it becomes
 * inactive or the doc changes. Note text never enters a Solid signal; it lives in the Y.Doc.
 */
export function CodeMirrorView(props: CodeMirrorViewProps): JSX.Element {
  let host!: HTMLDivElement;
  const theme = new Compartment();
  const readOnly = new Compartment();
  const wrap = new Compartment();
  const find = new Compartment();
  const previewSlot = new Compartment();
  const menu = new Compartment();

  /** The mounted view; null while the tab is in the background. */
  let view: EditorView | null = null;

  // A new view for each doc while the tab is active. Only `active` and `doc` remount it;
  // the effects below reconfigure it in place.
  createEffect(
    () => (props.active ? props.doc : null),
    (doc) => {
      if (!doc) return;
      // The settings below only seed the new view; the effects after this one keep it current.
      const mounted = untrack(
        () =>
          new EditorView({
            parent: host,
            state: EditorState.create({
              doc: noteText(doc).toString(),
              extensions: [
                editorBasics,
                theme.of(editorTheme(props.theme, props.fontSize)),
                readOnly.of(readOnlyExtension(props.readOnly ?? false)),
                wrap.of(wordWrap(props.wordWrap ?? false)),
                find.of(noteSearch(props.searchLabels)),
                previewSlot.of(markdownPreview(props.preview ?? false)),
                markdownTables,
                markdownLists,
                markdownFormatting,
                menu.of(markdownInsertMenu(props.insertLabels)),
                yjsBinding(doc),
                noteLanguage(doc),
                // Reconfiguring rebuilds the plugin, which reports the title again from inside an effect.
                titleListener(doc, (title) => untrack(() => props.onTitleChange?.(title))),
                props.links ? links(props.links) : [],
                markdownListener((markdown) => untrack(() => props.onMarkdownChange?.(markdown))),
                tableListener((inTable) => untrack(() => props.onTableChange?.(inTable))),
              ],
            }),
          }),
      );
      view = mounted;
      untrack(() => props.onActions?.((action) => runMarkdownAction(mounted, action)));
      // Deferred so the view is attached and laid out before it takes focus.
      if (untrack(() => props.autoFocus)) queueMicrotask(() => mounted.focus());
      return () => {
        untrack(() => props.onActions?.(null));
        mounted.destroy();
        if (view === mounted) view = null;
      };
    },
  );

  // A new view starts with the current settings, so these only follow later changes.
  createEffect(
    () => editorTheme(props.theme, props.fontSize),
    (extension) => view?.dispatch({ effects: theme.reconfigure(extension) }),
    { defer: true },
  );
  createEffect(
    () => readOnlyExtension(props.readOnly ?? false),
    (extension) => view?.dispatch({ effects: readOnly.reconfigure(extension) }),
    { defer: true },
  );
  createEffect(
    () => wordWrap(props.wordWrap ?? false),
    (extension) => view?.dispatch({ effects: wrap.reconfigure(extension) }),
    { defer: true },
  );
  createEffect(
    () => noteSearch(props.searchLabels),
    (extension) => view?.dispatch({ effects: find.reconfigure(extension) }),
    { defer: true },
  );
  createEffect(
    () => markdownPreview(props.preview ?? false),
    (extension) => view?.dispatch({ effects: previewSlot.reconfigure(extension) }),
    { defer: true },
  );
  createEffect(
    () => markdownInsertMenu(props.insertLabels),
    (extension) => view?.dispatch({ effects: menu.reconfigure(extension) }),
    { defer: true },
  );
  createEffect(
    () => props.searchRequests,
    () => {
      if (view) openSearchPanel(view);
    },
    { defer: true },
  );

  return (
    <div style={containerStyle}>
      <Show when={props.readOnly}>
        <div role="status" style={noticeStyle}>
          {props.readOnlyNotice ?? TRASHED_READ_ONLY_MESSAGE}
        </div>
      </Show>
      <div ref={host} style={{ flex: '1', 'min-height': '0' }} />
    </div>
  );
}
