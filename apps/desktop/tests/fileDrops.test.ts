import { describe, expect, it, vi } from 'vitest';
import type { ImportCandidate, NativeFileDrop } from '@ankylock/web/workspace';
import { dropPositionScale, tauriFileDrops, type DragDropPayload, type FileDropDeps } from '../src/fileDrops.js';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: vi.fn() }));

function fakeHost(files: Record<string, string>) {
  let emit: (payload: DragDropPayload) => void = () => undefined;
  const calls: string[] = [];
  const deps: FileDropDeps = {
    listen: async (handler) => {
      emit = handler;
      return () => {
        emit = () => undefined;
      };
    },
    invoke: async (command, args) => {
      calls.push(command);
      if (command === 'import_dropped_entries') {
        return [
          { path: '/home/u/notes.md', name: 'notes.md', kind: 'file' },
          { path: '/home/u/src', name: 'src', kind: 'directory' },
          { path: '/home/u/huge.log', name: 'huge.log', kind: 'tooLarge' },
          { path: '/home/u/gone.txt', name: 'gone.txt', kind: 'file' },
        ];
      }
      const text = files[args['path'] as string];
      if (text === undefined) throw new Error('missing');
      return new TextEncoder().encode(text).buffer;
    },
    scale: () => 2,
  };
  return { deps, calls, emit: (payload: DragDropPayload) => emit(payload) };
}

describe('dropPositionScale', () => {
  it('takes Linux drop positions as CSS pixels, others as physical pixels', () => {
    expect(dropPositionScale('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15', 2)).toBe(1);
    expect(dropPositionScale('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 2)).toBe(2);
    expect(dropPositionScale('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/120.0', 1.5)).toBe(1.5);
  });
});

describe('tauriFileDrops', () => {
  it('shows the hover, then turns the drop into import candidates at CSS pixels', async () => {
    const host = fakeHost({ '/home/u/notes.md': '# Notes' });
    const hovers: boolean[] = [];
    const drops: NativeFileDrop[] = [];
    const stop = tauriFileDrops(host.deps)({ hover: (over) => hovers.push(over), drop: (d) => drops.push(d) });
    await Promise.resolve();

    host.emit({ type: 'enter', paths: ['/home/u/notes.md'] });
    host.emit({ type: 'leave' });
    host.emit({ type: 'drop', paths: ['/home/u/notes.md', '/home/u/src', '/home/u/huge.log', '/home/u/gone.txt'], position: { x: 300, y: 120 } });
    expect(hovers).toEqual([true, false, false]);
    expect(drops).toHaveLength(1);
    expect([drops[0]?.x, drops[0]?.y]).toEqual([150, 60]);
    // Nothing is read until the workspace asks.
    expect(host.calls).toEqual([]);

    const candidates: readonly ImportCandidate[] = (await drops[0]?.candidates()) ?? [];
    const kind = (c: ImportCandidate): string => ('load' in c ? 'load' : 'file' in c ? 'file' : 'directory' in c ? 'directory' : c.problem);
    expect(candidates.map((c) => [kind(c), c.name])).toEqual([
      ['load', 'notes.md'],
      ['directory', 'src'],
      ['tooLarge', 'huge.log'],
      ['load', 'gone.txt'],
    ]);
    // Bytes are asked for only when a file's turn comes.
    expect(host.calls).toEqual(['import_dropped_entries']);
    const load = (c: ImportCandidate | undefined): Promise<File> => (c && 'load' in c ? c.load() : Promise.reject(new Error('no load')));
    expect(await (await load(candidates[0])).text()).toBe('# Notes');
    expect(host.calls).toEqual(['import_dropped_entries', 'import_read_dropped']);
    await expect(load(candidates[3])).rejects.toThrow('missing');

    stop();
    host.emit({ type: 'enter', paths: [] });
    expect(hovers).toHaveLength(3);
  });

  it('refuses an unexpected reply from the host', async () => {
    const deps: FileDropDeps = { ...fakeHost({}).deps, invoke: async () => [{ path: 1 }] };
    let dropped: NativeFileDrop | undefined;
    let emit: (p: DragDropPayload) => void = () => undefined;
    tauriFileDrops({ ...deps, listen: async (h) => ((emit = h), () => undefined) })({ hover: () => undefined, drop: (d) => (dropped = d) });
    await Promise.resolve();
    emit({ type: 'drop', paths: ['/x'], position: { x: 0, y: 0 } });
    await expect(dropped?.candidates()).rejects.toThrow('Unexpected reply');
  });
});
