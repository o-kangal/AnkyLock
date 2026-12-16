import { createRoot, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createPreviewPreference } from '../src/preferences/devicePreferences.js';
import { AnkyLockApp, createRuntime, workspaceCommand } from '../src/index.js';
import { PASSPHRASE, TestVaults, localSealer, until } from './helpers.js';

class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem = (key: string): string | null => this.items.get(key) ?? null;
  setItem = (key: string, value: string): void => void this.items.set(key, value);
}

describe('Markdown preview preference', () => {
  it('is on until this device turns it off, for every Markdown note', () => {
    const storage = new MemoryStorage();
    const preview = createRoot(() => createPreviewPreference(storage));
    expect(preview.on()).toBe(true);
    preview.toggle();
    flush();
    expect(preview.on()).toBe(false);
    expect(storage.items.get('ankylock.markdownPreview')).toBe('off');
    expect(createRoot(() => createPreviewPreference(storage)).on()).toBe(false);
  });

  it('toggles with Alt+P on both platforms', () => {
    const altP = { ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, key: 'π', code: 'KeyP' };
    expect(workspaceCommand(altP, 'desktop')).toBe('toggle-preview');
    expect(workspaceCommand(altP, 'web')).toBe('toggle-preview');
    expect(workspaceCommand({ ...altP, ctrlKey: true }, 'web')).toBeNull();
    expect(workspaceCommand({ ...altP, shiftKey: true }, 'desktop')).toBeNull();
  });
});

describe('Markdown preview in the workspace', () => {
  beforeAll(() => {
    // jsdom has no layout; CodeMirror only needs these to exist.
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    Range.prototype.getClientRects = () => Object.assign([] as DOMRect[], { item: () => null });
  });

  let dispose: (() => void) | undefined;
  afterEach(() => {
    dispose?.();
    document.body.replaceChildren();
    localStorage.clear();
  });

  const previewButton = (root: HTMLElement): HTMLButtonElement | undefined =>
    Array.from(root.querySelectorAll('button')).find((b) => b.textContent === 'M↓Preview (Alt+P)');
  const altP = (): boolean =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'π', code: 'KeyP', altKey: true, bubbles: true, cancelable: true }));

  it('shows the toggle for Markdown notes only and restyles the open editor in place', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(() => <AnkyLockApp runtime={runtime} platform="web" />, root);
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await runtime.store.createTab();
    await until(() => root.querySelector('.cm-content') !== null, 'editor');
    const content = root.querySelector('.cm-content') as HTMLElement;
    expect(previewButton(root)).toBeUndefined();
    // Alt+P is not taken from a plain text note.
    expect(altP()).toBe(true);

    const id = runtime.store.state.tabs[0]?.noteId;
    if (!id) throw new Error('no tab');
    expect(await runtime.renameNote(id, 'notes.md')).toEqual({ ok: true, value: undefined });
    await until(() => previewButton(root) !== undefined, 'preview button');
    const button = previewButton(root) as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('true');

    button.click();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('ankylock.markdownPreview')).toBe('off');
    expect(altP()).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('ankylock.markdownPreview')).toBe('on');
    expect(root.querySelector('.cm-content')).toBe(content);
    await runtime.lock();
  });

  it('shows the Markdown toolbar for Markdown notes, whose buttons edit the open note', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer() });
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(() => <AnkyLockApp runtime={runtime} platform="web" />, root);
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await runtime.store.createTab();
    await until(() => root.querySelector('.cm-content') !== null, 'editor');
    const toolbar = (): Element | null => root.querySelector('[role="toolbar"]');
    expect(toolbar()).toBeNull();

    const id = runtime.store.state.tabs[0]?.noteId;
    if (!id) throw new Error('no tab');
    await runtime.renameNote(id, 'plan.md');
    await until(() => toolbar() !== null, 'toolbar');
    const button = (name: string): HTMLButtonElement =>
      toolbar()?.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
    expect(button('Bold').title).toBe('Bold (Ctrl+B)');
    button('To-do').click();
    button('Bold').click();
    await until(() => root.querySelector('.cm-content')?.textContent?.includes('- [ ] ****') === true, 'edits');

    // Row and column buttons show while the cursor is in a table.
    expect(button('Add row')).toBeNull();
    button('Table').click();
    await until(() => button('Add row') !== null, 'table buttons');
    button('Add column').click();
    await until(() => root.querySelector('.cm-content')?.textContent?.includes('|     |     |     |     |') === true, 'column');
    await runtime.lock();
  });
});
