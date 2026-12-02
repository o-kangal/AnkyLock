export const SYSTEM_ALL = 'system_all';
export const SYSTEM_ARCHIVE = 'system_archive';
export const SYSTEM_TRASH = 'system_trash';
/** What belongs to no category: root folders (with their subtrees) and loose notes without one. */
export const SYSTEM_UNCATEGORIZED = 'system_uncategorized';

export const SYSTEM_CATEGORY_IDS = [SYSTEM_ALL, SYSTEM_UNCATEGORIZED, SYSTEM_ARCHIVE, SYSTEM_TRASH] as const;
export type SystemCategoryId = (typeof SYSTEM_CATEGORY_IDS)[number];

/** System categories are views (all, uncategorized, archived, trashed), not containers: nothing is assigned to them. */
export function isSystemCategoryId(id: string): id is SystemCategoryId {
  return (SYSTEM_CATEGORY_IDS as readonly string[]).includes(id);
}

/** All Notes and Uncategorized show live items, so new folders and moved items can land there; Archive and Trash can't. */
export function isLiveSystemView(id: SystemCategoryId): boolean {
  return id === SYSTEM_ALL || id === SYSTEM_UNCATEGORIZED;
}

export const DEFAULT_RETENTION_DAYS = 28;
/** 0 means manual purge only; otherwise retention must be within 1..=365 days. */
export const MAX_RETENTION_DAYS = 365;
export const MS_PER_DAY = 86_400_000;

export const MAX_FOLDER_DEPTH = 3;

/** BR-NOTE-02: local edits are batched for this long before being encrypted and sent. */
export const SYNC_DEBOUNCE_MS = 150;

/** BR-NOTE-03: display titles fall back to this many leading characters of line 1. */
export const TITLE_FALLBACK_LENGTH = 40;

/** A name the user gives a note is cut to this many characters (also the export file name limit). */
export const MAX_NOTE_NAME_LENGTH = 100;

/** BR-HIER-02: custom category names are 1..=50 characters after trimming. */
export const MAX_CATEGORY_NAME_LENGTH = 50;

/** BR-NOTE-04: maximum plaintext size of one note, in UTF-8 bytes. */
export const MAX_NOTE_PLAINTEXT_BYTES = 10 * 1024 * 1024;
