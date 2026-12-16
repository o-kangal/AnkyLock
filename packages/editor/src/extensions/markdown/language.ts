import { language, type LanguageSupport } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import type { EditorState, Extension } from '@codemirror/state';
import { ViewPlugin, type ViewUpdate } from '@codemirror/view';

/**
 * Markdown with GitHub's extensions (strikethrough, tables, task lists) and highlighted fenced
 * code, loaded on first use like every other language. `@codemirror/language-data` alone would
 * load plain CommonMark.
 */
export const loadMarkdown = (): Promise<LanguageSupport> =>
  import('@codemirror/lang-markdown').then(({ markdown, markdownLanguage }) =>
    markdown({ base: markdownLanguage, codeLanguages: languages }),
  );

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
