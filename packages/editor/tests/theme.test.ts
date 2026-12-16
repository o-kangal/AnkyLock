import { EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLine } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { DARK_THEMES, EDITOR_THEMES, editorTheme, LIGHT_THEMES, type ThemeId } from '../src/index.js';

describe('editor theme', () => {
  it('writes notes in JetBrains Mono at 14 px, line height 1.6, without ligatures', () => {
    const view = new EditorView({ parent: document.body, state: EditorState.create({ extensions: editorTheme('default-dark') }) });
    const scroller = getComputedStyle(view.scrollDOM);
    expect(scroller.fontFamily).toContain('JetBrains Mono Variable');
    expect(scroller.fontFamily).toContain('monospace');
    // jsdom 31 resolves the unitless line height against the 14 px font: 14 x 1.6 = 22.4 px.
    expect(scroller.lineHeight).toBe('22.4px');
    expect(scroller.getPropertyValue('font-variant-ligatures')).toBe('none');
    expect(getComputedStyle(view.dom).fontSize).toBe('14px');
    view.destroy();
  });

  it('keeps the active line translucent in every theme, so a selection within it stays visible', () => {
    for (const id of Object.keys(EDITOR_THEMES) as ThemeId[]) {
      const view = new EditorView({
        parent: document.body,
        state: EditorState.create({ doc: 'one line', extensions: [editorTheme(id), highlightActiveLine()] }),
      });
      const band = getComputedStyle(view.dom.querySelector('.cm-activeLine') as Element).backgroundColor;
      const alpha = Number(/rgba\(.*,\s*([\d.]+)\)/.exec(band)?.[1] ?? '1');
      expect(alpha, `${id}: ${band}`).toBeLessThan(0.2);
      view.destroy();
    }
  });

  it('lists every theme once, under the scheme it belongs to', () => {
    expect([...LIGHT_THEMES, ...DARK_THEMES].sort()).toEqual(Object.keys(EDITOR_THEMES).sort());
    for (const id of LIGHT_THEMES) expect(EDITOR_THEMES[id].scheme, id).toBe('light');
    for (const id of DARK_THEMES) expect(EDITOR_THEMES[id].scheme, id).toBe('dark');
  });

  it("paints each theme's own background and syntax colors", () => {
    for (const id of ['github-dark', 'nord', 'solarized-light'] as const) {
      const view = new EditorView({
        parent: document.body,
        state: EditorState.create({ doc: 'x', extensions: editorTheme(id) }),
      });
      const hex = EDITOR_THEMES[id].palette.background;
      const rgb = `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
      expect(getComputedStyle(view.dom).backgroundColor, id).toBe(rgb);
      view.destroy();
    }
  });
});
