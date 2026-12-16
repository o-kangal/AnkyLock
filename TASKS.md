# TASKS.md - AnkyLock MVP Implementation Plan

## Plan Architecture & Prerequisites
- Execution Strategy: Monorepo setup -> Core types & Crypto -> Storage adapters & SQLite migrations -> Sync relay & CRDT pipeline -> CodeMirror 6 UI & Tree -> Tauri integration & E2E verification.
- Prerequisites: Node.js 20+, pnpm 12+, Rust 1.80+ with `wasm32-unknown-unknown` target, and native WebKit dependencies installed.

---

## Ordered Task Breakdown

### Task 1: Monorepo Workspace & Configuration Setup
- **Status:** ✅ Completed (2026-10-13)
- **Type:** Setup
- **Read-Only Context Files:** `AGENTS.md`
- **Target Files (Create/Modify):**
  - `package.json`
  - `pnpm-workspace.yaml`
  - `tsconfig.base.json`
  - `Cargo.toml`
  - `.gitignore`
- **Step-by-Step Instructions:**
  1. Configure `pnpm-workspace.yaml` declaring packages: `apps/*` and `packages/*`.
  2. Setup root `package.json` with scripts for `typecheck`, `lint`, `test`, and `build` using pnpm recursive filters (`-r`).
  3. Initialize base TypeScript configuration with strict mode (`strict: true`, `noImplicitAny: true`, `exactOptionalPropertyTypes: true`).
  4. Setup root `Cargo.toml` workspace declaring `apps/desktop/src-tauri` and `apps/relay`.
- **Verification:**
``` bash
pnpm install && pnpm install --frozen-lockfile && cargo check --workspace
``` 

---

### Task 2: Core Domain Types, Enums & State Machine Contracts
- **Status:** ✅ Completed (2026-10-13)
- **Type:** Schema/Types
- **Read-Only Context Files:** `AGENTS.md`
- **Target Files (Create/Modify):**
  - `packages/core/package.json`
  - `packages/core/src/constants.ts`
  - `packages/core/src/types/entities.ts`
  - `packages/core/src/types/crypto.ts`
  - `packages/core/src/state/noteLifecycle.ts`
  - `packages/core/src/index.ts`
- **Step-by-Step Instructions:**
  1. Define singleton constants in `constants.ts`: `SYSTEM_ALL = 'system_all'`, `SYSTEM_ARCHIVE = 'system_archive'`, `SYSTEM_TRASH = 'system_trash'`, `DEFAULT_RETENTION_DAYS = 28`, `MAX_FOLDER_DEPTH = 3`.
  2. Define strictly-typed entity interfaces in `entities.ts`: `Category`, `Folder`, `Note`, `NoteContent`, and `SyncOutboxEntry`. Prevent `any`.
  3. Define `EncryptedPayload` interface in `crypto.ts`: `{ iv: string; ciphertext: string; tag: string }`.
  4. Implement `noteLifecycle.ts` pure transition reducer enforcing rules: `EPHEMERAL` -> `ORGANIZED` -> `ARCHIVED` -> `TRASHED` -> `PURGED`. Block invalid transitions (e.g., editing `TRASHED` note).
- **Verification:**
``` bash
pnpm --filter @ankylock/core run build && pnpm --filter @ankylock/core run test
``` 

---

### Task 3: Zero-Knowledge Client Cryptography Engine
- **Status:** ✅ Completed (2026-10-13)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/core/src/types/crypto.ts`
- **Target Files (Create/Modify):**
  - `packages/crypto/package.json`
  - `packages/crypto/src/kdf.ts`
  - `packages/crypto/src/cipher.ts`
  - `packages/crypto/src/vaultKey.ts`
  - `packages/crypto/src/index.ts`
  - `packages/crypto/tests/crypto.test.ts`
- **Step-by-Step Instructions:**
  1. Implement PBKDF2 key derivation in `kdf.ts` (SHA-256, 100,000 iterations) generating 256-bit AES-GCM CryptoKey.
  2. Implement `encryptPayload` and `decryptPayload` in `cipher.ts` using native Web Crypto API (`crypto.subtle.encrypt` / `decrypt`) returning hex/base64-encoded IV, ciphertext, and tag.
  3. Implement `vaultKey.ts` managing Master Encryption Key (MEK) state in memory without exposing raw key bytes to global scope.
  4. Write unit tests in `crypto.test.ts` verifying round-trip encryption/decryption and integrity checks.
- **Verification:**
``` bash
pnpm --filter @ankylock/crypto run test
``` 

---

### Task 4: Database DDL & Rust SQLite Storage Manager
- **Status:** ✅ Completed (2026-10-13)
- **Type:** Schema/Types & Backend/Service
- **Read-Only Context Files:** `AGENTS.md`, `packages/core/src/types/entities.ts`
- **Target Files (Create/Modify):**
  - `migrations/V1__initial_schema.sql`
  - `apps/desktop/src-tauri/Cargo.toml`
  - `apps/desktop/src-tauri/src/db/migrations.rs`
  - `apps/desktop/src-tauri/src/db/pool.rs`
  - `apps/desktop/src-tauri/src/commands/notes.rs`
  - `apps/desktop/src-tauri/src/commands/folders.rs`
  - `apps/desktop/src-tauri/src/main.rs`
- **Step-by-Step Instructions:**
  1. Author `migrations/V1__initial_schema.sql` implementing tables: `categories`, `folders`, `notes`, `note_contents`, `sync_outbox`, `sync_tombstones`, `app_settings` with specified partial indexes.
  2. Configure `rusqlite` with bundled SQLite in `apps/desktop/src-tauri/Cargo.toml` and embed migrations using `include_str!`.
  3. Implement Tauri IPC commands in `commands/notes.rs` and `commands/folders.rs` for atomic queries and updates.
  4. Implement cycle detection validation in `folders.rs` ensuring folder parenting depth never exceeds 3 levels and never references a descendant.
- **Verification:**
``` bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
``` 

---

### Task 5: Storage Adapter Abstraction & Web OPFS / IndexedDB Driver
- **Status:** ✅ Completed (2026-10-13)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/core/src/types/entities.ts`
- **Target Files (Create/Modify):**
  - `packages/storage/package.json`
  - `packages/storage/src/interfaces/IStorageEngine.ts`
  - `packages/storage/src/adapters/tauriSqliteAdapter.ts`
  - `packages/storage/src/adapters/webOpfsAdapter.ts`
  - `packages/storage/src/index.ts`
  - `packages/storage/tests/storage.test.ts`
- **Step-by-Step Instructions:**
  1. Define `IStorageEngine` interface with CRUD methods for notes, folders, categories, and sync queues.
  2. Implement `tauriSqliteAdapter.ts` routing calls through Tauri IPC invoke (`@tauri-apps/api/core`).
  3. Implement `webOpfsAdapter.ts` persisting SQLite WASM or Origin Private File System / IndexedDB fallback for the browser.
  4. Ensure both adapters expose identical async signatures so UI and sync engines remain platform-agnostic.
- **Verification:**
``` bash
pnpm --filter @ankylock/storage run test
``` 

---

### Task 6: Yjs CRDT Protocol & Outbox Synchronization Pipeline
- **Status:** ✅ Completed (2026-10-13)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/core/src/types/entities.ts`, `packages/crypto/src/cipher.ts`
- **Target Files (Create/Modify):**
  - `packages/sync/package.json`
  - `packages/sync/src/crdt/docManager.ts`
  - `packages/sync/src/crdt/deltaPacker.ts`
  - `packages/sync/src/queue/outboxQueue.ts`
  - `packages/sync/src/client/blindWebSocketClient.ts`
  - `packages/sync/src/index.ts`
  - `packages/sync/tests/crdt.test.ts`
- **Step-by-Step Instructions:**
  1. Implement `docManager.ts` creating and maintaining `Y.Doc` instances for active tabs.
  2. Implement `deltaPacker.ts`: listen to `doc.on('update')`, debounce at 150 ms, encrypt delta bytes with AES-256-GCM, and produce opaque sync packets.
  3. Implement `outboxQueue.ts`: write unsent encrypted packets to `sync_outbox` table when offline; drain queue sequentially on reconnection.
  4. Implement `blindWebSocketClient.ts`: maintain persistent TLS WebSocket connection with auto-reconnect and heartbeat ping/pong.
- **Verification:**
``` bash
pnpm --filter @ankylock/sync run test
``` 

---

### Task 7: Stateless Rust Axum Blind Relay WebSocket Server
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Backend/Service
- **Read-Only Context Files:** `AGENTS.md`
- **Target Files (Create/Modify):**
  - `apps/relay/Cargo.toml`
  - `apps/relay/src/config.rs`
  - `apps/relay/src/auth.rs`
  - `apps/relay/src/hub.rs`
  - `apps/relay/src/ws.rs`
  - `apps/relay/src/main.rs`
  - `apps/relay/tests/relay_test.rs`
- **Step-by-Step Instructions:**
  1. Setup Axum, Tokio, and `tokio-tungstenite` in `apps/relay/Cargo.toml`.
  2. Implement `auth.rs`: validate Google OAuth JWT or workspace session token; extract `account_id` without reading payload contents.
  3. Implement `hub.rs`: manage in-memory broadcast channels (Tokio `broadcast::channel` or Redis Pub/Sub adapter) keyed by `account_id`.
  4. Implement `ws.rs`: forward incoming binary WebSocket frames directly to other clients belonging to the same `account_id` without deserialization.
- **Verification:**
``` bash
cargo test --manifest-path apps/relay/Cargo.toml
``` 

---

### Task 8: CodeMirror 6 Virtualized Scratchpad Editor Component
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/core/src/types/entities.ts`, `packages/sync/src/crdt/docManager.ts`
- **Target Files (Create/Modify):**
  - `packages/editor/package.json`
  - `packages/editor/src/extensions/theme.ts`
  - `packages/editor/src/extensions/yjsBinding.ts`
  - `packages/editor/src/components/CodeMirrorView.tsx`
  - `packages/editor/src/index.ts`
- **Step-by-Step Instructions:**
  1. Build CodeMirror 6 extension suite in `theme.ts` (minimalist Notepad++ light/dark palette, virtual line padding, font configurations).
  2. Wire `y-codemirror.next` binding in `yjsBinding.ts` linking editor text model directly to active tab's `Y.Text`.
  3. Implement `CodeMirrorView.tsx` in Solid.js: ensure editor DOM instance mounts only when active; unmount when tab changes while preserving Yjs state in memory.
  4. Capture input events to derive title from the first 40 characters of line 1 without blocking the UI thread.
- **Verification:**
``` bash
pnpm --filter @ankylock/editor run typecheck
``` 

---

### Task 9: Tree Navigation, Drag-and-Drop & Tab Manager
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/core/src/constants.ts`, `packages/core/src/state/noteLifecycle.ts`
- **Target Files (Create/Modify):**
  - `apps/web/src/components/sidebar/Sidebar.tsx`
  - `apps/web/src/components/sidebar/CategoryList.tsx`
  - `apps/web/src/components/sidebar/FolderTree.tsx`
  - `apps/web/src/components/sidebar/NoteItem.tsx`
  - `apps/web/src/components/tabs/TabBar.tsx`
  - `apps/web/src/stores/workspaceStore.ts`
  - `apps/web/src/dnd/dragDropManager.ts`
- **Step-by-Step Instructions:**
  1. Implement `workspaceStore.ts` using Solid.js signals/stores to manage categories, folders, open tabs, and active tab index.
  2. Implement `TabBar.tsx`: support instant tab creation (`Untitled-N`), tab close, and drag reordering.
  3. Implement `CategoryList.tsx` rendering immutable system categories (`All Notes`, `Archive`, `Trash`) and custom categories.
  4. Implement `FolderTree.tsx` with native drag-and-drop (`dragDropManager.ts`): validate max depth (3 levels) and prevent dropping a folder into itself or its descendants.
- **Verification:**
``` bash
pnpm --filter @ankylock/web run typecheck && pnpm --filter @ankylock/web run test
``` 

---

### Task 10: Retention Purge Worker & Google Drive Snapshot Client
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/core/src/constants.ts`, `packages/storage/src/interfaces/IStorageEngine.ts`
- **Target Files (Create/Modify):**
  - `packages/sync/src/workers/retentionWorker.ts`
  - `packages/sync/src/backup/googleDriveClient.ts`
  - `packages/sync/src/backup/snapshotScheduler.ts`
  - `packages/sync/tests/retention.test.ts`
- **Step-by-Step Instructions:**
  1. Implement `retentionWorker.ts`: query `notes` and `folders` where `deleted_at IS NOT NULL AND retention_days > 0 AND deleted_at + retention_days * 86400000 < now_ms` (SPEC BR-LIFE-04, all timestamps UTC ms); execute atomic hard-delete and register tombstones.
  2. Add safety check: if user reduces retention days, trigger explicit confirmation flag before purging records.
  3. Implement `googleDriveClient.ts` uploading client-encrypted database snapshots to `drive.appdata` hidden space via Google REST API.
  4. Implement `snapshotScheduler.ts` executing snapshot export every 24 hours or on idle network state.
- **Verification:**
``` bash
pnpm --filter @ankylock/sync run test
``` 

---

### Task 10b: Folder Trash & Archive Lifecycle (Soft-Delete, Restore, Purge & Cascading Archive)
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Backend/Service & Frontend/UI
- **Read-Only Context Files:** `SPEC.md` (§2.3, §3), `packages/core/src/state/noteLifecycle.ts`, `packages/storage/src/interfaces/IStorageEngine.ts`, `packages/sync/src/workers/retentionWorker.ts`
- **Target Files (Create/Modify):**
  - `packages/core/src/state/folderLifecycle.ts`
  - `packages/storage/src/interfaces/IStorageEngine.ts`
  - `packages/storage/src/adapters/tauriSqliteAdapter.ts`
  - `packages/storage/src/adapters/webIndexedDbAdapter.ts`
  - `packages/storage/tests/contract.ts`
  - `apps/desktop/src-tauri/src/commands/folders.rs`
  - `apps/desktop/src-tauri/src/main.rs`
  - `packages/sync/src/workers/retentionWorker.ts`
  - `packages/sync/tests/retention.test.ts`
  - `apps/web/src/stores/workspaceStore.ts`
  - `apps/web/src/components/sidebar/treeRows.ts`
- **Step-by-Step Instructions:**
  1. Define folder trash and archive rules as pure functions in `folderLifecycle.ts`. Archiving a folder sets `is_archived = 1` on the folder and recursively on every live descendant subfolder and note (BR-LIFE-01); unarchiving clears it on the folder and its descendants, which then reappear in their original hierarchy. Trash rules: trashing a folder sets `deleted_at` on the folder and cascades the same timestamp to every live descendant subfolder and note, preserving `parent_id` / `category_id` (BR-LIFE-02). Restoring a folder clears `deleted_at` on the folder and only on descendants that carry the same timestamp, so items trashed separately stay in Trash. Restore falls back to the All Notes root when the former parent folder or category was purged (BR-LIFE-05).
  2. Add `archiveFolder`, `unarchiveFolder`, `trashFolder`, `restoreFolder`, `purgeFolder` and `listTrashedFolders` to `IStorageEngine`; implement them atomically in both adapters and as Rust IPC commands (validation + cascade in one transaction). Purging a folder hard-deletes it with its trashed descendants and their contents and records a tombstone for every purged entity. Trashed folders stay read-only (`ERR_READ_ONLY_TRASHED_ENTITY`).
  3. Extend the retention worker to purge expired trashed folders with the same BR-LIFE-04 predicate and emit TOMBSTONE packets for them; include them in the retention-change confirmation count.
  4. Show archived folders in the Archive view and trashed folders in the Trash view, and add archive/unarchive/trash/restore actions to the workspace store; the contract test suite must cover archive cascade, trash cascade, partial restore, orphan fallback and purge for both adapters.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
``` 

---

### Task 11: Tauri v2 Desktop App Integration & IPC Wiring
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Frontend/UI & Backend/Service
- **Read-Only Context Files:** `apps/desktop/src-tauri/src/main.rs`, `apps/web/src/stores/workspaceStore.ts`
- **Target Files (Create/Modify):**
  - `apps/desktop/src/index.tsx`
  - `apps/desktop/src/App.tsx`
  - `apps/desktop/src-tauri/tauri.conf.json`
  - `apps/desktop/src-tauri/capabilities/default.json`
  - `apps/web/src/components/sidebar/ContextMenu.tsx`
- **Step-by-Step Instructions:**
  1. Configure `tauri.conf.json` defining window properties (frameless/custom titlebar, initial size: 1200x800, minimal webview overhead).
  2. Declare IPC command permissions in `capabilities/default.json` for storage and keychain commands.
  3. Wire `tauriSqliteAdapter` into root Solid.js provider in `apps/desktop/src/App.tsx`.
  4. Verify native drag-and-drop and global shortcuts (Cmd/Ctrl+N, Cmd/Ctrl+W, Cmd/Ctrl+Tab).
  5. Add a sidebar context menu (`ContextMenu.tsx`, shared with the web app) exposing the workspace store actions: archive/unarchive, trash/restore and purge for folders and notes, rename and new subfolder for folders. Show only the actions valid for the item's state (e.g. restore/purge in Trash) and surface rejected actions' error messages.
- **Verification:**
``` bash
cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml && pnpm --filter @ankylock/desktop run build
``` 

---

### Task 11b: Web SPA Entry, ServiceWorker & PWA Manifest
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/index.ts`, `apps/desktop/src/App.tsx`
- **Target Files (Create/Modify):**
  - `apps/web/index.html`
  - `apps/web/vite.config.ts`
  - `apps/web/src/main.tsx`
  - `apps/web/src/App.tsx`
  - `apps/web/src/serviceWorker.ts`
  - `apps/web/public/manifest.webmanifest`
  - `apps/web/package.json`
- **Step-by-Step Instructions:**
  1. Add a Vite + `vite-plugin-solid` setup with `dev` and `build` scripts so `pnpm --filter @ankylock/web dev` works.
  2. Implement `App.tsx` composing `Sidebar`, `TabBar` and `CodeMirrorView` around `WebIndexedDbAdapter`, the crypto worker (`createWorkerSealer`) and the sync `DocManager`, mirroring the desktop wiring from Task 11.
  3. Register a ServiceWorker that caches the app shell for offline use; it must never cache or inspect API or relay traffic.
  4. Provide a PWA manifest (name, icons, `display: standalone`) so the app is installable.
- **Verification:**
``` bash
pnpm --filter @ankylock/web run typecheck && pnpm --filter @ankylock/web run test && pnpm --filter @ankylock/web run build
``` 

---

### Task 11c: Desktop Google Sign-In (OAuth 2.0 + PKCE) & Sync/Backup Activation
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Backend/Service & Frontend/UI
- **Read-Only Context Files:** `SPEC.md` (§1.1, §2.4, §7), `packages/sync/src/client/blindWebSocketClient.ts`, `packages/sync/src/backup/snapshotScheduler.ts`, `apps/web/src/runtime/createRuntime.ts`
- **Target Files (Create/Modify):**
  - `packages/sync/src/auth/googleAuth.ts`
  - `apps/desktop/src-tauri/src/commands/oauth.rs`
  - `apps/desktop/src-tauri/src/main.rs`
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/src/components/SignInButton.tsx`
  - `packages/sync/tests/googleAuth.test.ts`
- **Step-by-Step Instructions:**
  1. Implement the OAuth 2.0 authorization-code flow with PKCE for desktop: open the system browser and receive the code on a loopback redirect handled by a Rust IPC command (web sign-in is Task 11d). Request only `openid`, `email` and `https://www.googleapis.com/auth/drive.appdata`.
  2. Keep tokens in memory (refresh token in the OS keychain on desktop) and refresh before expiry; never derive or store key material from OAuth credentials (BR-SEC-03).
  3. After sign-in, start the `BlindWebSocketClient` (fresh ID token on every connect), the `OutboxQueue` drain on reconnect, the delta packer for open docs and the snapshot scheduler; sign-out stops them while local editing keeps working.
  4. Surface auth, quota and network status as a non-intrusive status bar badge (SPEC §7).
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
``` 

---

### Task 11d: Web Google Sign-In (Google Identity Services)
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/runtime/createRuntime.ts`, `packages/sync/src/auth/googleAuth.ts`, `apps/relay/src/auth.rs`
- **Target Files (Create/Modify):**
  - `apps/web/src/auth/webGoogleAuth.ts`
  - `apps/web/src/App.tsx`
  - `apps/web/vite.config.ts`
  - `apps/web/tests/webGoogleAuth.test.ts`
- **Step-by-Step Instructions:**
  1. Use a separate Google OAuth client of type "Web application" (Desktop clients only allow loopback redirects). Obtain the ID token with Sign In With Google and a `drive.appdata` access token with the GIS token client; no refresh token is kept in the browser.
  2. Implement the same `AuthProvider` interface as the desktop flow so the shared runtime starts sync and backup unchanged.
  3. Add the web client id to the relay's accepted audiences and widen the production CSP `connect-src` for Google and the relay.
- **Verification:**
``` bash
pnpm --filter @ankylock/web run typecheck && pnpm --filter @ankylock/web run test && pnpm --filter @ankylock/web run build
``` 

---

### Task 11e: Offline Catch-Up & Hierarchy Sync
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Backend/Service
- **Read-Only Context Files:** `SPEC.md` (§5.2, §7), `packages/sync/src/queue/outboxQueue.ts`, `packages/sync/src/backup/snapshot.ts`
- **Target Files (Create/Modify):**
  - `migrations/V<timestamp>__add_outbox_packet_type.sql`
  - `packages/sync/src/queue/outboxQueue.ts`
  - `packages/sync/src/hierarchy/hierarchySync.ts`
  - `packages/sync/src/catchup/catchUp.ts`
  - `packages/sync/tests/catchUp.test.ts`
- **Step-by-Step Instructions:**
  1. The relay keeps no history, so a device that was closed misses updates sent meanwhile. On sign-in and reconnect, catch up by merging the latest Drive snapshot's Yjs states into local notes (CRDT merge, never LWW) and creating notes that only exist remotely.
  2. Add `packet_type` to `sync_outbox` (new migration plus IndexedDB upgrade) so HIERARCHY_MUTATION packets can be queued, and sync folder/category create, rename, move, archive and trash as encrypted HIERARCHY_MUTATION packets, re-validated on apply (cyclic results are detached to the root, SPEC §7).
  3. Cover two devices editing offline at different times, hierarchy moves on both sides and the distributed circular move case in tests.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && cargo test --workspace
``` 

---

### Task 11f: UI Polish (Status Bar, Backup Progress, Title Bar Logo, Web Shortcuts, Sync Now, Folder Categories)
- **Status:** ✅ Completed (2026-10-15)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/components/SyncStatusBar.tsx`, `apps/desktop/src/TitleBar.tsx`, `packages/sync/src/backup/snapshotScheduler.ts`
- **Target Files (Create/Modify):**
  - `apps/web/src/components/SyncStatusBar.tsx`
  - `packages/sync/src/backup/snapshotScheduler.ts`
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/desktop/src/TitleBar.tsx`
  - `apps/web/tests/sync.test.tsx`
- **Step-by-Step Instructions:**
  1. ✅ Done early (2026-10-14). Make the status bar taller (about 28 px with comfortable padding) so its buttons sit clear of the frameless window's bottom resize edge; clicking "Sign in with Google" must never start a window resize.
  2. Report backups in progress: add a `running` state to `BackupStatus` (emitted when a snapshot export/upload starts) and show a small spinner with "Backing up…" in the status bar until it finishes.
  3. Show the app logo (from `src-tauri/icons/app-icon.svg`, about 16 px) before the "AnkyLock" title in the desktop title bar, keeping it part of the drag region.
  4. Browsers reserve Ctrl+N/T/W for their own tabs and never pass them to the page. On the web, bind new-note and the other reserved shortcuts to alternatives (e.g. Alt+N), keep Ctrl+N on desktop, and show the platform's shortcut in hints such as "Press Ctrl+N".
  5. Add a "Sync now" icon left of the backup status: it runs the Drive catch-up and a backup immediately and spins while they run (shared with the "Backing up…" indicator of step 2).
  6. Allow dragging a folder onto a category: a new storage operation (Rust command and IndexedDB) moves the folder to that category with its whole subtree (subfolders and the notes filed in them), a subfolder dropped on a category moves to the root of it, and the change is published to other devices like other cascading folder operations. Replace the "Folders cannot be moved between categories yet" rule in `canDrop`.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm --filter @ankylock/desktop run build
``` 

---

### Task 11g: Vault Identity & Multiple Local Vaults
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Full-Stack
- **Read-Only Context Files:** `SPEC.md` (§2.4), `packages/crypto/src/vaultKey.ts`, `packages/storage/src/interfaces/IStorageEngine.ts`, `apps/relay/src/hub.rs`
- **Target Files (Create/Modify):**
  - `packages/crypto/src/vaultKey.ts`
  - `packages/storage/src/interfaces/IStorageEngine.ts`
  - `packages/storage/src/adapters/webIndexedDbAdapter.ts`
  - `packages/storage/src/adapters/tauriSqliteAdapter.ts`
  - `apps/desktop/src-tauri/src/commands/settings.rs`
  - `apps/desktop/src-tauri/src/main.rs`
  - `apps/web/src/components/UnlockScreen.tsx`
  - `apps/web/src/runtime/createRuntime.ts`
  - `packages/sync/src/client/blindWebSocketClient.ts`
  - `apps/relay/src/hub.rs`
  - `apps/relay/src/ws.rs`
- **Step-by-Step Instructions:**
  1. Give every vault a random `vaultId` (UUID) stored in its header, and an encrypted vault name chosen at creation. Vaults are fully isolated: own salt, own key, own data.
  2. Keep one database per vault on each device (desktop `ankylock-<vaultId>.db`, web one IndexedDB database per vault) plus a small plaintext registry of the vaults on this device (id and creation time only). Adopt an existing single-vault database as the first entry of the registry.
  3. Replace the first-run screen with a vault picker: the vaults on this device, "Create new vault" and "Use my existing vault" (the latter is implemented in Task 11h). Allow locking the current vault and switching to another one.
  4. Scope the relay fan-out to `(account, vaultId)` (connect to `/ws/<vaultId>`), so devices on different vaults of the same Google account never receive each other's packets.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && cargo clippy --workspace --all-targets && cargo test --workspace
``` 

---

### Task 11h: Open an Existing Vault from Google Drive
- **Status:** ✅ Completed (2026-10-14)
- **Type:** Full-Stack
- **Read-Only Context Files:** `SPEC.md` (§2.4, §7), `packages/sync/src/backup/snapshot.ts`, `packages/sync/src/backup/snapshotScheduler.ts`
- **Target Files (Create/Modify):**
  - `packages/sync/src/backup/googleDriveClient.ts`
  - `packages/sync/src/backup/snapshot.ts`
  - `packages/sync/src/backup/snapshotScheduler.ts`
  - `packages/sync/src/backup/vaultCatalog.ts`
  - `apps/web/src/components/UnlockScreen.tsx`
  - `apps/web/src/runtime/createRuntime.ts`
  - `packages/sync/tests/vaultCatalog.test.ts`
- **Step-by-Step Instructions:**
  1. Store each vault in Drive `appDataFolder` as `vault-<vaultId>.header.json` (written once, never overwritten) and one snapshot per device, `vault-<vaultId>.snapshot-<deviceId>.bin`, so devices never overwrite each other's backups. Never upload a header when Drive already holds a different one for that vault id.
  2. "Use my existing vault": sign in with Google, list the vaults found in Drive (creation time and last backup only; names stay encrypted), let the user pick one and enter its passphrase (verified against the header's key check), then merge all of that vault's snapshots into a new local database via Yjs and start sync.
  3. Show the decrypted vault name once unlocked. A wrong passphrase must leave nothing on disk.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test
``` 

---

### Task 11i: Vault Management (Rename & Delete)
- **Status:** ✅ Completed (2026-10-15)
- **Type:** Full-Stack
- **Read-Only Context Files:** `packages/sync/src/backup/vaultCatalog.ts`, `apps/web/src/components/UnlockScreen.tsx`
- **Target Files (Create/Modify):**
  - `packages/sync/src/backup/vaultCatalog.ts`
  - `apps/web/src/components/VaultSettings.tsx`
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/tests/vaultManagement.test.tsx`
- **Step-by-Step Instructions:**
  1. Rename the open vault: re-encrypt the name and update the header copy in Drive (the only header field that may change).
  2. Remove a vault from this device only (delete its local database; Drive copy kept), or delete it everywhere (also remove its Drive header and snapshots) behind an explicit confirmation that names the consequences.
  3. Devices that open a vault deleted elsewhere stop syncing it and offer to keep it as a local-only vault.
  4. Clean up Drive: remove the pre-vault-id files from Task 11c (`ankylock-snapshot.v1.bin`, `ankylock-vault-header.v1.json`), which nothing reads any more.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test
``` 

---

### Task 11j: Editor Word Wrap
- **Status:** ✅ Completed (2026-10-15)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/editor/src/components/CodeMirrorView.tsx`, `apps/web/src/keyboard/shortcuts.ts`, `apps/web/src/components/SyncStatusBar.tsx`
- **Target Files (Create/Modify):**
  - `packages/editor/src/components/CodeMirrorView.tsx`
  - `packages/editor/src/extensions/wordWrap.ts`
  - `apps/web/src/preferences/devicePreferences.ts`
  - `apps/web/src/keyboard/shortcuts.ts`
  - `apps/web/src/components/Workspace.tsx`
  - `apps/web/src/components/SyncStatusBar.tsx`
  - `apps/web/tests/wordWrap.test.tsx`
- **Step-by-Step Instructions:**
  1. Add a word-wrap preference stored per device for all vaults (a UI preference with no content, so neither synced nor encrypted). Until the user chooses, wrapping is off, except on narrow screens (under 600 px wide, e.g. the mobile PWA) where it starts on.
  2. Toggle CodeMirror line wrapping through a compartment, without remounting the editor. Wrapped continuation lines align with the line's own indentation; line numbers appear only at the start of logical lines.
  3. Toggle with Alt+Z on desktop and web (browsers leave it to the page), and with a status bar button labeled "Wrap (Alt+Z)" that shows its state (`aria-pressed`).
  4. Test the default for wide and narrow screens, persistence across reloads, the shortcut and the button.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 11k: Narrow Screens & Touch (Mobile PWA Layout)
- **Status:** ✅ Completed (2026-10-15)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/components/Workspace.tsx`, `apps/web/src/components/sidebar/ContextMenu.tsx`, `apps/web/src/components/SyncStatusBar.tsx`, `apps/web/src/preferences/devicePreferences.ts`
- **Target Files (Create/Modify):**
  - `apps/web/index.html`
  - `apps/web/src/components/Workspace.tsx`
  - `apps/web/src/components/sidebar/Sidebar.tsx`
  - `apps/web/src/components/sidebar/ContextMenu.tsx`
  - `apps/web/src/components/sidebar/MoveToPicker.tsx`
  - `apps/web/src/components/tabs/TabBar.tsx`
  - `apps/web/src/components/SyncStatusBar.tsx`
  - `packages/editor/src/extensions/theme.ts`
  - `apps/web/tests/narrowLayout.test.tsx`
- **Step-by-Step Instructions:**
  1. Below 600 px (the breakpoint word wrap uses), the sidebar becomes a drawer: hidden by default, opened with a ☰ button at the start of the tab bar, sliding over the editor. It closes when a note or folder is chosen, on a tap outside it and on Escape. Wider layouts stay as they are.
  2. Add "Move to…" to the note and folder menus on every screen size: a picker of folders and categories that applies the same rules as drag-and-drop (depth, cycles, categories). On touch screens the menu opens with a long press and with a "⋯" button on each row, since HTML5 drag-and-drop does not work there.
  3. Shorten the status bar on narrow screens: the vault menu stays, the sync state becomes a short label, Sign out moves into the vault menu, Wrap and Sync now become icon buttons (with accessible names), and the backup shows only its time. Nothing may overflow.
  4. Make the layout fit phones: `100dvh` instead of `100vh`, safe-area insets (`viewport-fit=cover`) for notched screens, touch targets of at least 40 px, a horizontally scrolling tab bar, and 16 px text in the editor and inputs on narrow screens so iOS does not zoom on focus.
  5. Test the drawer, "Move to…" and the shortened status bar in jsdom, and check the layout in WebKitGTK at 375 × 700 (no horizontal overflow, editor and status bar both visible).
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12b: Peer Catch-Up on Connect (Sync Handshake)
- **Status:** ✅ Completed (2026-10-16)
- **Type:** Backend/Service
- **Read-Only Context Files:** `SPEC.md` (§5.2), `packages/sync/src/engine/syncEngine.ts`, `packages/sync/src/hierarchy/hierarchySync.ts`
- **Target Files (Create/Modify):**
  - `packages/core/src/types/entities.ts`
  - `packages/sync/src/protocol/frame.ts`
  - `packages/sync/src/engine/peerSync.ts`
  - `packages/sync/src/engine/syncEngine.ts`
  - `packages/sync/src/hierarchy/hierarchySync.ts`
  - `packages/sync/tests/peerSync.test.ts`
  - `SPEC.md`
- **Step-by-Step Instructions:**
  1. Found by Task 12: the relay keeps no history, so when two devices edit offline and reconnect one after the other, the first one's queued packets reach nobody, and the second device only sees them after the first one's next Drive backup.
  2. On every (re)connect, a device sends a sealed `SYNC_REQUEST` with the Yjs state vector of each note it holds (stored vectors are plaintext clock metadata, so building it decrypts nothing).
  3. Every online device answers with what the requester lacks: Yjs diffs as `CRDT_DELTA` packets (decrypting only notes that are ahead), and its hierarchy records with its tombstones as one `HIERARCHY_MUTATION`. Requests and answers are sent directly, never queued.
  4. Add `SYNC_REQUEST` to the frame envelope in SPEC §5.2; the relay forwards it like any other frame.
  5. Test both reconnect orders, notes only one side has, purges, and that answers decrypt only notes that are ahead; the concurrent offline edit scenario of Task 12 must pass as written.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test
``` 

---

### Task 12: End-to-End State Machine & Cross-Device Sync Verification
- **Status:** ✅ Completed (2026-10-16)
- **Type:** Testing
- **Read-Only Context Files:** `AGENTS.md`
- **Target Files (Create/Modify):**
  - `tests/e2e/scratchpadSync.test.ts`
  - `tests/e2e/folderHierarchy.test.ts`
  - `tests/e2e/retentionLifecycle.test.ts`
  - `vitest.config.ts`
- **Step-by-Step Instructions:**
  1. Implement `scratchpadSync.test.ts`: simulate two connected clients via mock relay; write unsaved text on Client 1; verify decrypted text arrives on Client 2 without manual save.
  2. Implement `folderHierarchy.test.ts`: test edge cases including circular parenting rejection, loose note moves, and cascading folder archival.
  3. Implement `retentionLifecycle.test.ts`: trash note -> verify read-only lock -> advance virtual time 29 days -> trigger purge worker -> verify entity is deleted.
- **Verification:**
``` bash
pnpm run test && pnpm run typecheck
``` 

---

### Task 12c: Light/Dark Theme & Sidebar Row Styling
- **Status:** ✅ Completed (2026-10-20)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/editor/src/extensions/theme.ts`, `apps/web/src/preferences/devicePreferences.ts`, `apps/web/src/components/sidebar/styles.ts`
- **Target Files (Create/Modify):**
  - `apps/web/src/preferences/devicePreferences.ts`
  - `apps/web/src/theme/colorScheme.ts`
  - `apps/web/index.html`
  - `apps/web/src/components/Workspace.tsx`
  - `apps/web/src/components/UnlockScreen.tsx`
  - `apps/web/src/components/VaultSettings.tsx`
  - `apps/web/src/components/SyncStatusBar.tsx`
  - `apps/web/src/components/sidebar/styles.ts`
  - `apps/web/src/components/sidebar/{CategoryList,FolderTree,NoteItem}.tsx`
  - `apps/desktop/src/TitleBar.tsx`
  - `packages/editor/src/extensions/theme.ts`
  - `apps/web/tests/colorScheme.test.tsx`
- **Step-by-Step Instructions:**
  1. Found in manual testing: the editor follows the OS light/dark setting while the rest of the app is always light.
  2. Add a theme preference stored per device for all vaults (System, Light, Dark; default System), like word wrap. System follows `prefers-color-scheme` live.
  3. Define every app color as a token for both schemes (inline style tokens, no global CSS file) and use them everywhere: workspace, sidebar, tabs, status bar, popovers and menus, vault settings, the unlock screen, the desktop title bar and the editor. Apply the scheme before first paint so a dark setup never flashes light; keep `color-scheme` and the PWA `theme-color` in step.
  4. Put the selector in the status bar next to Wrap (an icon button on narrow screens) and in the vault menu.
  5. Give sidebar rows (categories, folders, notes) visible borders with clear hover, focus and selected states in both schemes, keeping the 40 px touch targets of narrow screens.
  6. Test the default, persistence, live System changes and the selector; check both schemes in WebKitGTK at desktop and 375 px widths.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12d: Clickable Links in the Editor
- **Status:** ✅ Completed (2026-10-20)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/editor/src/components/CodeMirrorView.tsx`, `apps/desktop/src-tauri/capabilities/default.json`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/links.ts`
  - `packages/editor/src/components/CodeMirrorView.tsx`
  - `apps/web/src/components/Workspace.tsx`
  - `apps/desktop/src/App.tsx`
  - `apps/desktop/src-tauri/capabilities/default.json`
  - `packages/editor/tests/links.test.ts`
- **Step-by-Step Instructions:**
  1. Decorate `http(s)://` URLs in the visible viewport only (no full-document scan), styled as links in both themes.
  2. Hovering a link shows "Ctrl+Click to open" (⌘+Click on macOS). A plain click keeps placing the cursor; Ctrl/⌘+click opens the link. On touch screens, tapping a link shows a small "Open link" button.
  3. Opening goes through a callback the app supplies: the system browser on desktop (opener plugin, `http`/`https` only), a new tab with `noopener,noreferrer` on the web. Other schemes (`javascript:`, `file:`…) are never opened.
  4. Test detection, the modifier rule, the scheme allowlist and that a plain click edits.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12e: Periodic Drive Backup & Close Guard
- **Status:** ✅ Completed (2026-10-20)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/sync/src/backup/snapshotScheduler.ts`, `apps/web/src/runtime/createRuntime.ts`
- **Target Files (Create/Modify):**
  - `packages/sync/src/backup/snapshotScheduler.ts`
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/src/components/AnkyLockApp.tsx`
  - `apps/desktop/src/App.tsx`
  - `apps/desktop/src-tauri/capabilities/default.json`
  - `packages/sync/tests/snapshotScheduler.test.ts`
  - `apps/web/tests/closeGuard.test.ts`
- **Step-by-Step Instructions:**
  1. Track whether the vault changed since the last successful backup (note text, hierarchy, settings).
  2. While signed in, back up every 5 minutes, but only when something changed, and also when the vault is locked. Keep the manual Backup now. Never block local saves or sync; failures keep showing in the status bar.
  3. Desktop: when the window is closed with unbacked changes, back up first (showing "Backing up…"), then close. If it fails or takes longer than about 10 seconds, ask "Quit anyway" or "Wait".
  4. Web: with unbacked changes, show the browser's standard leave-page warning (browsers choose its text) and start a backup in the background. Without changes, or when not signed in to Drive, no warning.
  5. Test the dirty tracking, skipped runs without changes, the lock backup and both close paths.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12f: Export (Note, Folder, Vault) with Optional Zip Password
- **Status:** ✅ Completed (2026-10-20)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/storage/src/interfaces/IStorageEngine.ts`, `apps/web/src/components/sidebar/ContextMenu.tsx`
- **Target Files (Create/Modify):**
  - `apps/web/src/export/exportNotes.ts`
  - `apps/web/src/export/exportWorker.ts`
  - `apps/web/src/components/ExportDialog.tsx`
  - `apps/web/src/components/sidebar/ContextMenu.tsx`
  - `apps/web/src/components/VaultSettings.tsx`
  - `apps/desktop/src/App.tsx`
  - `apps/desktop/src-tauri/src/commands/export.rs`
  - `apps/web/tests/exportNotes.test.ts`
- **Step-by-Step Instructions:**
  1. Export a single note as a file named after its title (`.txt`, or `.md` when the title says so). Export a folder (with its subfolders) or the whole vault as a `.zip` that keeps the category and folder structure as directories. Include archived items, exclude Trash.
  2. Before every export, warn that the files leave AnkyLock's protection, and ask for confirmation.
  3. Offer "Protect with a password (AES-256)", off by default: the zip is encrypted with WinZip AES-256 (never the weak legacy ZipCrypto), and a protected single note comes as a zip too. Ask for the password twice (at least 8 characters) and say plainly that opening it needs a tool such as 7-Zip (the built-in Windows and macOS zip tools usually cannot) and that file and folder names inside stay readable.
  4. Make file names safe and unique on every OS: strip reserved characters, avoid reserved names, and add ` (2)` for duplicates.
  5. Decrypt and build the zip in a Web Worker. Save with the native save dialog on desktop and as a download on the web. Nothing leaves the device.
  6. Test the names, the structure, Trash exclusion, that a protected zip opens only with its password, and that nothing is exported without confirmation.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build && bash .claude/skills/crypto-audit/scripts/scan.sh apps/web/src/export
``` 

---

### Task 12g: Delete All Drive Data (Leave AnkyLock)
- **Status:** ✅ Completed (2026-10-20)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/sync/src/backup/vaultCatalog.ts`, `packages/sync/src/backup/googleDriveClient.ts`, `apps/desktop/src-tauri/src/commands/oauth.rs`
- **Target Files (Create/Modify):**
  - `packages/sync/src/backup/vaultCatalog.ts`
  - `packages/sync/src/auth/googleAuth.ts`
  - `apps/web/src/auth/webGoogleAuth.ts`
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/src/components/VaultSettings.tsx`
  - `packages/sync/tests/vaultCatalog.test.ts`
- **Step-by-Step Instructions:**
  1. Add "Delete all Drive data" to a danger zone in the settings. It explains that every vault's headers and every device's backups on Drive will be deleted, while data on this device stays. Confirm by typing `DELETE`.
  2. Stop sync and backups first, delete every AnkyLock file in the app folder (all vaults), check the folder is empty, then revoke the Google grant (desktop and web) and sign out.
  3. If deletion stops partway, report what remains and let the user retry; never revoke before the files are gone. Other devices see the vaults as deleted on Drive (11i), not as broken.
  4. Test full deletion, a partial failure with retry, and the order of revoke and sign-out.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12h: Remove a Locked Vault from the Vault Picker
- **Status:** ✅ Completed (2026-10-20)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/storage/src/interfaces/IStorageEngine.ts`, `packages/sync/src/backup/vaultCatalog.ts`, `apps/web/src/components/VaultSettings.tsx`
- **Target Files (Create/Modify):**
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/src/components/UnlockScreen.tsx`
  - `apps/web/tests/vaultManagement.test.tsx`
- **Step-by-Step Instructions:**
  1. In the vault picker, let the user remove a vault on this device without unlocking it, e.g. one whose passphrase is forgotten. The name is encrypted while locked, so name the vault by its label (creation date) and confirm by typing `DELETE`.
  2. Offer "Remove from this device" and, when the vault has a copy in Google Drive (its sync state says so), "Delete everywhere", which also deletes its header and every device's backup from Drive (`deleteVaultFromDrive`). Deleting from Drive needs Google sign-in but never the passphrase; Drive files are deleted first, then the local copy.
  3. Say plainly that without the passphrase the notes cannot be recovered or exported first, and that removing from this device only keeps the Drive copy for "Use my existing vault".
  4. In "Use my existing vault", let the user delete a vault from Drive the same way, so a forgotten vault does not stay there forever. Other devices see it as deleted (11i).
  5. Test removing locked vaults (this device only, and everywhere), that nothing is removed without the typed confirmation, and deleting a vault from the Drive list.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12i: Tab Indents in the Editor
- **Status:** ✅ Completed (2026-10-21)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `packages/editor/src/components/CodeMirrorView.tsx`, `packages/editor/src/extensions/wordWrap.ts`, `apps/web/src/keyboard/shortcuts.ts`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/indentation.ts`
  - `packages/editor/src/extensions/theme.ts`
  - `packages/editor/src/index.ts`
  - `packages/editor/tests/indentation.test.ts`
- **Step-by-Step Instructions:**
  1. While typing in a note, Tab indents instead of moving focus to the next button. With no selection it inserts spaces up to the next tab stop at the cursor; with a selection spanning lines it indents every selected line. Shift+Tab outdents the current or selected lines.
  2. Indent with 4 spaces; a tab character already in a note (e.g. pasted) is shown 4 columns wide. Enter keeps the current line's indentation.
  3. Keep the editor escapable from the keyboard: Escape, then Tab, moves focus out of the editor as before. Tab outside the editor (sidebar, dialogs, tab bar) and the Ctrl+Tab tab switching stay unchanged.
  4. Every indent is an ordinary edit: it syncs through Yjs, undoes in one step, and wrapped indented lines stay aligned (11j).
  5. Test Tab with and without a selection, Shift+Tab, Enter after an indented line, Escape then Tab, and undo.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12j: Animated AnkyLock Logo with Lock/Unlock Expressions
- **Status:** ✅ Completed (2026-10-21)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `docs/design/logo-expressions.html`, `apps/desktop/src/TitleBar.tsx`, `apps/web/src/theme/colorScheme.ts`, `README.md` (App icons)
- **Target Files (Create/Modify):**
  - `docs/design/logo-expressions.html`
  - `apps/web/src/components/AnkyLogo.tsx`
  - `apps/web/src/components/UnlockScreen.tsx`
  - `apps/web/src/components/sidebar/Sidebar.tsx`
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/desktop/src/TitleBar.tsx`
  - `apps/desktop/src-tauri/icons/app-icon.svg`
  - `apps/desktop/src-tauri/icons/app-icon-maskable.svg`
  - `apps/web/tests/ankyLogo.test.tsx`
- **Step-by-Step Instructions:**
  1. Move the logo study from the repository root to `docs/design/logo-expressions.html` as the design source. Build one Solid component from its SVG (padlock-ankylosaurus, viewBox `0 0 240 210`) with its 8 locked expressions (squint, blink, arch, sleepz, guard, tight, visor, bubble) and 4 unlocked ones (awake, star, cheer, curious). Draw with the theme's text and surface colors, so it follows light/dark (12c).
  2. Keep the study's spring transitions between locked and unlocked (shackle lifts and tilts, head and tail move, faces swap); with `prefers-reduced-motion` the logo switches without motion. The logo is decorative (`aria-hidden`).
  3. Every lock picks a random locked expression and every unlock a random unlocked one, never the same as the previous pick of that state. At launch the logo shows the default "arch". The pick lives in memory only (one per app window, shared by every logo on screen); nothing is stored or synced.
  4. Show the logo large (about 96 px) above the vault picker, about 20 px before "AnkyLock" in the desktop title bar (still part of the drag region), and small at the top of the sidebar, so the unlocked expressions are seen on the web too.
  5. Redraw the app icon from the default "arch" (locked) logo: light strokes (`#f8fafc`) on a dark rounded square (`#0b0e11`), plus the full-bleed maskable variant; regenerate the desktop, PWA and favicon images as README "App icons" describes.
  6. Test that lock and unlock change the expression within the right set and never repeat the previous one, the default at launch, and the reduced-motion case.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12k: App Fonts (Fredoka, Plus Jakarta Sans, JetBrains Mono)
- **Status:** ✅ Completed (2026-10-21)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/components/sidebar/styles.ts`, `packages/editor/src/extensions/theme.ts`, `apps/web/src/sw/cachePolicy.ts`, `apps/desktop/src-tauri/tauri.conf.json`
- **Target Files (Create/Modify):**
  - `apps/web/package.json`
  - `apps/web/src/theme/fonts.ts`
  - `apps/web/src/components/sidebar/styles.ts`
  - `apps/web/src/components/AnkyLogo.tsx`
  - `apps/web/src/components/UnlockScreen.tsx`
  - `apps/web/src/components/sidebar/Sidebar.tsx`
  - `apps/desktop/src/TitleBar.tsx`
  - `packages/editor/src/extensions/theme.ts`
  - `packages/editor/src/components/CodeMirrorView.tsx`
  - `apps/web/tests/fonts.test.ts`
- **Step-by-Step Instructions:**
  1. Use three self-hosted variable fonts from Fontsource at exact versions: `@fontsource-variable/fredoka` for the brand wordmark "AnkyLock" only (600; `letter-spacing: 0`), `@fontsource-variable/plus-jakarta-sans` for the UI, sidebar, tabs and headings (500, 600 for emphasis and headings; 13 px), and `@fontsource-variable/jetbrains-mono` for the editor (400, 500; 14 px, `line-height: 1.6`, ligatures off so `->` stays two characters). Whole pixel sizes stay sharp on 1x Linux screens. Narrow screens keep their 16 px editor text (11k). These are the values to try first; the user tunes them in the app.
  2. In the dark theme, light text on dark looks heavier: use UI weight 450 there (the variable axis allows it) and 500 in the light theme. Times such as "Backed up 05:20 PM" use tabular figures, so they do not shift as they change.
  3. Never load fonts from a CDN: the files ship in the app bundle, so the desktop app and the offline PWA work without network and no third party sees the user's visits. Check that the strict CSP allows them (`font-src` falls back to `'self'`) and that the ServiceWorker precaches them.
  4. No global CSS file (AGENTS.md): instead of importing Fontsource's CSS, import the `.woff2` files as asset URLs and register them with the `FontFace` API, with `latin` and `latin-ext` subsets (Turkish ş, ğ, ı, İ are in `latin-ext`) and their `unicode-range`. Every font stack ends in system fallbacks, and text shows right away in the fallback until the font loads (`font-display: swap`).
  5. Once the editor font has loaded, have CodeMirror re-measure, so the cursor, selections and wrapped lines line up with the new glyph widths.
  6. Show the wordmark in Fredoka next to the logo (12j): in the desktop title bar, above the vault picker and at the top of the sidebar.
  7. Test that the fonts are registered with the right weights and subsets, that the UI, editor and wordmark use their stacks with the fallbacks, and that the editor re-measures after loading.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12l: Rounded Corners (Window and UI)
- **Status:** ✅ Completed (2026-10-21)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/components/sidebar/styles.ts`, `apps/web/src/theme/colorScheme.ts`, `apps/desktop/src-tauri/tauri.conf.json`
- **Target Files (Create/Modify):**
  - `apps/web/src/components/sidebar/styles.ts`
  - `apps/web/src/components/**/*.tsx` (rows, buttons, inputs, popovers, dialogs, tabs, status bar)
  - `packages/editor/src/extensions/theme.ts`
  - `apps/desktop/src/App.tsx`
  - `apps/desktop/src/TitleBar.tsx`
  - `apps/desktop/src-tauri/tauri.conf.json`
  - `apps/web/tests/components.test.tsx`
- **Step-by-Step Instructions:**
  1. Add a radius scale to the shared tokens and use it everywhere instead of ad-hoc values. Starting point, to be tried in the app and tuned with the user: 8 px for sidebar rows, buttons and inputs; 12 px for popovers, menus, settings and dialogs; 6 px for tabs and small chips (e.g. "Wrap"). Focus rings follow the rounded shapes.
  2. Round the desktop window itself. The window is frameless, so the OS draws square corners: make the window transparent and draw the app inside a rounded, clipped container with its own border and shadow; when maximized or fullscreen, drop the radius, border and margin so the app fills the screen. Resizing from the edges and dragging by the title bar keep working.
  3. Settle per platform: Linux (GNOME/Wayland) is tried now; on Windows 11 prefer the system's rounded corners and shadow for frameless windows over transparency; macOS follows the transparent approach. Windows and macOS are verified with their signed builds (see Later).
  4. The web app keeps the browser's window; only its contents get the radius scale.
  5. Test that components use the radius tokens and that the desktop container drops its corners when maximized.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build && cargo test --workspace
``` 

---

### Task 12m: Status Bar Buttons and Steady Layout
- **Status:** ✅ Completed (2026-10-21)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/components/sidebar/styles.ts`, `apps/web/src/components/ThemeIcon.tsx`, `apps/web/src/layout/screen.ts`
- **Target Files (Create/Modify):**
  - `apps/web/src/components/SyncStatusBar.tsx`
  - `apps/web/src/components/sidebar/styles.ts`
  - `apps/web/tests/statusBar.test.tsx`
- **Step-by-Step Instructions:**
  1. Every action in the status bar looks like a button, not a link: the vault menu, Lock, Sign in / Sign out / Sign in again / Renew Google access, Keep local only, Remove from this device, Word wrap, Theme and Sync now. Use the drawn button style (12l) 30 px tall in a 46 px bar, with the icon and label side by side; danger actions keep the danger color. Plain states ("Synced", "Offline; changes are queued", "Local only") stay text, and spacing replaces the `|` and `·` separators.
  2. Buttons react to the mouse (hover background) without a stylesheet, as sidebar rows do (`createHover`); touch never hovers. The Word wrap button shows its pressed state clearly. Narrow screens keep 40 px touch targets and icon-only buttons (11k).
  3. The right side never shifts while sync runs: the Sync now button keeps its place and size while it spins (disabled, not swapped for another element), and the backup label reserves the width of its longest regular text ("Backed up 12:00 PM", "Backing up…", "Syncing…"), so Wrap and Theme stay put. Longer error messages are cut with an ellipsis and shown in full as a tooltip.
  4. Test that the actions are buttons with the shared style, the hover state, the pressed Wrap state, and that the Wrap and Theme buttons do not move between "Syncing…" and "Backed up …" (the label keeps a fixed width).
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 12n: English and Turkish UI
- **Status:** ✅ Completed (2026-10-23)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `AGENTS.md` (Primary Language Invariant), `apps/web/src/theme/colorScheme.ts`, `apps/web/src/preferences/devicePreferences.ts`, `packages/core/src/errors.ts`
- **Target Files (Create/Modify):**
  - `apps/web/src/i18n/` (dictionaries `en.ts`, `tr.ts`, the `t()` helper, locale preference)
  - `apps/web/src/components/**/*.tsx`, `apps/desktop/src/*.tsx` (strings moved to the dictionaries)
  - `apps/web/src/runtime/createRuntime.ts` (user-facing messages)
  - `apps/web/src/components/VaultSettings.tsx` (language choice)
  - `apps/web/tests/i18n.test.tsx`
- **Step-by-Step Instructions:**
  1. A small typed translation layer without a library: an English dictionary as the source of keys and a Turkish one of the same type, so a missing key fails the type check; `t(key, params)` reactive through a Solid signal. Parameters are always inserted as text, never as HTML.
  2. Move every user-facing string of the web and desktop UI (labels, headings, notes, tooltips, placeholders, `aria-label`s, status texts, confirmations, the runtime's messages) into the dictionaries and translate them to Turkish. Packages keep their English messages; the UI maps error codes to translated text.
  3. Language follows the system (`navigator.language`, Turkish for `tr*`, otherwise English) until the user chooses English or Türkçe in the settings; the choice is a per-device preference like the theme, and sets the document's `lang`.
  4. Format times and dates with the chosen locale (`Intl`; "18:05" in Turkish instead of the fixed `en-US` "06:05 PM"), sort note, folder and category names with `Intl.Collator` for the locale, use locale-aware case changes (İ/ı), and handle counts with plural rules instead of "file(s)".
  5. Turkish runs longer: check the status bar, buttons, tabs and dialogs in both languages (screenshots) so nothing overflows or shifts.
  6. Tests run in English as before; add tests that both dictionaries have the same keys and no empty values, switching the language, the system default, locale time formats and Turkish sorting.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 13a: Drive-Only Sync (No Hosted Relay) and an Optional Own Relay
- **Status:** ✅ Completed (2026-10-23)
- **Type:** Backend/Service
- **Read-Only Context Files:** `packages/sync/src/engine/syncEngine.ts`, `packages/sync/src/backup/snapshotScheduler.ts`, `packages/sync/src/catchup/catchUp.ts`, `apps/relay/src/config.rs`
- **Target Files (Create/Modify):**
  - `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/src/App.tsx`
  - `apps/desktop/src/App.tsx`
  - `apps/web/src/preferences/devicePreferences.ts`
  - `apps/web/src/components/SyncStatusBar.tsx`
  - `apps/web/src/components/VaultSettings.tsx`
  - `apps/web/tests/sync.test.tsx`
- **Step-by-Step Instructions:**
  1. No hosted relay for now (no monthly server cost). Drive backup and catch-up run on their own whenever the user is signed in, without a relay connection: catch up at unlock, on "Sync now" and on a regular interval, and back up as today (12e). Other devices see changes after their next catch-up, not instantly.
  2. Production builds have no default relay: drop the `ws://127.0.0.1:8787` fallback outside development, so the app never tries to connect to a relay that is not there. The status bar says "Synced via Google Drive" (with the last catch-up time) instead of "Offline; changes are queued".
  3. Advanced, per device, in the desktop app only: let the user enter their own relay URL (`wss://` only, except `ws://localhost` for development) for instant sync, and turn it off again. The web app keeps its strict CSP (no relay but the one it was built with, `VITE_RELAY_URL`) and explains how to self-host instead. Explain that the relay sees only encrypted frames, but receives the user's short-lived Google ID token to sign in, so it must be a relay they trust; a self-hosted relay must accept AnkyLock's OAuth client ids (`GOOGLE_CLIENT_ID`).
  4. With a relay set, everything works as today (live sync, outbox, peer catch-up); without one, the outbox still queues hierarchy and text changes into the next Drive backup, and nothing is lost (no Last-Write-Wins).
  5. Test Drive-only sync between two devices, no relay connection attempts without a URL, entering and removing an own relay, and the status texts.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 13b: Security Review and Hardening (Before Going Public)
- **Status:** ✅ Completed (2026-10-23)
- **Type:** Security
- **Read-Only Context Files:** `AGENTS.md`, `SPEC.md`, `.claude/skills/crypto-audit/SKILL.md`, `apps/desktop/src-tauri/capabilities/`, `apps/desktop/src-tauri/tauri.conf.json`
- **Target Files (Create/Modify):**
  - `docs/security/threat-model.md`
  - `docs/security/review-2026.md`
  - `.gitleaks.toml`
  - `deny.toml`
  - Fixes in the files the review names
- **Step-by-Step Instructions:**
  1. Write a threat model: assets (note plaintext, the passphrase and vault key, Google tokens), trust boundaries (page and workers, Tauri IPC, Google Drive, the relay, the update channel) and attackers (a malicious page or dependency, a stolen device, a hostile relay, Drive access, network attackers).
  2. Scan the whole git history for secrets with gitleaks before the repository becomes public; rotate anything found. Allow-list the relay's test-only RSA keys (`apps/relay/tests/fixtures/*.pem`) or generate them at test time instead.
  3. Audit dependencies: `pnpm audit`, `cargo audit` and `cargo deny` (advisories, licenses compatible with AGPL-3.0, banned or duplicate crates).
  4. Review by hand, with the `crypto-audit` and `security-review` skills: plaintext never leaves the device unencrypted (Drive, relay, logs, exports only on request); XSS paths (no `innerHTML`, link handling, strict CSP on web and desktop); OAuth (state, nonce, token storage, revoke); Tauri commands and capabilities (least privilege, `link_open` schemes, `export_save` paths); export file names (path traversal inside zips); the relay (auth, frame limits, per-account channels, DoS); the ServiceWorker cache; and the update channel. Re-evaluate the desktop CSP's `connect-src wss:` (any host), which the own-relay setting of 13a needs.
  5. Fix what the review finds, each with a test, and record findings and decisions in `docs/security/review-2026.md`.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && cargo test --workspace && bash .claude/skills/crypto-audit/scripts/scan.sh packages apps
``` 

---

### Task 13c: License and Documentation
- **Status:** ✅ Completed (2026-10-23)
- **Type:** Documentation
- **Read-Only Context Files:** `SPEC.md`, `AGENTS.md`, `docs/security/threat-model.md`
- **Target Files (Create/Modify):**
  - `LICENSE`
  - `README.md`
  - `SECURITY.md`
  - `CONTRIBUTING.md`
  - `THIRD_PARTY_NOTICES.md`
  - `package.json`, `apps/*/package.json`, `packages/*/package.json`, `Cargo.toml` (license fields)
- **Step-by-Step Instructions:**
  1. License the project under AGPL-3.0-or-later: the full `LICENSE` text, the SPDX id in every `package.json` and Cargo manifest, and a short notice in the README.
  2. Write a detailed README: what AnkyLock is and promises (zero-knowledge E2EE, local-first, no account beyond Google for Drive), how it works (vault key from the passphrase, AES-256-GCM, Drive appdata backups, the optional relay), screenshots, download and install for Linux, the web app, building from source, running your own relay, architecture overview and the release process.
  3. `SECURITY.md`: how to report a vulnerability privately (GitHub private advisories), what is in scope, and a link to the threat model. `CONTRIBUTING.md`: setup, the commands from `AGENTS.md`, conventions, and that contributions are under AGPL-3.0.
  4. `THIRD_PARTY_NOTICES.md`: licenses of bundled assets and dependencies, including the OFL fonts (Fredoka, Plus Jakarta Sans, JetBrains Mono), generated from the dependency tree where possible.
- **Verification:**
``` bash
pnpm -r run typecheck && cargo test --workspace
``` 

---

### Task 13d: CI Pipeline with Security Checks
- **Status:** ✅ Completed (2026-10-23)
- **Type:** DevOps
- **Read-Only Context Files:** `AGENTS.md`, `package.json`, `deny.toml`, `.gitleaks.toml`
- **Target Files (Create/Modify):**
  - `.github/workflows/ci.yml`
  - `.github/workflows/codeql.yml`
  - `.github/dependabot.yml`
  - `eslint.config.js`, `package.json` (lint scripts)
  - `tests/browser/` (Playwright)
- **Step-by-Step Instructions:**
  1. Add ESLint (strict TypeScript, no `any`, Solid rules) and a `lint` script in every package, so `pnpm -r run lint` from `AGENTS.md` works; fix what it reports.
  2. On every push and pull request: install with the frozen lockfile, typecheck, lint, unit and integration tests, build, `cargo clippy`, `cargo test`, the crypto scan, `pnpm audit`, `cargo deny`, and gitleaks. Cache pnpm and cargo; pin actions to commit SHAs.
  3. CodeQL for JavaScript/TypeScript and Rust, and Dependabot for npm, cargo and GitHub Actions.
  4. Playwright tests of the built web app in Chromium and WebKit: create, lock and unlock a vault, write a note, export, theme, against a fake Google and Drive.
- **Verification:**
``` bash
pnpm -r run lint && pnpm -r run typecheck && pnpm -r run test && cargo clippy --workspace --all-targets && cargo test --workspace
``` 

---

### Task 13e: Landing Site (ankylock.com)
- **Status:** ✅ Completed (2026-10-24)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `README.md`, `docs/design/logo-expressions.html`, `apps/web/src/theme/colorScheme.ts`, `apps/web/src/theme/fonts.ts`
- **Target Files (Create/Modify):**
  - `apps/site/` (new static site: home, download, privacy, terms)
  - `pnpm-workspace.yaml`
- **Step-by-Step Instructions:**
  1. A fast static site in the app's look (logo with its expressions, Fredoka wordmark, Plus Jakarta Sans): what AnkyLock does, how it works (your passphrase, your key, encrypted before it leaves the device; Google Drive holds only ciphertext), what it promises and what it does not do. Buttons: "Go to AnkyLock" (`app.ankylock.com`), "Download" (`/download`) and GitHub; room for a donation button later.
  2. System, Light and Dark themes: follows the browser by default, the visitor can switch, and the choice is remembered on that device only.
  3. In English and Turkish like the app (12n), following the browser's language with a switch; the privacy and terms pages start in English, with a Turkish version after legal review.
  4. `/download`: the Linux packages (AppImage, .deb, .rpm) linked from the latest GitHub Release with their SHA-256 checksums and install steps; Windows and macOS marked "coming later, or build from source".
  5. `/privacy` and `/terms`, required for the Google OAuth consent screen: what Google data is used (sign-in identity, the hidden app folder in Drive) and that note content is never readable by AnkyLock.
  6. No third-party scripts, trackers or CDNs; self-hosted fonts; accessible and readable on phones.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && pnpm -r run build
``` 

---

### Task 13f: Hosting on Cloudflare (ankylock.com, app.ankylock.com)
- **Status:** ✅ Completed (2026-10-27)
- **Type:** DevOps/Release
- **Read-Only Context Files:** `apps/web/vite.config.ts`, `apps/web/src/sw/cachePolicy.ts`, `apps/site/`
- **Target Files (Create/Modify):**
  - `apps/site/public/_headers`, `apps/site/public/_redirects`
  - `apps/web/public/_headers`
  - `.github/workflows/deploy.yml`
  - `README.md` (deployment and secrets)
- **Step-by-Step Instructions:**
  1. Agree the Cloudflare setup with the user: two Cloudflare Pages projects, the site on `ankylock.com` (with `www.ankylock.com` redirecting to it) and the web app on `app.ankylock.com`; DNS and TLS in the existing Cloudflare account; deploys from CI on `main` with a scoped API token kept in GitHub secrets.
  2. Security headers on both: a strict CSP (no inline scripts, `connect-src` limited to Google and an own relay set by the user), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and `frame-ancestors 'none'`; no source maps or dotfiles deployed. Long-lived caching for hashed assets, no caching for `index.html` and `sw.js`.
  3. Google OAuth for production: the web client's authorized origin `https://app.ankylock.com` and its redirect URI, the consent screen with the app name, logo, `ankylock.com`, the privacy and terms pages, and Google's verification of the requested scopes (`openid email drive.appdata`).
  4. Check the live sites with Mozilla Observatory, securityheaders.com and an OWASP ZAP baseline scan; fix what they report.
- **Verification:**
``` bash
pnpm -r run build && curl -sI https://ankylock.com https://app.ankylock.com
``` 

---

### Task 13g: GitHub Releases for Linux
- **Status:** ✅ Completed (2026-10-27)
- **Type:** DevOps/Release
- **Read-Only Context Files:** `apps/desktop/src-tauri/tauri.conf.json`, `apps/desktop/src-tauri/tauri.linux.conf.json`, `README.md`
- **Target Files (Create/Modify):**
  - `.github/workflows/release.yml`
  - `apps/desktop/src-tauri/tauri.conf.json`
  - `apps/desktop/src-tauri/Cargo.toml`, `apps/desktop/package.json` (updater plugin)
  - `CHANGELOG.md`
  - `README.md` (release steps)
- **Step-by-Step Instructions:**
  1. A tag (`v*`) builds the Linux packages in CI, AppImage, .deb and .rpm, with the production web client ids compiled in from GitHub secrets, and publishes them to a GitHub Release with release notes from `CHANGELOG.md`.
  2. Publish `SHA256SUMS` and GitHub artifact attestations (build provenance) for every file, so downloads can be verified.
  3. Enable the Tauri updater for the AppImage: the update manifest on the GitHub Release, signed with a key kept only in CI secrets; the app checks on launch and asks before installing.
  4. Windows and macOS stay out of releases for now (see Later); the README explains building them from source.
  5. Generate `THIRD_PARTY_NOTICES.md` (`pnpm notices`) from the release's own lockfiles, ship it with every package and attach it to the GitHub Release. CI does not check the committed copy on every push (Dependabot cannot regenerate it), so refresh that copy with each release.
- **Verification:**
``` bash
pnpm -r run build && cargo test --workspace && pnpm --filter @ankylock/desktop tauri build --bundles appimage,deb,rpm
``` 

---

### Task 14a: "Uncategorized" System View
- **Status:** ✅ Completed (2026-12-02)
- **Type:** Domain/Frontend
- **Read-Only Context Files:** `SPEC.md` (BR-HIER-01, BR-HIER-04), `packages/core/src/constants.ts`, `apps/web/src/components/sidebar/treeRows.ts`, `apps/desktop/src-tauri/src/commands/mod.rs`
- **Target Files (Create/Modify):**
  - `SPEC.md` (BR-HIER-01), `AGENTS.md` (system categories invariant)
  - `packages/core/src/constants.ts` (+ tests)
  - `apps/desktop/src-tauri/src/commands/mod.rs` and the category/folder/note command tests
  - `apps/web/src/components/sidebar/{CategoryList.tsx,treeRows.ts}`, `apps/web/src/stores/workspaceStore.ts`
  - `apps/web/src/i18n/{en,tr}.ts`
  - `apps/web/tests/treeRows.test.ts`
- **Step-by-Step Instructions:**
  1. Add a fourth system category, `system_uncategorized` ("Uncategorized", "Kategorisiz"), listed after All Notes. Like the others it is an immutable view, not a container: nothing can be assigned to it, renamed, deleted or reparented (BR-HIER-01), in TypeScript and in the Rust commands alike.
  2. The view lists what belongs to no category, the same way a custom category lists its own items: live, unarchived root folders with no category (with their subtrees) and loose notes with no category. No schema change and no migration.
  3. Update SPEC BR-HIER-01 and the AGENTS.md invariant to name the fourth view.
  4. Test the view's rows (root folders and their subtrees, loose notes, archived and trashed items left out) and that assigning `system_uncategorized` is refused in core and in Rust.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run test && cargo test --workspace
```

### Task 14b: Filter the Sidebar by Name
- **Status:** ✅ Completed (2026-12-02)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/components/sidebar/{FolderTree.tsx,treeRows.ts}`, `apps/web/src/keyboard/shortcuts.ts`, `apps/web/src/components/sidebar/SortMenu.tsx`
- **Target Files (Create/Modify):**
  - `apps/web/src/components/sidebar/{FolderTree.tsx,treeRows.ts}` and a filter field component
  - `apps/web/src/keyboard/shortcuts.ts`, the shortcut guide
  - `apps/web/src/i18n/{en,tr}.ts`
  - `apps/web/tests/treeRows.test.ts`, `apps/web/tests/shortcuts.test.ts`, a component test
- **Step-by-Step Instructions:**
  1. A search button in the tree header (next to sort) and a shortcut (desktop Mod+Shift+F, web Alt+Shift+F) open a filter field above the tree; Escape or the close button clears and closes it.
  2. It filters the current view (selected system category, custom category or folder) by note and folder names as the user types: case-insensitive in the UI language, matching anywhere in the name. Names only, never note bodies.
  3. A matching note shows with its ancestor folders, which are shown expanded while filtering even if they were collapsed; a matching folder shows with its ancestors, its own contents following its expanded state. Leaving the filter restores the previous expanded state. Sort order and virtual scrolling stay as they are.
  4. Titles are decrypted lazily as rows render; while filtering, load every title in the view first (as sorting by name already does). Note bodies are never loaded.
  5. An empty result says so. Narrow screens get the button with a 40 px touch target.
  6. Test the row filtering (ancestors, forced expansion, folders, case and Turkish letters, empty result), the shortcut, and the field (typing, Escape).
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test
```

### Task 15a: Migrate to Solid 2
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Dependencies
- **Read-Only Context Files:** the Solid 2 release notes and migration guide, `packages/editor/src/components/CodeMirrorView.tsx`, `apps/web/src/stores/workspaceStore.ts`, `eslint.config.js`
- **Target Files (Create/Modify):**
  - `package.json` files that depend on `solid-js` or `vite-plugin-solid` (`apps/desktop`, `apps/web`, `packages/editor`, `tests`), `pnpm-lock.yaml`
  - the Solid components, stores and tests that use APIs Solid 2 changed
  - `.github/dependabot.yml` only if a rule is needed for the new packages
- **Step-by-Step Instructions:**
  1. Dependabot ignores `solid-js` 2.x since 2026-12-15 (PR #39, `@dependabot ignore this major version`). Re-enable it when the migration starts: reopen #39 or comment `@dependabot unignore solid-js`.
  2. Move `solid-js` to the current 2.x release and `vite-plugin-solid` to the version that supports it, at exact versions, written by hand. CI on #39 showed what breaks: `solid-js/web` is no longer a module of `solid-js`, `on` and the `JSX` namespace are no longer exported from `solid-js`, and `createEffect`/`createMemo` now take 2–3 arguments.
  3. Check that `eslint-plugin-solid` supports Solid 2 before relying on its rules.
  4. Keep the memory rules (one mounted EditorView, `onCleanup` for every listener, virtualized lists) and the existing test coverage; don't loosen strict types to get through the migration.
  5. Confirm the desktop app and the web app by hand: open, unlock, edit, switch tabs, sidebar filter and drag-and-drop.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

### Task 15b: Move to pnpm 12
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Tooling
- **Read-Only Context Files:** the pnpm 11 and 12 release notes, `package.json`, `pnpm-workspace.yaml`, `.github/workflows/*.yml`, `.github/dependabot.yml`
- **Target Files (Create/Modify):**
  - `package.json` (`packageManager`, `engines.pnpm`), `pnpm-lock.yaml`, `pnpm-workspace.yaml`
  - `.github/workflows/*.yml` if `pnpm/action-setup` needs a newer version
  - `README.md` and `TASKS.md` prerequisites (`pnpm 9+`)
- **Step-by-Step Instructions:**
  1. The repository uses pnpm 10.34.6; the current release is 12.x. Read the breaking changes of 11 and 12 first, especially for the lockfile format, settings (the release-age limit, overrides, allowed build scripts) and workspace protocol.
  2. Install the new pnpm locally (the user runs the install), set `packageManager` to the exact version and raise `engines.pnpm`, then regenerate the lockfile with `pnpm install` and review its diff.
  3. Keep the supply-chain settings in force: the 7-day minimum release age, the `pnpm.overrides` security pins and the allowed build scripts. Confirm each still applies under the new version.
  4. Make sure CI (`pnpm/action-setup`), the release and deploy workflows, and Dependabot's npm jobs work with the new lockfile.
- **Verification:**
``` bash
pnpm install --frozen-lockfile && pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

### Task 15c: About AnkyLock (Version and Update Check)
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Desktop
- **Read-Only Context Files:** `apps/desktop/src/updates.ts`, `apps/desktop/src-tauri/src/main.rs` (where the updater is registered for AppImages only), `apps/web/src/App.tsx` (ServiceWorker update), `apps/web/src/components/{SyncStatusBar.tsx,ShortcutGuide.tsx,Popover.tsx}`, `apps/web/vite.config.ts`
- **Target Files (Create/Modify):**
  - an About dialog component in `apps/web/src/components/`, opened from a status bar button and from the shortcut guide
  - `apps/desktop/src/updates.ts`, a typed IPC command that tells whether the app runs as an AppImage
  - `apps/web/vite.config.ts` (build-time version and commit)
  - `apps/web/src/i18n/{en,tr}.ts`
  - component and update-check tests in `apps/web/tests/` and `apps/desktop/tests/`
- **Step-by-Step Instructions:**
  1. Neither app shows its version today; the only place it appears is the update prompt. Add an About dialog, opened from a status bar button and from the shortcut guide (F1), closed with Escape.
  2. It shows the logo and name, the version, the license (AGPL-3.0-or-later) and links to the source code, the release notes, the third-party notices, and the privacy and terms pages on ankylock.com.
  3. Version: the desktop app reads its own version from Tauri (`tauri.conf.json`) and says how it was installed (AppImage, .deb or .rpm). The web app deploys from `main` rather than from release tags, so it shows the short commit and build date, injected at build time.
  4. A "Check for updates" button with clear states: checking, up to date, a newer version (with the install or reload action the update prompt already offers), and failed or offline. The AppImage checks with the updater on demand (reuse `findDesktopUpdate`). The .deb and .rpm builds have no updater: they say that updates come from the package or the download page and link to it. The web app asks its ServiceWorker registration for an update.
  5. All strings in English and Turkish through the locale dictionaries; 40 px touch targets on narrow screens; no new global CSS.
  6. Test the dialog's content per platform, each update state (with a fake `UpdaterApi` and a fake ServiceWorker registration), the .deb/.rpm message and the injected web version.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && cargo clippy --workspace --all-targets && cargo test --workspace
```

### Task 16a: Import Text Files (Picker and Drag-and-Drop)
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Desktop
- **Read-Only Context Files:** `packages/core/src/constants.ts` (`MAX_NOTE_PLAINTEXT_BYTES`, `MAX_NOTE_NAME_LENGTH`), `packages/sync/src/crdt/noteName.ts`, `packages/editor/src/extensions/language.ts`, `apps/web/src/stores/workspaceStore.ts`, `apps/web/src/runtime/createRuntime.ts` (`openDoc`), `apps/web/src/dnd/dragDropManager.ts`, `apps/web/src/export/` (worker pattern, name rules), `apps/desktop/src-tauri/tauri.conf.json`
- **Target Files (Create/Modify):**
  - `apps/web/src/import/` (file reading and validation, a Dedicated Web Worker for decoding)
  - `apps/web/src/stores/workspaceStore.ts`, `apps/web/src/runtime/createRuntime.ts`
  - `apps/web/src/components/Workspace.tsx`, `apps/web/src/components/sidebar/{ContextMenu,FolderTree,CategoryList}.tsx`, `apps/web/src/components/VaultSettings.tsx` (vault menu entry), the shortcut guide
  - `apps/desktop/src/{App.tsx,fileDrops.ts}`, `apps/desktop/src-tauri/src/{main.rs,navigation.rs,commands/import.rs}`, its permission and capability entries
  - `apps/web/src/i18n/{en,tr}.ts`
  - tests in `apps/web/tests/` and `tests/` (e2e)
- **Step-by-Step Instructions:**
  1. Import plain text files as notes, from an "Import file…" entry (the vault menu and the tree's context menu for folders and categories) that opens the system file picker, and by dropping files from the OS onto the app. Several files at once are allowed; each one becomes its own note. Folders are not imported (a dropped directory is skipped with a message).
  2. Limits: at most `MAX_NOTE_PLAINTEXT_BYTES` (10 MB) per file, checked before reading. The content must be valid UTF-8 (`TextDecoder` with `fatal: true`) without NUL bytes; anything else counts as binary and is skipped. Strip a UTF-8 BOM and normalize CRLF/CR to LF. Read and decode in a Web Worker, never on the main thread.
  3. The note's name is the file name, extension included, cut to `MAX_NOTE_NAME_LENGTH`, so syntax highlighting picks the language as it does for a renamed note. An imported note is a named, regular note, not an `Untitled-N` scratchpad. Its text goes in through the note's Y.Doc like typed text, so it is encrypted, persisted, synced and backed up the usual way; no plaintext outside the existing pipeline.
  4. Where it lands: dropped on a folder row, into that folder; on a category row, into that category with no folder; elsewhere (editor, empty tree, picker from the vault menu), at the top of the current view like the tree's `root` drop target. In All Notes, Uncategorized, Archive and Trash that means no folder and no category. Dropping files never triggers the internal note/folder move (keep the private `DRAG_MIME` check).
  5. The last imported note opens in a tab, and the folder it went into opens in the tree with every folder above it, so the new note is visible there. Skipped files (too large, binary, directory, read error) are listed in one short message with the reason for each; the others are still imported.
  6. Desktop: WebKitGTK shows a file drag to the page but never hands it the dropped files, so the desktop app takes OS file drops through Tauri's drag-and-drop event and reads them with IPC commands that only accept the paths of the last drop. The drop target is the tree row under the pointer. A navigation guard keeps the window on the app, so an unhandled drop can never open a file in its place. Confirm the sidebar's internal drag-and-drop and tab reordering still work in WebKitGTK.
  7. All strings in English and Turkish; the shortcut guide mentions drag-and-drop import; a visible drop highlight while files are dragged over the window.
  8. Test validation (size, invalid UTF-8, NUL, BOM, CRLF), naming (extension kept, length cut), target resolution per view and row, the skipped-files message, and that file drops never move tree items.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check && bash .claude/skills/crypto-audit/scripts/scan.sh apps/web/src/import
```

### Task 16b: Editor and App Color Themes
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/theme/{colorScheme,fonts}.ts`, `packages/editor/src/extensions/theme.ts`, `apps/web/src/preferences/devicePreferences.ts`, `apps/web/src/main.tsx`, `apps/desktop/src/index.tsx`, `apps/web/src/components/{SyncStatusBar,VaultSettings,ThemeIcon}.tsx`, `THIRD_PARTY_NOTICES.md`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/theme.ts` and a theme registry (editor palette and syntax colors per theme)
  - `apps/web/src/theme/colorScheme.ts` (app colors per theme, preferences)
  - `apps/web/src/main.tsx`, `apps/desktop/src/index.tsx` (paint the chosen theme before first render)
  - `apps/web/src/components/VaultSettings.tsx` (an Appearance section with the pickers)
  - `apps/web/src/i18n/{en,tr}.ts`, `THIRD_PARTY_NOTICES.md`
  - `apps/web/tests/colorScheme.test.tsx`, `packages/editor/tests/` theme tests
- **Step-by-Step Instructions:**
  1. Keep the mode choice (System, Light, Dark) as it is, in the status bar and the vault menu. Add two per-device preferences, the light theme and the dark theme; the mode picks which one is shown, and System still switches live with the OS. Unknown stored values fall back to the default.
  2. Themes, each with app colors (every `ThemeColors` token), the editor palette and the syntax colors:
     - Light: Default (Light+, today's colors), GitHub Light, Solarized Light, Catppuccin Latte.
     - Dark: Default (Dark+, today's colors), GitHub Dark, Solarized Dark, Catppuccin Mocha, Dracula, One Dark, Nord.
  3. Take the colors from each theme's official MIT-licensed source and record where each palette came from; derive app tokens the theme doesn't define (hover, active, field and button backgrounds) from its own colors. App text and muted text must reach WCAG AA (4.5:1) on their backgrounds; syntax colors stay as the theme defines them.
  4. Add each theme's license and copyright to `THIRD_PARTY_NOTICES.md`.
  5. An Appearance section in the vault settings with a light-theme and a dark-theme picker; each option shows a small swatch (background, text, accent, a few syntax colors) and is keyboard and screen-reader usable, with 40 px touch targets on narrow screens. Changing a theme applies at once, with no reload and without remounting the editor.
  6. Apply the chosen theme before first paint on web and desktop (no flash), and keep `color-scheme`, the PWA `theme-color`, the desktop title bar and the font weight per scheme in step.
  7. No new global CSS; colors stay CSS custom properties set inline on the root, as today.
  8. Test the preferences (defaults, persistence, fallback), mode and theme together under System changes, the AA contrast of every theme's text and muted colors, that every theme defines every token, and the picker.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

---

## 0.3.0: Markdown Notes

Markdown notes get a live preview that can be edited in place, like Obsidian's, and Notion-like ways to add elements. The note stays plain Markdown text in its Y.Doc: the preview is decorations over the editor, and every action (ticking a box, inserting a table) is an ordinary text edit, so CRDT merging, encryption and sync are untouched and no migration is needed. The extensions live in `packages/editor` and work on the editor's text alone, never on Yjs, the vault or the runtime, so a future vault-less text editor (see Later) can reuse them as they are. Labels come in as props, like `SearchLabels`. Decisions marked "Decide with the user" are asked at the start of the task that needs them.

### Task 17a: Markdown Live Preview
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Editor
- **Read-Only Context Files:** `packages/editor/src/extensions/{language,links,search,wordWrap,theme,themes}.ts`, `packages/editor/src/components/CodeMirrorView.tsx`, `apps/web/src/preferences/devicePreferences.ts`, `apps/web/src/components/{Workspace,SyncStatusBar}.tsx`, `apps/web/src/keyboard/shortcutGuide.ts`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/markdown/` (live preview extension, its styles in the editor theme)
  - `packages/editor/src/components/CodeMirrorView.tsx` (a `preview` prop, reconfigured without remounting)
  - `apps/web/src/preferences/devicePreferences.ts`, `apps/web/src/components/Workspace.tsx` (toggle button and shortcut, shown for Markdown notes only)
  - `apps/web/src/keyboard/shortcutGuide.ts`, `apps/web/src/i18n/{en,tr}.ts`
  - `packages/editor/tests/`, `apps/web/tests/`
- **Step-by-Step Instructions:**
  1. Decide with the user: whether the preview state is remembered per note or once for all Markdown notes on this device, and which mode Markdown notes open in.
  2. A note counts as Markdown when its detected language is Markdown (its `.md` name or content, as `noteLanguage` decides); other notes never show the toggle. Expose that from the editor state, not from the Y.Doc.
  3. With preview on, lines away from the cursor and the selection hide their Markdown marks and show the result: headings at their sizes, bold, italic, strikethrough, inline code, fenced code blocks (still highlighted), block quotes, bullet and numbered lists, horizontal rules, and links (shown as their text, opened as today: `http(s)` only, with the modifier). The line with the cursor, or any line a selection touches, shows its raw text so it edits as source.
  4. Build decorations from the incremental Lezer syntax tree (`@codemirror/lang-markdown` with GFM), for the visible ranges only, so long notes stay cheap. No HTML in a note is ever rendered: it stays text. Images are not loaded (a remote image would tell its server when the note is read); show the alt text or the address.
  5. A toggle button for the active Markdown note and a shortcut, listed in the shortcut guide; toggling restyles the open editor without remounting it, and undo history and cursor survive. Preview off is today's plain editor.
  6. Colors come from the active theme (headings, quotes, code), so every theme keeps working.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

### Task 17b: Clickable To-Do Lists and List Editing
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Editor
- **Read-Only Context Files:** `packages/editor/src/extensions/markdown/`, `packages/editor/src/components/CodeMirrorView.tsx`, `apps/web/src/layout/screen.ts` (touch targets)
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/markdown/` (task list widgets, list keymap)
  - `apps/web/src/keyboard/shortcutGuide.ts`, `apps/web/src/i18n/{en,tr}.ts`
  - `packages/editor/tests/`, `apps/web/tests/`, `tests/` (e2e)
- **Step-by-Step Instructions:**
  1. In preview, `- [ ]` and `- [x]` items show a real checkbox (`role="checkbox"`, `aria-checked`, labelled by the item's text) that a click, a tap or the keyboard toggles; a done item is struck through and muted. Toggling rewrites only the box's character, as one undoable edit, so concurrent edits elsewhere in the note merge as usual.
  2. Checkboxes are 40 px touch targets on narrow screens. Read-only notes (Trash) show the boxes but do not toggle them.
  3. List editing in both modes: Enter in a list item continues the list (bullet, number incremented, or a new unchecked box); Enter on an empty item ends the list; Tab and Shift+Tab indent and outdent the item.
  4. A shortcut toggles the box of the item at the cursor, also with preview off.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

### Task 17c: Insert Menu, Toolbar and Formatting Shortcuts
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Editor
- **Read-Only Context Files:** `packages/editor/src/extensions/markdown/`, `packages/editor/src/extensions/search.ts` (labels pattern), `apps/web/src/components/sidebar/ContextMenu.tsx` (menu keyboard handling), `apps/web/src/layout/screen.ts`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/markdown/` (slash menu, formatting commands)
  - `apps/web/src/components/` (preview toolbar for Markdown notes), `apps/web/src/components/Workspace.tsx`
  - `apps/web/src/keyboard/shortcutGuide.ts`, `apps/web/src/i18n/{en,tr}.ts`
  - `packages/editor/tests/`, `apps/web/tests/`, `tests/` (e2e)
- **Step-by-Step Instructions:**
  1. Decide with the user: the menu's items and their order (proposed: to-do, bullet list, numbered list, heading 1 to 3, table, code block, quote, divider) and whether the toolbar shows only in preview.
  2. Typing `/` at the start of a line (or after only whitespace) in a Markdown note opens a menu of elements; typing filters it, arrow keys and Enter choose, Escape closes it and keeps the typed text. The chosen element is inserted as Markdown with the cursor where typing continues. It is a listbox screen readers can follow.
  3. A toolbar above the editor for Markdown notes offers the same elements, plus bold, italic, strikethrough, inline code and link for the selection; 40 px targets on narrow screens.
  4. Formatting shortcuts (bold, italic, strikethrough, inline code, link) wrap or unwrap the selection; they do not clash with the app's existing shortcuts and are listed in the shortcut guide.
  5. Every insertion is one undoable text edit.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

### Task 17d: Markdown Tables
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/Editor
- **Read-Only Context Files:** `packages/editor/src/extensions/markdown/`, the GFM table grammar of `@lezer/markdown`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/markdown/` (table rendering, table commands)
  - `apps/web/src/i18n/{en,tr}.ts`, the shortcut guide
  - `packages/editor/tests/`, `apps/web/tests/`, `tests/` (e2e)
- **Step-by-Step Instructions:**
  1. In preview, a GFM table away from the cursor renders as a table with its column alignments; with the cursor inside, it shows as source, its columns padded to line up.
  2. "Table" in the insert menu and the toolbar inserts a small table (header and two rows).
  3. In a table, Tab and Shift+Tab move between cells, Enter in the last row adds a row, and commands add and remove rows and columns; each is one undoable edit that keeps the table valid Markdown.
  4. Pipes inside cells stay escaped; a malformed table stays plain text rather than breaking the note.
  5. If this task runs long, 0.3.0 may ship without it and tables come in 0.3.1; decide with the user when 17a to 17c are done.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

### Task 17e: Shortcut Guide Filter and Collapsible Groups
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Frontend/UI
- **Read-Only Context Files:** `apps/web/src/keyboard/{shortcutGuide,shortcuts}.ts`, `apps/web/src/layout/screen.ts`, `apps/web/src/components/sidebar/styles.ts`
- **Target Files (Create/Modify):**
  - `apps/web/src/components/ShortcutGuide.tsx`
  - `apps/web/src/i18n/{en,tr}.ts`
  - `apps/web/tests/shortcutGuide.test.tsx`
- **Step-by-Step Instructions:**
  1. The guide (F1) has grown to six groups and close to forty shortcuts. Each group becomes a collapsible section whose heading is a button (`aria-expanded`, `aria-controls`); all start collapsed when the guide opens (user, 2026-12-16).
  2. A filter field at the top, focused when the guide opens, matches group names (showing the whole group), action names in the app's language and the keys as printed (`Ctrl+B`, `⌘B`), ignoring case and spaces, with Turkish dotless and dotted i treated alike. While it has text, groups with matches show expanded with only the matching rows, others are hidden, and "No shortcuts match" shows when nothing does; clearing it restores the groups as the user left them.
  3. Escape still closes the guide; on narrow screens the field and headings are touch-sized.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test
```

### Task 17f: Landing Site and Screenshots for 0.3.0
- **Status:** ✅ Completed (2026-12-16)
- **Type:** Site/Docs
- **Read-Only Context Files:** `apps/site/src/content/home.ts`, `apps/site/vite.config.ts`, `tests/playwright.config.ts`, `tests/browser/{steps,import.pw}.ts`
- **Target Files (Create/Modify):**
  - `tests/screenshots/` and `tests/playwright.screenshots.config.ts` (a script that makes the screenshots), `package.json` and `tests/package.json` (`pnpm screenshots`)
  - `docs/screenshots/` (the images), `README.md`
  - `apps/site/src/content/home.ts`, `apps/site/src/i18n/{en,tr}.ts`, `apps/site/src/styles/site.css`, `apps/site/vite.config.ts` and the asset list it serves, `apps/site/tests/`
- **Step-by-Step Instructions:**
  1. The site's feature cards date from 0.2.0 and its one screenshot from Task 13c. Decisions (user, 2026-12-16): a new "Markdown notes" card (preview, to-dos, `/` menu and toolbar, tables); the editor card names the color themes; the export card covers import too.
  2. `pnpm screenshots` drives the production web app with Playwright in Chromium: creates a vault, imports made-up demo notes (English, no real data) into folders, and writes the images to `docs/screenshots/`. Main image: a Markdown note in preview in the default dark theme. Gallery: the same note in a light theme, a code note in another color theme, and the narrow-screen (phone) layout.
  3. The home page shows the main image under the features and the gallery below it, with alt text in both languages; images load lazily with their sizes set, under the site's CSP (no inline styles). README shows the new main image.
- **Verification:**
``` bash
pnpm screenshots && pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

---

## 0.3.1: Code Completion

### Task 18a: Completion in Code Notes
- **Type:** Frontend/Editor
- **Read-Only Context Files:** `packages/editor/src/extensions/markdown/insert.ts` (the `/` menu's `autocompletion` setup), `packages/editor/src/extensions/{language,indentation}.ts`, `packages/editor/src/components/CodeMirrorView.tsx`, `apps/web/src/preferences/devicePreferences.ts`
- **Target Files (Create/Modify):**
  - `packages/editor/src/extensions/` (completion for code notes, one `autocompletion` setup shared with the `/` menu)
  - `packages/editor/src/components/CodeMirrorView.tsx`, `apps/web/src/preferences/devicePreferences.ts`, `apps/web/src/components/` (the preference toggle)
  - `apps/web/src/keyboard/shortcutGuide.ts`, `apps/web/src/i18n/{en,tr}.ts`
  - `packages/editor/tests/`, `apps/web/tests/`, `tests/` (e2e)
- **Step-by-Step Instructions:**
  1. Decide with the user: whether suggestions open while typing or only on Ctrl+Space, the default (on or off), which key accepts a suggestion (Enter or Tab, keeping Tab's indentation and list behavior), and whether other languages get suggestions from the note's own words.
  2. Code notes use the completions their CodeMirror language already ships (JavaScript/TypeScript keywords, snippets and names in the note; Python, CSS, HTML and SQL keywords, properties and tags). No language service, no type information, nothing from other files or packages.
  3. A device preference turns completion in code notes on and off, like word wrap; Markdown notes keep the `/` menu whatever it says.
  4. Every completion runs in the editor's state only: no network, nothing leaves the note.
- **Verification:**
``` bash
pnpm -r run typecheck && pnpm -r run lint && pnpm -r run test && pnpm build:check
```

---

## Later (Not Planned Yet)

- **Hosted relay** on `relay.ankylock.com` if traffic grows: containerized stateless relay (small non-root image, `/healthz`), configured through the environment, over `wss://` with TLS.
- **Windows and macOS releases:** signed MSI/NSIS for Windows (system rounded corners, see 12l) and a signed, notarized DMG for macOS (transparent rounded window), both with the updater.
- **Flatpak** on Flathub.
- **Donation button** on the site and in the app.
- **Plain text editor (later, not scheduled):** reuses the editor package as it is, including the 0.3.0 Markdown preview. Open a text file from the file manager (AnkyLock as the default app for `.md`, `.js` and the like) in a vault-less editor window, edit it and save it back with Ctrl+S, with no vault, sync or backup involved. Undecided: a mode inside AnkyLock built as a self-contained module (separate entry and window, no vault/crypto imports), or a separate app in this monorepo ("AnkyText"; check the name first). "Save to vault" is not needed: dropping the file on AnkyLock already imports it.
- **Custom color themes (later, not scheduled):** a panel to make one's own theme, starting from a copy of an existing one. Ask for 6 to 8 base colors (background, text, accent, keyword, string, comment, function, type) and derive the rest as the built-in themes do, with an Advanced section for every color; preview live; warn, without blocking, when text or muted text falls below WCAG AA. Stored on this device like the other theme preferences, with JSON export and import (optionally importing a VS Code theme JSON). Accept only `#rrggbb`, `#rrggbbaa` and `rgba(…)` values, since they end up in CodeMirror's generated CSS, and reuse one custom theme slot while previewing, since every highlight style definition mints new CSS classes.
- **Tables edited in place (later, not scheduled):** 17d shows a table's Markdown while the cursor is in it, as the rest of the preview does. Editing it as a table instead, as Obsidian does: the table stays drawn and each cell is edited where it is. Two ways were weighed (2026-12-16). (B) A focused cell becomes a plain input holding that cell's Markdown, each keystroke written back to the cell's range in the note; the input keeps IME, paste and mobile keyboards native. About twice 17d. (A) A small CodeMirror editor per cell, as Obsidian does; about three times 17d, with focus, selection, undo and shortcuts split between nested editors, so not chosen. Risks of (B): redrawing the table must not take the focus from the cell being typed in; an edit from another device can move the input's cursor; Ctrl+Z must go to the note's undo and come back to the right cell; pasted line breaks and pipes need converting; very large tables (over about 200 rows) stay Markdown; search does not reach into a drawn table; jsdom cannot test focus, so it needs Playwright, WebKit included (CI only on Linux). Reuses 17d's table model, alignment and row/column commands.
- **Change a vault's passphrase (re-key):** re-encrypt the vault under a new key, which also raises vaults created before Task 13b from 100,000 to 600,000 PBKDF2 iterations; other devices then open the vault again with the new passphrase.

---

## Dependency Graph & Critical Path

``` text
Task 1 (Workspace & Config)
   │
   ├──► Task 2 (Core Types & Enums)
   │       │
   │       ├──► Task 3 (Crypto Engine)
   │       │       │
   │       │       └──► Task 6 (Yjs CRDT & Outbox Pipeline)
   │       │               │
   │       │               └──► Task 7 (Rust Axum Blind Relay)
   │       │
   │       └──► Task 4 (SQLite DDL & Rust Manager)
   │               │
   │               └──► Task 5 (Storage Adapters)
   │
   ├──► Task 8 (CodeMirror 6 Editor) ──┐
   │                                    ▼
   └──► Task 9 (Tree Navigation & Tabs UI)
           │
           ├──► Task 10 (Retention Purge & Drive Backup)
           │       │
           │       └──► Task 10b (Folder Trash & Archive Lifecycle)
           │
           └──► Task 11 (Tauri Desktop App Wiring)
                   │
                   ├──► Task 11b (Web SPA Entry & PWA)
                   │
                   ├──► Task 11c (Google Sign-In & Sync/Backup Activation)
                   │       ├──► Task 11g (Vault Identity & Multiple Local Vaults)
                   │       │       └──► Task 11h (Open an Existing Vault from Drive)
                   │       │               ├──► Task 11d (Web Google Sign-In)
                   │       │               └──► Task 11i (Vault Management)
                   │       ├──► Task 11e (Offline Catch-Up & Hierarchy Sync)
                   │       └──► Task 11f (UI Polish)
                   │               ├──► Task 11j (Editor Word Wrap)
                   │               └──► Task 11k (Narrow Screens & Touch)
                   │
                   ├──► Task 12b (Peer Catch-Up on Connect)
                   └──► Task 12 (E2E Verification & Hardening)
                           ├──► Task 12c (Light/Dark Theme & Sidebar Rows)
                           │       └──► Task 12d (Clickable Links)
                           ├──► Task 12e (Periodic Backup & Close Guard)
                           ├──► Task 12f (Export with Optional Zip Password)
                           ├──► Task 12g (Delete All Drive Data)
                           ├──► Task 12h (Remove a Locked Vault from the Picker)
                           ├──► Task 12i (Tab Indents in the Editor)
                           ├──► Task 12j (Animated Logo with Lock/Unlock Expressions)
                           │       └──► Task 12k (App Fonts)
                           │               └──► Task 12l (Rounded Corners)
                           │                       └──► Task 12m (Status Bar Buttons)
                           │                               └──► Task 12n (English & Turkish UI)
                           └──► Task 13a (Drive-Only Sync, after 12c–12m)
                                   └──► Task 13b (Security Review & Hardening, after 12n)
                                           └──► Task 13c (License & Documentation)
                                                   └──► Task 13d (CI Pipeline & Security Checks)
                                                           ├──► Task 13e (Landing Site)
                                                           │       └──► Task 13f (Cloudflare Hosting)
                                                           └──► Task 13g (GitHub Releases for Linux)
                                                                   └──► Task 14a (Uncategorized View, 0.2.3)
                                                                           └──► Task 14b (Sidebar Name Filter, 0.2.3)
                                                                                   ├──► Task 15a (Migrate to Solid 2)
                                                                                   ├──► Task 15b (Move to pnpm 12)
                                                                                   └──► Task 15c (About AnkyLock)
                                                                                           ├──► Task 16a (Import Text Files, 0.2.7)
                                                                                           └──► Task 16b (Color Themes, 0.2.7)
                                                                                                   └──► Task 17a (Markdown Live Preview, 0.3.0)
                                                                                                           └──► Task 17b (To-Do Lists)
                                                                                                                   └──► Task 17c (Insert Menu & Toolbar)
                                                                                                                           └──► Task 17d (Tables)
                                                                                                                                   └──► Task 17e (Shortcut Guide Filter)
                                                                                                                                           └──► Task 17f (Landing Site for 0.3.0)
                                                                                                   └──► Task 18a (Completion in Code Notes, 0.3.1; after 17c)
``` 
