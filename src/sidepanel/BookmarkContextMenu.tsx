import type { RefObject } from 'react';
import {
  AppWindow,
  BookmarkPlus,
  Copy,
  ExternalLink,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  LocateFixed,
  Pencil,
  Pin,
  PinOff,
  Power,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { BookmarkItem } from '../types/bookmark';
import type { ContextMenuState } from './types';

interface BookmarkContextMenuProps {
  contextMenu: NonNullable<ContextMenuState>;
  menuRef: RefObject<HTMLDivElement | null>;
  loadedAiIds: string[];
  pinnedIdSet: ReadonlySet<string>;
  onClose: () => void;
  onSelectDockTarget: (id: string) => void;
  onRefreshAiSite: (id: string) => void;
  onOpenAiInNewTab: (url: string) => void;
  onUnloadAiSite: (id: string) => void;
  onDeleteAiSite: (id: string) => void;
  onOpenUrl: (
    url: string,
    target: 'current' | 'new_tab_active' | 'new_tab_bg' | 'new_window' | 'incognito',
    bookmarkId: string,
  ) => void;
  onLocateNode: (id: string) => void;
  onEditBookmark: (bookmark: BookmarkItem) => void;
  onCopyUrl: (url: string) => void;
  onTogglePin: (id: string) => void;
  onDeleteBookmark: (bookmark: BookmarkItem) => void;
  onOpenAllInFolder: (folderId: string) => void;
  onBookmarkCurrentTab: (folderId: string) => void;
  onAddSubfolder: (folderId: string) => void;
  onEditFolder: (node: chrome.bookmarks.BookmarkTreeNode) => void;
  onExpandSubtree: (node: chrome.bookmarks.BookmarkTreeNode, expand: boolean) => void;
  onDeleteFolderTree: (node: chrome.bookmarks.BookmarkTreeNode) => void;
}

const menuBtnClass =
  'flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer';

export function BookmarkContextMenu({
  contextMenu,
  menuRef,
  loadedAiIds,
  pinnedIdSet,
  onClose,
  onSelectDockTarget,
  onRefreshAiSite,
  onOpenAiInNewTab,
  onUnloadAiSite,
  onDeleteAiSite,
  onOpenUrl,
  onLocateNode,
  onEditBookmark,
  onCopyUrl,
  onTogglePin,
  onDeleteBookmark,
  onOpenAllInFolder,
  onBookmarkCurrentTab,
  onAddSubfolder,
  onEditFolder,
  onExpandSubtree,
  onDeleteFolderTree,
}: BookmarkContextMenuProps) {
  return (
    <div
      ref={menuRef}
      style={{ left: contextMenu.x, top: contextMenu.y }}
      className="fixed z-50 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1.5 shadow-xl text-xs text-slate-700 dark:text-slate-200"
    >
      {contextMenu.kind === 'ai_site' ? (
        <>
          <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 truncate">
            {contextMenu.site.name}
          </div>
          <button
            type="button"
            onClick={() => {
              const id = contextMenu.site.id;
              onClose();
              onSelectDockTarget(id);
              onRefreshAiSite(id);
            }}
            className={menuBtnClass}
          >
            <RotateCw className="h-3.5 w-3.5 text-slate-400" />
            <span>刷新页面</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const url = contextMenu.site.url;
              onClose();
              onOpenAiInNewTab(url);
            }}
            className={menuBtnClass}
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            <span>在新标签页打开</span>
          </button>
          {loadedAiIds.includes(contextMenu.site.id) && (
            <button
              type="button"
              onClick={() => {
                const id = contextMenu.site.id;
                onClose();
                onUnloadAiSite(id);
              }}
              className={menuBtnClass}
            >
              <Power className="h-3.5 w-3.5 text-amber-500" />
              <span>休眠释放内存</span>
            </button>
          )}
          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              const id = contextMenu.site.id;
              onClose();
              onDeleteAiSite(id);
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>删除此 AI</span>
          </button>
        </>
      ) : contextMenu.kind === 'bookmark' ? (
        <>
          <button
            type="button"
            onClick={() => {
              const { url, id } = contextMenu.bookmark;
              onClose();
              onOpenUrl(url, 'new_tab_active', id);
            }}
            className={menuBtnClass}
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            <span>在新标签页打开</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const { url, id } = contextMenu.bookmark;
              onClose();
              onOpenUrl(url, 'new_tab_bg', id);
            }}
            className={menuBtnClass}
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            <span>在后台新标签页打开</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const { url, id } = contextMenu.bookmark;
              onClose();
              onOpenUrl(url, 'new_window', id);
            }}
            className={menuBtnClass}
          >
            <AppWindow className="h-3.5 w-3.5 text-slate-400" />
            <span>在新窗口打开</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const { url, id } = contextMenu.bookmark;
              onClose();
              onOpenUrl(url, 'incognito', id);
            }}
            className={menuBtnClass}
          >
            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
            <span>在无痕窗口打开</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            onClick={() => {
              const id = contextMenu.bookmark.id;
              onClose();
              onLocateNode(id);
            }}
            className={menuBtnClass}
          >
            <LocateFixed className="h-3.5 w-3.5 text-slate-400" />
            <span>在目录中定位</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const b = contextMenu.bookmark;
              onClose();
              onEditBookmark(b);
            }}
            className={menuBtnClass}
          >
            <Pencil className="h-3.5 w-3.5 text-slate-400" />
            <span>编辑书签</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const url = contextMenu.bookmark.url;
              onClose();
              onCopyUrl(url);
            }}
            className={menuBtnClass}
          >
            <Copy className="h-3.5 w-3.5 text-slate-400" />
            <span>复制链接地址</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const id = contextMenu.bookmark.id;
              onClose();
              onTogglePin(id);
            }}
            className={menuBtnClass}
          >
            {pinnedIdSet.has(contextMenu.bookmark.id) ? (
              <>
                <PinOff className="h-3.5 w-3.5 text-amber-500" />
                <span>取消置顶</span>
              </>
            ) : (
              <>
                <Pin className="h-3.5 w-3.5 text-slate-400" />
                <span>置顶到顶部</span>
              </>
            )}
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            onClick={() => {
              const b = contextMenu.bookmark;
              onClose();
              onDeleteBookmark(b);
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>删除（移入回收站）</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              const id = contextMenu.node.id;
              onClose();
              onOpenAllInFolder(id);
            }}
            className={menuBtnClass}
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            <span>打开全部书签</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            onClick={() => {
              const id = contextMenu.node.id;
              onClose();
              onBookmarkCurrentTab(id);
            }}
            className={menuBtnClass}
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-slate-400" />
            <span>在此新建书签</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const id = contextMenu.node.id;
              onClose();
              onAddSubfolder(id);
            }}
            className={menuBtnClass}
          >
            <FolderPlus className="h-3.5 w-3.5 text-slate-400" />
            <span>新建子文件夹</span>
          </button>
          {!contextMenu.isProtectedRoot && (
            <button
              type="button"
              onClick={() => {
                const n = contextMenu.node;
                onClose();
                onEditFolder(n);
              }}
              className={menuBtnClass}
            >
              <Pencil className="h-3.5 w-3.5 text-slate-400" />
              <span>编辑文件夹</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            onClick={() => {
              const n = contextMenu.node;
              onClose();
              onExpandSubtree(n, true);
            }}
            className={menuBtnClass}
          >
            <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
            <span>展开全部子目录</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const n = contextMenu.node;
              onClose();
              onExpandSubtree(n, false);
            }}
            className={menuBtnClass}
          >
            <Folder className="h-3.5 w-3.5 text-slate-400" />
            <span>收起全部子目录</span>
          </button>

          {!contextMenu.isProtectedRoot && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  const n = contextMenu.node;
                  onClose();
                  onDeleteFolderTree(n);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>删除文件夹</span>
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
