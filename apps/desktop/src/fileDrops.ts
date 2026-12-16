import { invoke } from '@tauri-apps/api/core';
import type { UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import type { ImportCandidate, NativeFileDrops } from '@ankylock/web/workspace';

/** What the host reports for each dropped path (`import_dropped_entries`). */
interface DroppedEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: 'file' | 'directory' | 'tooLarge' | 'unreadable';
}

/** `instanceof` fails for buffers made in another realm, so the type tag decides. */
const isArrayBuffer = (value: unknown): value is ArrayBuffer => Object.prototype.toString.call(value) === '[object ArrayBuffer]';

const KINDS: readonly string[] = ['file', 'directory', 'tooLarge', 'unreadable'];

function isDroppedEntry(value: unknown): value is DroppedEntry {
  if (typeof value !== 'object' || value === null) return false;
  const { path, name, kind } = value as Record<string, unknown>;
  return typeof path === 'string' && typeof name === 'string' && typeof kind === 'string' && KINDS.includes(kind);
}

/** The subset of the webview's drag-and-drop events this needs; physical pixels. */
export type DragDropPayload =
  | { readonly type: 'enter'; readonly paths: readonly string[] }
  | { readonly type: 'over' }
  | { readonly type: 'drop'; readonly paths: readonly string[]; readonly position: { readonly x: number; readonly y: number } }
  | { readonly type: 'leave' };

export interface FileDropDeps {
  readonly listen: (handler: (payload: DragDropPayload) => void) => Promise<UnlistenFn>;
  readonly invoke: (command: string, args: Record<string, unknown>) => Promise<unknown>;
  readonly scale: () => number;
}

/**
 * Pixels per CSS pixel in drop positions. Tauri calls them physical, but on Linux they come from
 * GTK unscaled, already in CSS pixels; elsewhere they are physical.
 */
export const dropPositionScale = (userAgent: string, devicePixelRatio: number): number =>
  /Linux/.test(userAgent) && !/Android/.test(userAgent) ? 1 : devicePixelRatio;

const tauriDeps: FileDropDeps = {
  listen: (handler) => getCurrentWebview().onDragDropEvent((event) => handler(event.payload)),
  invoke: (command, args) => invoke(command, args),
  scale: () => dropPositionScale(navigator.userAgent, window.devicePixelRatio),
};

/**
 * What was dropped, as told by the host, which only lets the page read the last drop's paths,
 * each once. A file's bytes are fetched only when the import gets to it (`load`).
 */
async function candidatesOf(paths: readonly string[], deps: FileDropDeps): Promise<ImportCandidate[]> {
  const raw = await deps.invoke('import_dropped_entries', { paths });
  if (!Array.isArray(raw) || !raw.every(isDroppedEntry)) throw new Error('Unexpected reply from import_dropped_entries.');
  return raw.map((entry): ImportCandidate => {
    if (entry.kind === 'directory') return { name: entry.name, directory: true };
    if (entry.kind !== 'file') return { name: entry.name, problem: entry.kind };
    return {
      name: entry.name,
      load: async () => {
        const bytes = await deps.invoke('import_read_dropped', { path: entry.path });
        if (!isArrayBuffer(bytes)) throw new Error('Unexpected reply from import_read_dropped.');
        return new File([bytes], entry.name);
      },
    };
  });
}

/**
 * OS file drops on the desktop window. WebKitGTK shows a drag of files from a file manager to the
 * page but never hands it the files on drop, so Tauri takes the drop and the files are read
 * through the host.
 */
export function tauriFileDrops(deps: FileDropDeps = tauriDeps): NativeFileDrops {
  return ({ hover, drop }) => {
    let stopped = false;
    let unlisten: UnlistenFn | null = null;
    void deps
      .listen((payload) => {
        if (payload.type === 'enter' || payload.type === 'over') hover(true);
        else if (payload.type === 'leave') hover(false);
        else {
          hover(false);
          const scale = deps.scale();
          const paths = payload.paths;
          drop({ x: payload.position.x / scale, y: payload.position.y / scale, candidates: () => candidatesOf(paths, deps) });
        }
      })
      .then((stop) => {
        if (stopped) stop();
        else unlisten = stop;
      });
    return () => {
      stopped = true;
      unlisten?.();
    };
  };
}
