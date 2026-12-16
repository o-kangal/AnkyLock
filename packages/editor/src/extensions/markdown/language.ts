import { language, LanguageSupport } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { Prec, type EditorState, type Extension } from '@codemirror/state';
import { keymap, ViewPlugin, type ViewUpdate } from '@codemirror/view';

/**
 * Markdown with GitHub's extensions (strikethrough, tables, task lists) and highlighted fenced
 * code, loaded on first use like every other language. `@codemirror/language-data` alone would
 * load plain CommonMark. Enter continues a list (a bullet, the next number, a new unchecked box)
 * and ends it on an empty item; the stock keymap would turn the list loose there first.
 */
export const loadMarkdown = (): Promise<LanguageSupport> =>
  import('@codemirror/lang-markdown').then(({ deleteMarkupBackward, insertNewlineContinueMarkupCommand, markdown, markdownLanguage }) => {
    const support = markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: false });
    const keys = keymap.of([
      { key: 'Enter', run: insertNewlineContinueMarkupCommand({ nonTightLists: false }) },
      { key: 'Backspace', run: deleteMarkupBackward },
    ]);
    return new LanguageSupport(support.language, [support.support, Prec.high(keys)]);
  });

/** Whether the note is highlighted as Markdown, which is what decides that it is a Markdown note. */
export const isMarkdown = (state: EditorState): boolean => state.facet(language)?.name === 'markdown';

/** Reports whether the note is Markdown when the view opens and whenever that changes. */
export function markdownListener(onChange: (markdown: boolean) => void): Extension {
  return ViewPlugin.define((view) => {
    let current = isMarkdown(view.state);
    onChange(current);
    return {
      update(update: ViewUpdate) {
        const next = isMarkdown(update.state);
        if (next === current) return;
        current = next;
        onChange(next);
      },
    };
  });
}
