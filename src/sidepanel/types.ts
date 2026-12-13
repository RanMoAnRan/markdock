import type { AiSite } from '../types/ai';
import type { BookmarkItem } from '../types/bookmark';

export type SidebarView = 'tree' | 'recent' | 'frequent';

export type ModalState =
  | null
  | {
      mode: 'add_bookmark';
      title: string;
      url: string;
      parentId: string;
    }
  | {
      mode: 'edit_bookmark';
      id: string;
      title: string;
      url: string;
      parentId: string;
      initialParentId: string;
    }
  | {
      mode: 'add_folder';
      parentId: string;
      title: string;
    }
  | {
      mode: 'edit_folder';
      id: string;
      title: string;
      parentId: string;
      initialParentId: string;
    }
  | {
      mode: 'add_ai_site';
      title: string;
      url: string;
    };

export type ContextMenuState =
  | null
  | {
      kind: 'bookmark';
      x: number;
      y: number;
      bookmark: BookmarkItem;
    }
  | {
      kind: 'folder';
      x: number;
      y: number;
      node: chrome.bookmarks.BookmarkTreeNode;
      isProtectedRoot: boolean;
    }
  | {
      kind: 'ai_site';
      x: number;
      y: number;
      site: AiSite;
    };
