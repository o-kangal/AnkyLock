import { createContext, useContext } from 'solid-js';
import { MAX_NOTE_PLAINTEXT_BYTES, type CategoryId, type FolderId, type NoteId, type Result } from '@ankylock/core';
import type { DropTarget } from '../dnd/dragDropManager.js';
import type { WorkspaceState } from '../stores/workspaceStore.js';
import { t, type MessageKey } from '../i18n/index.js';
import type { ReadOutcome } from './decodeText.js';

export type SkipReason = 'tooLarge' | 'binary' | 'directory' | 'unreadable' | 'failed';

/**
 * A dropped or picked entry: a file to read, a file the desktop host hands over only when its turn
 * comes (`load`), a directory (not imported), or an entry the host already found it cannot import.
 */
export type ImportCandidate =
  | { readonly name: string; readonly file: File }
  | { readonly name: string; readonly load: () => Promise<File> }
  | { readonly name: string; readonly directory: true }
  | { readonly name: string; readonly problem: SkipReason };

export interface ImportReport {
  /** In the order given; the last one is opened. */
  readonly imported: readonly NoteId[];
  readonly skipped: readonly { readonly name: string; readonly reason: SkipReason }[];
}

/** Where imported notes go. */
export interface Placement {
  readonly folderId: FolderId | null;
  readonly categoryId: CategoryId | null;
}

/** Creates a named note with this text in place (`Runtime.importNote`). */
export type ImportNote = (name: string, text: string, placement: Placement) => Promise<Result<NoteId>>;

/** Reads files as text off the main thread, one at a time, until closed. */
export interface TextReader {
  read(file: File): Promise<ReadOutcome>;
  close(): void;
}
export type OpenReader = () => TextReader;

const NOWHERE: Placement = { folderId: null, categoryId: null };

/**
 * Resolves a drop target the way dropping a note there would: a live folder takes the note with
 * its category, a category takes it with no folder, and anything else means the top of the view
 * being looked at. Views that cannot hold new notes (All Notes, Uncategorized, Archive, Trash, an
 * archived or trashed folder) get no folder and no category.
 */
export function importPlacement(state: WorkspaceState, target: DropTarget): Placement {
  const inFolder = (id: FolderId): Placement | null => {
    const folder = state.folders.find((f) => f.id === id);
    return folder && folder.deletedAt === null && !folder.isArchived ? { folderId: folder.id, categoryId: folder.categoryId } : null;
  };
  const inCategory = (id: CategoryId): Placement | null => (state.categories.some((c) => c.id === id) ? { folderId: null, categoryId: id } : null);
  const atView = (): Placement => {
    const { selection } = state;
    if (selection.kind === 'folder') return inFolder(selection.id) ?? NOWHERE;
    if (selection.kind === 'category') return inCategory(selection.id) ?? NOWHERE;
    return NOWHERE;
  };
  if (target.kind === 'folder') return inFolder(target.id) ?? atView();
  if (target.kind === 'category') return inCategory(target.id) ?? atView();
  return atView();
}

/**
 * Whether a drag may carry files from outside the app (not a sidebar row or tab). WebKitGTK, the
 * Linux desktop app's engine, lists files dragged from a file manager as `text/uri-list` until
 * they are dropped, so that counts too; a drop that turns out to hold no files imports nothing.
 */
export const isFileDrag = (data: DataTransfer | null): boolean =>
  data !== null && (data.types.includes('Files') || data.types.includes('text/uri-list'));

/** The files and directories of a drop; directories are told apart where the browser can. */
export function dropCandidates(data: DataTransfer): ImportCandidate[] {
  const candidates: ImportCandidate[] = [];
  for (const item of Array.from(data.items)) {
    if (item.kind !== 'file') continue;
    // Not in every engine; without it a directory fails to read and is reported as unreadable.
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    if (entry?.isDirectory) {
      candidates.push({ name: entry.name, directory: true });
      continue;
    }
    const file = item.getAsFile();
    if (file) candidates.push({ name: file.name, file });
  }
  // Engines without `items` for dropped files still list them in `files`.
  return candidates.length > 0 ? candidates : fileCandidates(Array.from(data.files));
}

export const fileCandidates = (files: Iterable<File>): ImportCandidate[] => Array.from(files, (file) => ({ name: file.name, file }));

/** The file of a candidate, loading it from the desktop host if needed; null when it can't be had. */
async function fileOf(candidate: { readonly file: File } | { readonly load: () => Promise<File> }): Promise<File | null> {
  if ('file' in candidate) return candidate.file;
  try {
    return await candidate.load();
  } catch {
    return null;
  }
}

/**
 * Imports files as notes, each named after its file (extension included, so highlighting picks
 * the language). One file at a time is loaded, read and turned into a note before the next, so
 * a large drop never holds more than one file in memory. Files over the note size limit are
 * skipped before reading, and each failure is reported without stopping the others.
 */
export async function importFiles(
  candidates: readonly ImportCandidate[],
  placement: Placement,
  deps: { readonly openReader: OpenReader; readonly importNote: ImportNote },
): Promise<ImportReport> {
  const skipped: { name: string; reason: SkipReason }[] = [];
  const imported: NoteId[] = [];
  let reader: TextReader | null = null;
  try {
    for (const candidate of candidates) {
      const skip = (reason: SkipReason): void => {
        skipped.push({ name: candidate.name, reason });
      };
      if ('directory' in candidate) {
        skip('directory');
        continue;
      }
      if ('problem' in candidate) {
        skip(candidate.problem);
        continue;
      }
      const file = await fileOf(candidate);
      if (!file) {
        skip('unreadable');
        continue;
      }
      if (file.size > MAX_NOTE_PLAINTEXT_BYTES) {
        skip('tooLarge');
        continue;
      }
      reader ??= deps.openReader();
      const outcome = await reader.read(file);
      if (!outcome.ok) {
        skip(outcome.reason);
        continue;
      }
      const created = await deps.importNote(candidate.name, outcome.text, placement);
      if (created.ok) imported.push(created.value);
      else skip('failed');
    }
  } finally {
    reader?.close();
  }
  return { imported, skipped };
}

/**
 * A Dedicated Web Worker that reads one file per request (AGENTS.md: no heavy work on the main
 * thread). Requests carry an id, so a reply always finds its own request.
 */
export const openWorkerReader: OpenReader = () => {
  const worker = new Worker(new URL('./importWorker.ts', import.meta.url), { type: 'module' });
  const pending = new Map<number, { resolve: (outcome: ReadOutcome) => void; reject: (error: Error) => void }>();
  let next = 0;
  worker.addEventListener('message', (event: MessageEvent<{ readonly id: number; readonly outcome: ReadOutcome }>) => {
    pending.get(event.data.id)?.resolve(event.data.outcome);
    pending.delete(event.data.id);
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message || t('import.failed')));
    pending.clear();
  });
  return {
    read(file) {
      const id = next++;
      return new Promise<ReadOutcome>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, file });
      });
    },
    close() {
      worker.terminate();
    },
  };
};

const REASONS: Record<SkipReason, MessageKey> = {
  tooLarge: 'import.tooLarge',
  binary: 'import.binary',
  directory: 'import.directory',
  unreadable: 'import.unreadable',
  failed: 'import.notSaved',
};

/** One line per skipped file, in the user's language. */
export const skippedLines = (report: ImportReport): string[] =>
  report.skipped.map((s) => t('import.skippedFile', { name: s.name, reason: t(REASONS[s.reason]) }));

/** A drop the page never saw as a DOM event (the desktop app takes OS file drops natively). */
export interface NativeFileDrop {
  /** Where it landed, in CSS pixels of the page. */
  readonly x: number;
  readonly y: number;
  readonly candidates: () => Promise<readonly ImportCandidate[]>;
}

/** Subscribes to native file drags over the window; returns the unsubscribe. */
export type NativeFileDrops = (handlers: {
  readonly hover: (over: boolean) => void;
  readonly drop: (drop: NativeFileDrop) => void;
}) => () => void;

/** The tree row under a point: a folder or category row, else the top of the view. */
export function dropTargetAt(element: Element | null): DropTarget {
  const folder = element?.closest('[data-folder-id]')?.getAttribute('data-folder-id');
  if (folder) return { kind: 'folder', id: folder as FolderId };
  const category = element?.closest('[data-category-id]')?.getAttribute('data-category-id');
  if (category) return { kind: 'category', id: category as CategoryId };
  return { kind: 'root' };
}

/** Supplied by the workspace: imports into a target, from the file picker or from a drop. */
export interface ImportActions {
  pick(target: DropTarget): void;
  drop(candidates: readonly ImportCandidate[], target: DropTarget): void;
}
export const ImportContext = createContext<ImportActions | null>(null);
export const useImport = (): ImportActions | null => useContext(ImportContext);
