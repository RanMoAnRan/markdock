import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookmarkItem, FolderNode } from '../../types/bookmark';
import { AllBookmarksTab } from '../AllBookmarksTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: chrome.bookmarks.BookmarkTreeNode[] = [
  {
    id: '0',
    title: '',
    syncing: false,
    children: [
      { id: '1', parentId: '0', title: '书签栏', syncing: false, children: [] },
      { id: '2', parentId: '0', title: '其他书签', syncing: false, children: [] },
    ],
  },
];

const folders: FolderNode[] = [
  { id: '1', parentId: '0', title: '书签栏', path: ['书签栏'], bookmarkCount: 1 },
  { id: '2', parentId: '0', title: '其他书签', path: ['其他书签'], bookmarkCount: 0 },
];

const bookmarks: BookmarkItem[] = [
  {
    id: '10',
    parentId: '1',
    title: 'GitHub',
    url: 'https://github.com',
    dateAdded: 1000,
    folderPath: ['书签栏'],
  },
];

describe('AllBookmarksTab inline bookmark folder editing', () => {
  let container: HTMLDivElement;
  let root: Root;
  let updateMock: ReturnType<typeof vi.fn>;
  let moveMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    updateMock = vi.fn(async () => ({}));
    moveMock = vi.fn(async () => ({}));
    vi.stubGlobal('chrome', {
      bookmarks: {
        update: updateMock,
        move: moveMock,
      },
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('allows changing the bookmark folder when editing inline', async () => {
    const onBookmarksUpdated = vi.fn(async () => {});
    const onNotify = vi.fn();

    await act(async () => {
      root.render(
        <AllBookmarksTab
          roots={roots}
          bookmarks={bookmarks}
          folders={folders}
          scanResults={[]}
          whitelist={[]}
          onDeleteBookmarks={async () => []}
          onAddWhitelist={async () => {}}
          onBookmarksUpdated={onBookmarksUpdated}
          onNotify={onNotify}
        />,
      );
    });

    const editBtn = container.querySelector('button[title^="编辑"]') as HTMLButtonElement | null;
    expect(editBtn).not.toBeNull();

    await act(async () => {
      editBtn!.click();
    });

    const folderSelect = container.querySelector('select[aria-label="选择所属目录"]') as HTMLSelectElement | null;
    expect(folderSelect).not.toBeNull();
    expect(folderSelect?.value).toBe('1');

    await act(async () => {
      folderSelect!.value = '2';
      folderSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const saveBtn = container.querySelector('button[title="保存"]') as HTMLButtonElement | null;
    expect(saveBtn).not.toBeNull();

    await act(async () => {
      saveBtn!.click();
    });

    expect(updateMock).toHaveBeenCalledWith('10', {
      title: 'GitHub',
      url: 'https://github.com',
    });
    expect(moveMock).toHaveBeenCalledWith('10', { parentId: '2' });
    expect(onBookmarksUpdated).toHaveBeenCalled();
  });

  it('saves on Enter and cancels on Escape when focused on inline folder select', async () => {
    const onBookmarksUpdated = vi.fn(async () => {});
    const onNotify = vi.fn();

    await act(async () => {
      root.render(
        <AllBookmarksTab
          roots={roots}
          bookmarks={bookmarks}
          folders={folders}
          scanResults={[]}
          whitelist={[]}
          onDeleteBookmarks={async () => []}
          onAddWhitelist={async () => {}}
          onBookmarksUpdated={onBookmarksUpdated}
          onNotify={onNotify}
        />,
      );
    });

    await act(async () => {
      (container.querySelector('button[title^="编辑"]') as HTMLButtonElement).click();
    });

    const folderSelect = container.querySelector('select[aria-label="选择所属目录"]') as HTMLSelectElement;
    await act(async () => {
      folderSelect.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(container.querySelector('select[aria-label="选择所属目录"]')).toBeNull();

    await act(async () => {
      (container.querySelector('button[title^="编辑"]') as HTMLButtonElement).click();
    });

    const folderSelect2 = container.querySelector('select[aria-label="选择所属目录"]') as HTMLSelectElement;
    await act(async () => {
      folderSelect2.value = '2';
      folderSelect2.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      folderSelect2.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });

    expect(moveMock).toHaveBeenCalledWith('10', { parentId: '2' });
    expect(onBookmarksUpdated).toHaveBeenCalled();
  });

  it('batch moves selected bookmarks to target folder', async () => {
    const twoBookmarks: BookmarkItem[] = [
      ...bookmarks,
      {
        id: '11',
        parentId: '1',
        title: 'MDN',
        url: 'https://developer.mozilla.org',
        dateAdded: 2000,
        folderPath: ['书签栏'],
      },
    ];
    const onBookmarksUpdated = vi.fn(async () => {});
    const onNotify = vi.fn();

    await act(async () => {
      root.render(
        <AllBookmarksTab
          roots={roots}
          bookmarks={twoBookmarks}
          folders={folders}
          scanResults={[]}
          whitelist={[]}
          onDeleteBookmarks={async () => []}
          onAddWhitelist={async () => {}}
          onBookmarksUpdated={onBookmarksUpdated}
          onNotify={onNotify}
        />,
      );
    });

    const selectAllCheckbox = container.querySelector(
      'input[aria-label="全选当前页"]',
    ) as HTMLInputElement;
    await act(async () => {
      selectAllCheckbox.click();
    });

    const batchSelect = container.querySelector(
      'select[aria-label="选择批量移动目标目录"]',
    ) as HTMLSelectElement | null;
    expect(batchSelect).not.toBeNull();

    await act(async () => {
      batchSelect!.value = '2';
      batchSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const batchMoveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('移动选中'),
    );
    expect(batchMoveBtn).toBeDefined();

    await act(async () => {
      batchMoveBtn!.click();
    });

    expect(moveMock).toHaveBeenCalledTimes(2);
    expect(moveMock).toHaveBeenNthCalledWith(1, '11', { parentId: '2' });
    expect(moveMock).toHaveBeenNthCalledWith(2, '10', { parentId: '2' });
    expect(onBookmarksUpdated).toHaveBeenCalled();
    expect(onNotify).toHaveBeenCalledWith(expect.stringContaining('已移动 2 条书签'), 'success');
  });
});
