import { buttonStyle, fieldStyle, itemStyle, tokens } from '../src/components/sidebar/styles.js';
import { createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { afterEach, describe, expect, it } from 'vitest';
import type { FolderId, NoteId } from '@ankylock/core';
import { Sidebar, TabBar, VirtualList } from '../src/index.js';
import { panelTop, Popover } from '../src/components/Popover.jsx';
import { setup } from './helpers.js';

let dispose: (() => void) | undefined;
let root: HTMLDivElement;

function mount(view: () => ReturnType<typeof VirtualList>): void {
  root = document.createElement('div');
  document.body.append(root);
  dispose = render(view, root);
}

afterEach(() => {
  dispose?.();
  root?.remove();
});

async function waitFor(check: () => boolean | Promise<boolean>, label: string): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

describe('VirtualList', () => {
  it('renders only the visible window of a large list', () => {
    const items = Array.from({ length: 5000 }, (_, i) => `row ${i}`);
    mount(() => (
      <VirtualList items={items} rowHeight={24} overscan={2} fallbackHeight={240}>
        {(item: string) => <span>{item}</span>}
      </VirtualList>
    ));
    const rendered = root.querySelectorAll('[role="listitem"]');
    expect(rendered.length).toBe(12); // 10 visible + 2 overscan below
    expect(rendered[0]?.textContent).toBe('row 0');
  });
});

describe('Popover', () => {
  it('opens below the anchor where it fits and upwards where it would leave the window', () => {
    expect(panelTop(100, 200, 800)).toBe(100);
    // A row near the bottom: the panel's bottom edge sits at the anchor instead.
    expect(panelTop(700, 200, 800)).toBe(500);
    // Too tall for either side: it stays inside the window.
    expect(panelTop(150, 700, 800)).toBe(8);
    expect(panelTop(-20, 100, 800)).toBe(8);
  });

  it('places a menu opened at the bottom of the window above the pointer', () => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 200 });
    try {
      const y = window.innerHeight - 20;
      mount(() => (
        <Popover role="menu" at={{ x: 10, y }} width={200} onClose={() => undefined}>
          <button type="button">Rename</button>
        </Popover>
      ));
      const panel = document.querySelector<HTMLElement>('[role="menu"]');
      expect(panel?.style.top).toBe(`${y - 200}px`);
    } finally {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', descriptor);
    }
  });
});

describe('Sidebar', () => {
  it('renders the immutable system categories and the workspace tree', async () => {
    const { store } = setup();
    await store.createFolder('Inbox', null, null);
    mount(() => <Sidebar store={store} />);
    expect(root.textContent).toContain('All Notes');
    expect(root.textContent).toContain('Archive');
    expect(root.textContent).toContain('Trash');
    expect(root.querySelector('[data-folder-id="id-1"]')?.textContent).toContain('Inbox');
  });

  it('switches to the Trash view', async () => {
    const { store } = setup();
    await store.createTab();
    await store.trashNote('id-1' as NoteId);
    mount(() => <Sidebar store={store} />);
    expect(root.querySelector('[data-note-id="id-1"]')).toBeNull();
    (Array.from(root.querySelectorAll('[role="button"]')).find((el) => el.textContent === 'Trash') as HTMLElement).click();
    expect(root.querySelector('[data-note-id="id-1"]')).not.toBeNull();
  });

  it('sorts from the header menu and remembers the choice on this device', async () => {
    localStorage.removeItem('ankylock.sortOrder');
    const { store } = setup();
    await store.createFolder('Alpha', null, null);
    await store.createFolder('Zeta', null, null);
    const folderNames = (): string[] => Array.from(root.querySelectorAll('[data-folder-id]'), (el) => el.textContent?.replace('▸', '').trim() ?? '');
    mount(() => <Sidebar store={store} />);
    expect(folderNames()).toEqual(['Alpha', 'Zeta']);

    root.querySelector<HTMLButtonElement>('button[aria-label="Sort"]')?.click();
    const reverse = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]')).find((el) =>
      el.textContent?.includes('Reverse order'),
    );
    reverse?.click();
    expect(folderNames()).toEqual(['Zeta', 'Alpha']);
    expect(localStorage.getItem('ankylock.sortOrder')).toBe('modified:reversed');

    dispose?.();
    root.remove();
    mount(() => <Sidebar store={store} />);
    expect(folderNames()).toEqual(['Zeta', 'Alpha']);
    localStorage.removeItem('ankylock.sortOrder');
  });

  it('filters the tree by name from the header button until Escape', async () => {
    const { store } = setup();
    await store.createFolder('Projects', null, null);
    await store.createFolder('Clients', 'id-1' as FolderId, null);
    await store.createFolder('Zeta', null, null);
    const shown = (): string[] => Array.from(root.querySelectorAll('[data-folder-id]'), (el) => el.getAttribute('data-folder-id') ?? '');
    const field = (): HTMLInputElement | null => root.querySelector('input[role="searchbox"]');
    const type = (text: string): void => {
      const input = field();
      if (!input) throw new Error('no filter field');
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    mount(() => <Sidebar store={store} />);
    expect(shown()).toEqual(['id-1', 'id-3']);

    root.querySelector<HTMLButtonElement>('button[aria-label="Filter by name"]')?.click();
    expect(document.activeElement).toBe(field());
    type('CLI');
    // Projects opens to show the match inside it.
    expect(shown()).toEqual(['id-1', 'id-2']);
    type('nothing');
    expect(shown()).toEqual([]);
    expect(root.querySelector('[role="status"]')?.textContent).toBe('No names match.');

    field()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(field()).toBeNull();
    // The folder opened for the filter is closed again.
    expect(shown()).toEqual(['id-1', 'id-3']);
  });

  it('opens and focuses the filter when the shortcut asks', () => {
    const { store } = setup();
    const [requests, setRequests] = createSignal(0);
    mount(() => <Sidebar store={store} filterRequests={requests} />);
    expect(root.querySelector('input[role="searchbox"]')).toBeNull();
    setRequests(1);
    flush();
    expect(document.activeElement).toBe(root.querySelector('input[role="searchbox"]'));
  });
});

describe('TabBar', () => {
  it('opens new Untitled tabs and discards empty ones on close', async () => {
    const { store, storage } = setup();
    mount(() => <TabBar store={store} isEmptyAndUnmodified={() => true} />);
    (root.querySelector('[aria-label="New tab"]') as HTMLButtonElement).click();
    await waitFor(() => root.querySelector('[role="tab"]') !== null, 'new tab');
    expect(root.querySelector('[role="tab"]')?.textContent).toContain('Untitled-1');
    expect(root.querySelector('[role="tab"]')?.getAttribute('aria-selected')).toBe('true');

    (root.querySelector('[aria-label="Close tab"]') as HTMLButtonElement).click();
    await waitFor(async () => (await storage.getNote('id-1' as NoteId)) === null, 'note discarded');
    expect(root.querySelectorAll('[role="tab"]')).toHaveLength(0);
  });
});

describe('rounded corners', () => {
  it('draws fields, buttons and rows with the radius scale', () => {
    expect([tokens.radiusChip, tokens.radiusControl, tokens.radiusPanel]).toEqual(['6px', '8px', '12px']);
    // Drawn by the app: native controls would ignore the radius.
    for (const style of [fieldStyle, buttonStyle]) {
      expect(style).toMatchObject({ appearance: 'none', 'border-radius': tokens.radiusControl });
      expect(style.border).toContain('1px solid');
    }
    expect(itemStyle(0, {})['border-radius']).toBe(tokens.radiusControl);
  });
});
