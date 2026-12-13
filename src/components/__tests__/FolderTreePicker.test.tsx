import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FolderTreePicker } from '../FolderTreePicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: chrome.bookmarks.BookmarkTreeNode[] = [
  {
    id: '0',
    title: '',
    syncing: false,
    children: [
      {
        id: '1',
        parentId: '0',
        title: '书签栏',
        syncing: false,
        children: [
          {
            id: '11',
            parentId: '1',
            title: '前端开发',
            syncing: false,
            children: [],
          },
        ],
      },
      {
        id: '2',
        parentId: '0',
        title: '其他书签',
        syncing: false,
        children: [
          {
            id: '21',
            parentId: '2',
            title: '工作归档',
            syncing: false,
            children: [
              {
                id: '211',
                parentId: '21',
                title: '季度报告',
                syncing: false,
                children: [],
              },
            ],
          },
        ],
      },
    ],
  },
];

describe('FolderTreePicker enhancements', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('filters folders by keyword or pinyin and auto-expands matching branches', async () => {
    await act(async () => {
      root.render(
        <FolderTreePicker
          roots={roots}
          selectedFolderId="1"
          onSelect={vi.fn()}
        />,
      );
    });

    const filterInput = container.querySelector(
      'input[aria-label="筛选目录"]',
    ) as HTMLInputElement | null;
    expect(filterInput).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(filterInput, 'jidu');
      filterInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const visibleItems = Array.from(
      container.querySelectorAll('[role="treeitem"]'),
    ).map((el) => el.textContent ?? '');

    expect(visibleItems.some((t) => t.includes('季度报告'))).toBe(true);
    expect(visibleItems.some((t) => t.includes('工作归档'))).toBe(true);
    expect(visibleItems.some((t) => t.includes('前端开发'))).toBe(false);
  });

  it('creates a subfolder inline without submitting outer form and selects the new folder', async () => {
    const onSelect = vi.fn();
    const onOuterSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onCreateSubfolder = vi.fn(async () => '12');

    await act(async () => {
      root.render(
        <form onSubmit={onOuterSubmit}>
          <FolderTreePicker
            roots={roots}
            selectedFolderId="1"
            onSelect={onSelect}
            onCreateSubfolder={onCreateSubfolder}
          />
        </form>,
      );
    });

    const newFolderBtn = container.querySelector(
      'button[aria-label="在当前选中目录下新建子文件夹"]',
    ) as HTMLButtonElement | null;
    expect(newFolderBtn).not.toBeNull();

    await act(async () => {
      newFolderBtn!.click();
    });

    const nameInput = container.querySelector(
      'input[aria-label="新子文件夹名称"]',
    ) as HTMLInputElement | null;
    expect(nameInput).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(nameInput, 'AI 工具');
      nameInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      nameInput!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    expect(onOuterSubmit).not.toHaveBeenCalled();
    expect(onCreateSubfolder).toHaveBeenCalledWith('1', 'AI 工具');
    expect(onSelect).toHaveBeenCalledWith('12');
  });

  it('shows disabledReason tooltip on disabled folders', async () => {
    await act(async () => {
      root.render(
        <FolderTreePicker
          roots={roots}
          selectedFolderId="1"
          disabledFolderIds={new Set(['11'])}
          disabledReason="不能移入自身或子文件夹"
          onSelect={vi.fn()}
        />,
      );
    });

    const disabledItem = Array.from(
      container.querySelectorAll('[role="treeitem"]'),
    ).find((el) => el.textContent?.includes('前端开发'));

    expect(disabledItem?.getAttribute('aria-disabled')).toBe('true');
    expect(disabledItem?.getAttribute('title')).toBe('不能移入自身或子文件夹');
  });
});
