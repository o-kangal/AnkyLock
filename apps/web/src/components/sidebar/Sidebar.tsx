import { createSignal, Show, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { FolderId } from '@ankylock/core';
import type { LogoFace } from '../../runtime/logoFace.js';
import { AnkyLogo } from '../AnkyLogo.jsx';
import { createDragDropManager } from '../../dnd/dragDropManager.js';
import { useImport } from '../../import/importFiles.js';
import type { WorkspaceStore } from '../../stores/workspaceStore.js';
import { CategoryList } from './CategoryList.jsx';
import { ContextMenu, type MenuTarget, type RenameNote } from './ContextMenu.jsx';
import { FolderTree } from './FolderTree.jsx';
import { tokens } from './styles.js';

export interface SidebarProps {
  readonly store: WorkspaceStore;
  /** Shows the logo and name on top. */
  readonly logoFace?: Accessor<LogoFace>;
  /** Enables "Rename" in a note's menu. */
  readonly renameNote?: RenameNote;
  /** Counts the requests (the shortcut) to open the tree's name filter. */
  readonly filterRequests?: Accessor<number>;
  /** A folder the tree opens, with its ancestors (after an import into it). */
  readonly reveal?: Accessor<{ readonly folderId: FolderId } | null>;
}

/** Left navigation: the logo, then categories, then the virtualized folder/note tree. */
export function Sidebar(props: SidebarProps): JSX.Element {
  const [dropError, setDropError] = createSignal<string | null>(null);
  // One workspace store per opened vault; the sidebar is remounted with a new one.
  const imports = useImport();
  const dnd = createDragDropManager(
    untrack(() => props.store),
    setDropError,
    imports ? (candidates, target) => imports.drop(candidates, target) : undefined,
  );
  const [menu, setMenu] = createSignal<{ item: MenuTarget; x: number; y: number } | null>(null);
  const openMenu = (event: MouseEvent, item: MenuTarget): void => {
    setMenu({ item, x: event.clientX, y: event.clientY });
  };

  return (
    <aside
      style={{
        display: 'flex',
        'flex-direction': 'column',
        height: '100%',
        'min-width': '0',
        font: tokens.font,
        background: tokens.surface,
        'border-right': `1px solid ${tokens.border}`,
      }}
    >
      <Show when={props.logoFace}>
        {(face) => (
          <div
            style={{
              display: 'flex',
              'align-items': 'center',
              gap: '10px',
              padding: '12px 12px 8px',
              'font-family': tokens.brandFamily,
              'font-size': '18px',
              'font-weight': '600',
              'letter-spacing': '0',
            }}
          >
            <AnkyLogo face={face()()} size={44} background={tokens.surface} />
            AnkyLock
          </div>
        )}
      </Show>
      <CategoryList store={props.store} dnd={dnd} onItemMenu={openMenu} />
      <Show when={dropError()}>
        <div role="alert" style={{ color: tokens.danger, padding: '4px 8px' }} onClick={() => setDropError(null)}>
          {dropError()}
        </div>
      </Show>
      <FolderTree
        store={props.store}
        dnd={dnd}
        onItemMenu={openMenu}
        {...(props.filterRequests ? { filterRequests: props.filterRequests } : {})}
        {...(props.reveal ? { reveal: props.reveal } : {})}
      />
      <Show when={menu()}>
        {(open) => (
          <ContextMenu
            store={props.store}
            item={open().item}
            x={open().x}
            y={open().y}
            move={(item, target) => dnd.drop(item, target)}
            {...(props.renameNote ? { rename: props.renameNote } : {})}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </aside>
  );
}
