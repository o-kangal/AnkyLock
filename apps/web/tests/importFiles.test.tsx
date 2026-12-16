import { render } from '@solidjs/web';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_NOTE_PLAINTEXT_BYTES, err, ok, type CategoryId, type FolderId, type NoteId } from '@ankylock/core';
import { TEXT_FIELD, noteName } from '@ankylock/sync';
import { buildExport } from '../src/export/buildExport.js';
import { decodeText, type ReadOutcome } from '../src/import/decodeText.js';
import {
  dropTargetAt,
  importFiles,
  importPlacement,
  type ImportCandidate,
  type NativeFileDrop,
  type NativeFileDrops,
  type Placement,
  type OpenReader,
} from '../src/import/importFiles.js';
import { AnkyLockApp, createDragDropManager, createRuntime, type Runtime } from '../src/index.js';
import { PASSPHRASE, TestVaults, expectOk, localSealer, setup, until } from './helpers.js';

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('decodeText', () => {
  it('reads UTF-8, drops a byte order mark and normalizes line endings', () => {
    expect(decodeText(utf8('çay\nşeker'))).toEqual({ ok: true, text: 'çay\nşeker' });
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, 0x61))).toEqual({ ok: true, text: 'a' });
    expect(decodeText(utf8('a\r\nb\rc\n'))).toEqual({ ok: true, text: 'a\nb\nc\n' });
    expect(decodeText(bytes())).toEqual({ ok: true, text: '' });
  });

  it('treats invalid UTF-8 and NUL bytes as binary', () => {
    expect(decodeText(bytes(0xff, 0xfe, 0x61))).toEqual({ ok: false, reason: 'binary' });
    expect(decodeText(bytes(0x89, 0x50, 0x4e, 0x47))).toEqual({ ok: false, reason: 'binary' });
    expect(decodeText(utf8('text\u0000more'))).toEqual({ ok: false, reason: 'binary' });
  });
});

describe('importPlacement', () => {
  async function tree() {
    const { store } = setup();
    expectOk(await store.createCategory('Work'));
    const work = 'id-1' as CategoryId;
    expectOk(await store.createFolder('Inbox', null, work));
    expectOk(await store.createFolder('Old', null, null));
    expectOk(await store.archiveFolder('id-3' as FolderId));
    return { store, work, inbox: 'id-2' as FolderId, old: 'id-3' as FolderId };
  }

  it('takes a folder with its category, and a category without a folder', async () => {
    const { store, work, inbox } = await tree();
    expect(importPlacement(store.state, { kind: 'folder', id: inbox })).toEqual({ folderId: inbox, categoryId: work });
    expect(importPlacement(store.state, { kind: 'category', id: work })).toEqual({ folderId: null, categoryId: work });
  });

  it('uses the view being looked at for the root, and nothing in views without a place', async () => {
    const { store, work, inbox } = await tree();
    store.select({ kind: 'folder', id: inbox });
    expect(importPlacement(store.state, { kind: 'root' })).toEqual({ folderId: inbox, categoryId: work });
    store.select({ kind: 'category', id: work });
    expect(importPlacement(store.state, { kind: 'root' })).toEqual({ folderId: null, categoryId: work });
    for (const id of ['system_all', 'system_uncategorized', 'system_archive', 'system_trash'] as const) {
      store.select({ kind: 'system', id });
      expect(importPlacement(store.state, { kind: 'root' })).toEqual({ folderId: null, categoryId: null });
    }
  });

  it('never files into an archived folder', async () => {
    const { store, old } = await tree();
    expect(importPlacement(store.state, { kind: 'folder', id: old })).toEqual({ folderId: null, categoryId: null });
    store.select({ kind: 'folder', id: old });
    expect(importPlacement(store.state, { kind: 'root' })).toEqual({ folderId: null, categoryId: null });
  });
});

/** Reads files from a table instead of a worker (jsdom has no Web Workers), logging each step. */
function fakeReader(contents: Map<File, Uint8Array>, log: string[] = []): OpenReader {
  return () => {
    log.push('open');
    return {
      read: async (file): Promise<ReadOutcome> => {
        log.push(`read ${file.name}`);
        const content = contents.get(file);
        return content ? decodeText(content) : { ok: false, reason: 'unreadable' };
      },
      close: () => void log.push('close'),
    };
  };
}

function textFile(name: string, content: Uint8Array, contents: Map<File, Uint8Array>): File {
  const file = new File([content as BlobPart], name);
  contents.set(file, content);
  return file;
}

describe('dropTargetAt', () => {
  it('finds the folder or category row under a point, else the top of the view', () => {
    document.body.innerHTML = '<div data-folder-id="f1"><span id="in-folder"></span></div><div data-category-id="c1"><b id="in-category"></b></div><p id="elsewhere"></p>';
    expect(dropTargetAt(document.getElementById('in-folder'))).toEqual({ kind: 'folder', id: 'f1' });
    expect(dropTargetAt(document.getElementById('in-category'))).toEqual({ kind: 'category', id: 'c1' });
    expect(dropTargetAt(document.getElementById('elsewhere'))).toEqual({ kind: 'root' });
    expect(dropTargetAt(null)).toEqual({ kind: 'root' });
    document.body.replaceChildren();
  });
});

describe('importFiles', () => {
  it('imports each readable file in order and reports the rest with a reason', async () => {
    const contents = new Map<File, Uint8Array>();
    const big = new File([new Uint8Array(MAX_NOTE_PLAINTEXT_BYTES + 1)], 'huge.log');
    const candidates: ImportCandidate[] = [
      { name: 'a.ts', file: textFile('a.ts', utf8('const a = 1;'), contents) },
      { name: 'photo.png', file: textFile('photo.png', bytes(0x89, 0x50, 0x4e, 0x47, 0), contents) },
      { name: 'huge.log', file: big },
      { name: 'project', directory: true },
      { name: 'locked.txt', problem: 'unreadable' },
      { name: 'gone.txt', load: () => Promise.reject(new Error('no longer dropped')) },
      { name: 'fails.txt', file: textFile('fails.txt', utf8('x'), contents) },
      { name: 'b.md', load: async () => textFile('b.md', utf8('# B'), contents) },
    ];
    const created: { name: string; text: string; placement: Placement }[] = [];
    const log: string[] = [];
    const report = await importFiles(candidates, { folderId: null, categoryId: null }, {
      openReader: fakeReader(contents, log),
      importNote: async (name, text, placement) => {
        log.push(`note ${name}`);
        if (name === 'fails.txt') return err('ERR_STORAGE', 'disk full');
        created.push({ name, text, placement });
        return ok(`note-${created.length}` as NoteId);
      },
    });
    expect(created.map((c) => [c.name, c.text])).toEqual([
      ['a.ts', 'const a = 1;'],
      ['b.md', '# B'],
    ]);
    expect(report.imported).toEqual(['note-1', 'note-2']);
    expect(report.skipped).toEqual([
      { name: 'photo.png', reason: 'binary' },
      { name: 'huge.log', reason: 'tooLarge' },
      { name: 'project', reason: 'directory' },
      { name: 'locked.txt', reason: 'unreadable' },
      { name: 'gone.txt', reason: 'unreadable' },
      { name: 'fails.txt', reason: 'failed' },
    ]);
    // One file at a time: each is read and saved before the next is read; the oversized file is
    // never read, and one reader serves the whole drop.
    expect(log).toEqual(['open', 'read a.ts', 'note a.ts', 'read photo.png', 'read fails.txt', 'note fails.txt', 'read b.md', 'note b.md', 'close']);
  });

  it('opens no reader when nothing needs reading', async () => {
    const log: string[] = [];
    const report = await importFiles([{ name: 'src', directory: true }], { folderId: null, categoryId: null }, {
      openReader: fakeReader(new Map(), log),
      importNote: async () => ok('n' as NoteId),
    });
    expect(report.skipped).toEqual([{ name: 'src', reason: 'directory' }]);
    expect(log).toEqual([]);
  });
});

describe('Runtime.importNote', () => {
  const runtimes: Runtime[] = [];
  afterEach(async () => {
    await Promise.all(runtimes.splice(0).map((r) => r.lock()));
  });

  it('creates a named, filed note whose text is saved like typed text', async () => {
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer(), runExport: buildExport });
    runtimes.push(runtime);
    await runtime.init();
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    expectOk(await runtime.store.createCategory('Work'));
    const work = runtime.store.state.categories[0]?.id as CategoryId;
    expectOk(await runtime.store.createFolder('Scripts', null, work));
    const scripts = runtime.store.state.folders[0]?.id as FolderId;

    const name = `${'x'.repeat(120)}.sh`;
    const created = await runtime.importNote(name, '#!/bin/sh\necho hi\n', { folderId: scripts, categoryId: work });
    if (!created.ok) throw new Error(created.error.message);
    const note = runtime.store.state.notes[created.value];
    expect(note).toMatchObject({ folderId: scripts, categoryId: work, isEphemeral: false, deletedAt: null });
    expect(note?.title).toHaveLength(100);
    expect(runtime.store.state.tabs).toHaveLength(0);

    // Reopened from storage: the text and the name were saved.
    const doc = await runtime.openDoc(created.value);
    expect(doc.getText(TEXT_FIELD).toString()).toBe('#!/bin/sh\necho hi\n');
    expect(noteName(doc)).toBe('x'.repeat(100));
  });
});

/** A drag event carrying files from the OS; jsdom has no DataTransfer. */
function fileDrop(
  type: 'dragover' | 'drop',
  entries: readonly ({ readonly file: File } | { readonly directory: string })[],
  // WebKitGTK: a URI list while dragging, the files only in `files` once dropped.
  engine: 'standard' | 'webkitgtk' = 'standard',
): DragEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  if (engine === 'webkitgtk') {
    const files = entries.flatMap((entry) => ('file' in entry ? [entry.file] : []));
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['text/uri-list'], items: [], files, dropEffect: 'none', getData: () => '' } });
    return event;
  }
  const items = entries.map((entry) =>
    'file' in entry
      ? { kind: 'file', getAsFile: () => entry.file, webkitGetAsEntry: () => ({ isDirectory: false, name: entry.file.name }) }
      : { kind: 'file', getAsFile: () => null, webkitGetAsEntry: () => ({ isDirectory: true, name: entry.directory }) },
  );
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], items, files: [], dropEffect: 'none', getData: () => '' } });
  return event;
}

describe('dropping files on sidebar rows', () => {
  it('hands files to the import, never moving anything in the tree', async () => {
    const { store } = setup();
    expectOk(await store.createFolder('Inbox', null, null));
    expectOk(await store.createTab());
    const before = JSON.stringify(store.state);
    const dropped: unknown[] = [];
    const dnd = createDragDropManager(store, () => undefined, (candidates, target) => dropped.push({ candidates, target }));
    const target = dnd.dropTarget({ kind: 'folder', id: 'id-1' as FolderId });
    const over = fileDrop('dragover', []);
    (target.onDragOver as (e: DragEvent) => void)(over);
    expect(over.defaultPrevented).toBe(true);

    const file = new File(['x'], 'x.txt');
    (target.onDrop as (e: DragEvent) => void)(fileDrop('drop', [{ file }, { directory: 'src' }]));
    expect(dropped).toEqual([
      {
        candidates: [
          { name: 'x.txt', file },
          { name: 'src', directory: true },
        ],
        target: { kind: 'folder', id: 'id-1' },
      },
    ]);
    await Promise.resolve();
    expect(JSON.stringify(store.state)).toBe(before);
  });

  it('ignores file drags without an import handler', () => {
    const { store } = setup();
    const dnd = createDragDropManager(store, () => undefined);
    const over = fileDrop('dragover', []);
    (dnd.dropTarget({ kind: 'root' }).onDragOver as (e: DragEvent) => void)(over);
    expect(over.defaultPrevented).toBe(false);
  });
});

describe('importing in the app', () => {
  let dispose: (() => void) | undefined;
  afterEach(() => {
    dispose?.();
    document.body.replaceChildren();
  });

  async function app(nativeFileDrops?: NativeFileDrops) {
    const contents = new Map<File, Uint8Array>();
    const runtime = createRuntime({ vaults: new TestVaults(), sealer: localSealer(), openReader: fakeReader(contents) });
    const root = document.createElement('div');
    document.body.append(root);
    dispose = render(() => <AnkyLockApp runtime={runtime} {...(nativeFileDrops ? { nativeFileDrops } : {})} />, root);
    await until(() => runtime.status() === 'uninitialized', 'vault list');
    expect(await runtime.createVault('Personal', PASSPHRASE)).toBeNull();
    await until(() => document.querySelector('[data-testid="workspace"]') !== null, 'workspace');
    return { runtime, contents };
  }

  const activeTitle = (runtime: Runtime): string | null | undefined => {
    const tab = runtime.store.state.tabs[runtime.store.state.activeTabIndex];
    return tab ? runtime.store.state.notes[tab.noteId]?.title : undefined;
  };

  it('imports files dropped on the window, opens the last one and lists the skipped ones', async () => {
    const { runtime, contents } = await app();
    const files = [textFile('one.txt', utf8('first'), contents), textFile('two.py', utf8('print(2)'), contents)];
    const binary = textFile('logo.png', bytes(0x89, 0x50, 0, 0), contents);
    document
      .querySelector('[data-testid="workspace"]')
      ?.dispatchEvent(fileDrop('drop', [{ file: files[0]! }, { file: binary }, { file: files[1]! }, { directory: 'src' }]));

    await until(() => activeTitle(runtime) === 'two.py', 'last import open');
    expect(Object.values(runtime.store.state.notes).map((n) => n.title).sort()).toEqual(['one.txt', 'two.py']);
    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('logo.png: not a text file');
    expect(alert?.textContent).toContain('src: folders are not imported');
    (Array.from(alert?.querySelectorAll('button') ?? []).find((b) => b.textContent === 'Dismiss') as HTMLButtonElement).click();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('imports a file dropped on the editor instead of pasting it into the open note', async () => {
    const { runtime, contents } = await app();
    expectOk(await runtime.store.createTab());
    const open = runtime.store.state.tabs[0]?.noteId as NoteId;
    await until(() => document.querySelector('.cm-content') !== null, 'editor');
    document.querySelector('.cm-content')?.dispatchEvent(fileDrop('drop', [{ file: textFile('drop.txt', utf8('dropped'), contents) }]));

    await until(() => activeTitle(runtime) === 'drop.txt', 'imported note open');
    expect((await runtime.openDoc(open)).getText(TEXT_FIELD).toString()).toBe('');
  });

  it('takes files the way WebKitGTK reports them, so the window never opens the file', async () => {
    const { runtime, contents } = await app();
    const workspace = document.querySelector('[data-testid="workspace"]');
    const over = fileDrop('dragover', [], 'webkitgtk');
    workspace?.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);

    const drop = fileDrop('drop', [{ file: textFile('profile.md', utf8('# Profil\nTürkçe'), contents) }], 'webkitgtk');
    document.querySelector('[data-testid="workspace"]')?.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    await until(() => activeTitle(runtime) === 'profile.md', 'imported note open');
    const tab = runtime.store.state.tabs[runtime.store.state.activeTabIndex];
    expect((await runtime.openDoc(tab?.noteId as NoteId)).getText(TEXT_FIELD).toString()).toBe('# Profil\nTürkçe');
  });

  it('leaves a dropped link without files to the editor', async () => {
    const { runtime } = await app();
    expectOk(await runtime.store.createTab());
    await until(() => document.querySelector('.cm-content') !== null, 'editor');
    const drop = fileDrop('drop', [], 'webkitgtk');
    document.querySelector('.cm-content')?.dispatchEvent(drop);
    expect(Object.keys(runtime.store.state.notes)).toHaveLength(1);
  });

  it('imports a native drop (the desktop app) into the folder row under the pointer', async () => {
    let handlers: Parameters<NativeFileDrops>[0] | undefined;
    let stopped = false;
    const { runtime, contents } = await app((h) => {
      handlers = h;
      return () => {
        stopped = true;
      };
    });
    expectOk(await runtime.store.createFolder('Inbox', null, null));
    const inbox = runtime.store.state.folders[0]?.id as FolderId;
    await until(() => document.querySelector(`[data-folder-id="${inbox}"]`) !== null, 'folder row');
    const row = document.querySelector(`[data-folder-id="${inbox}"]`);
    const points: [number, number][] = [];
    // jsdom has no layout; the pointer is "over" the folder row.
    document.elementFromPoint = (x: number, y: number) => (points.push([x, y]), row);

    handlers?.hover(true);
    const highlighted = (): boolean => document.querySelector('[data-testid="drop-highlight"]') !== null;
    await until(highlighted, 'highlight');
    const drop: NativeFileDrop = { x: 40, y: 80, candidates: async () => [{ name: 'todo.txt', file: textFile('todo.txt', utf8('- milk'), contents) }] };
    handlers?.drop(drop);
    await until(() => activeTitle(runtime) === 'todo.txt', 'imported note open');
    expect(points).toEqual([[40, 80]]);
    const tab = runtime.store.state.tabs[runtime.store.state.activeTabIndex];
    expect(runtime.store.state.notes[tab?.noteId as NoteId]?.folderId).toBe(inbox);
    expect(highlighted()).toBe(false);

    dispose?.();
    dispose = undefined;
    expect(stopped).toBe(true);
  });

  it('opens the folder an import went into, with its parents, so the new note shows in the tree', async () => {
    let handlers: Parameters<NativeFileDrops>[0] | undefined;
    const { runtime, contents } = await app((h) => {
      handlers = h;
      return () => undefined;
    });
    expectOk(await runtime.store.createFolder('Projects', null, null));
    const projects = runtime.store.state.folders[0]?.id as FolderId;
    expectOk(await runtime.store.createFolder('Scripts', projects, null));
    const scripts = runtime.store.state.folders.find((f) => f.name === 'Scripts')?.id as FolderId;
    await until(() => document.querySelector(`[data-folder-id="${projects}"]`) !== null, 'folder row');
    expect(document.querySelector(`[data-folder-id="${scripts}"]`)).toBeNull();

    // Dropped where Scripts would be: the tree has no layout in jsdom, so the point names it.
    const spot = document.createElement('div');
    spot.setAttribute('data-folder-id', scripts);
    document.elementFromPoint = () => spot;
    handlers?.drop({ x: 1, y: 1, candidates: async () => [{ name: 'deploy.sh', file: textFile('deploy.sh', utf8('echo hi'), contents) }] });

    await until(() => activeTitle(runtime) === 'deploy.sh', 'imported note open');
    const note = runtime.store.state.tabs[runtime.store.state.activeTabIndex]?.noteId as NoteId;
    await until(() => document.querySelector(`[data-note-id="${note}"]`) !== null, 'note row in the tree');
    expect(document.querySelector(`[data-folder-id="${projects}"]`)?.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector(`[data-folder-id="${scripts}"]`)?.getAttribute('aria-expanded')).toBe('true');
  });

  it('imports into a folder from its menu through the file picker', async () => {
    const { runtime, contents } = await app();
    expectOk(await runtime.store.createFolder('Inbox', null, null));
    const inbox = runtime.store.state.folders[0]?.id as FolderId;
    await until(() => document.querySelector(`[data-folder-id="${inbox}"]`) !== null, 'folder row');
    const input = document.querySelector('[data-testid="import-input"]') as HTMLInputElement;
    let picked = 0;
    input.addEventListener('click', (event) => {
      event.preventDefault();
      picked++;
    });

    document.querySelector(`[data-folder-id="${inbox}"]`)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    await until(() => document.querySelector('[role="menu"]') !== null, 'menu');
    (Array.from(document.querySelectorAll('[role="menuitem"]')).find((b) => b.textContent === 'Import files…') as HTMLButtonElement).click();
    expect(picked).toBe(1);

    Object.defineProperty(input, 'files', { configurable: true, value: [textFile('notes.md', utf8('# Notes'), contents)] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => activeTitle(runtime) === 'notes.md', 'imported note open');
    const tab = runtime.store.state.tabs[runtime.store.state.activeTabIndex];
    expect(runtime.store.state.notes[tab?.noteId as NoteId]?.folderId).toBe(inbox);
  });
});
