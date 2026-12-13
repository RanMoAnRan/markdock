import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SidePanelApp from '../SidePanelApp';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sampleTree: chrome.bookmarks.BookmarkTreeNode[] = [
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
            id: '10',
            parentId: '1',
            title: 'GitHub',
            url: 'https://github.com',
            dateAdded: 1000,
            syncing: false,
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
            children: [],
          },
        ],
      },
    ],
  },
];

async function flushMicrotasks(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe('SidePanelApp edit bookmark folder selection', () => {
  let container: HTMLDivElement;
  let root: Root;
  let updateMock: ReturnType<typeof vi.fn>;
  let moveMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    updateMock = vi.fn(async () => ({}));
    moveMock = vi.fn(async () => ({}));

    vi.stubGlobal('chrome', {
      bookmarks: {
        getTree: vi.fn(async () => sampleTree),
        update: updateMock,
        move: moveMock,
      },
      storage: {
        local: {
          get: vi.fn(async () => ({
            bcp_expanded_folders: ['1'],
          })),
          set: vi.fn(async () => {}),
          remove: vi.fn(async () => {}),
        },
        onChanged: {
          addListener: vi.fn(),
          removeListener: vi.fn(),
        },
      },
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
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

  it('shows folder tree picker in edit bookmark modal and moves bookmark when folder changes', async () => {
    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const editButtons = container.querySelectorAll('button[title="编辑"]');
    expect(editButtons.length).toBeGreaterThan(0);

    await act(async () => {
      (editButtons[0] as HTMLButtonElement).click();
    });
    await flushMicrotasks();

    const tree = container.querySelector('[role="tree"][aria-label="书签目录树"]');
    expect(tree).not.toBeNull();

    const initialSelected = tree?.querySelector('[role="treeitem"][aria-selected="true"]');
    expect(initialSelected?.textContent).toContain('书签栏');

    const otherBookmarksItem = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    ).find((el) => el.textContent?.includes('其他书签'));
    expect(otherBookmarksItem).toBeDefined();

    const expandBtn = otherBookmarksItem?.querySelector(
      'button[aria-label="展开子目录"]',
    ) as HTMLButtonElement | null;
    expect(expandBtn).not.toBeNull();

    await act(async () => {
      expandBtn!.click();
    });

    const treeItems = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    );
    const targetFolderItem = treeItems.find((el) =>
      el.textContent?.includes('工作归档'),
    );
    expect(targetFolderItem).toBeDefined();

    await act(async () => {
      (targetFolderItem as HTMLElement).click();
    });

    const submitBtn = container.querySelector('form button[type="submit"]');
    expect(submitBtn).not.toBeNull();

    await act(async () => {
      submitBtn!.closest('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    await flushMicrotasks();

    expect(updateMock).toHaveBeenCalledWith('10', {
      title: 'GitHub',
      url: 'https://github.com',
    });
    expect(moveMock).toHaveBeenCalledWith('10', { parentId: '21' });
  });

  it('does not call chrome.bookmarks.move when folder stays unchanged during edit', async () => {
    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const editButtons = container.querySelectorAll('button[title="编辑"]');
    await act(async () => {
      (editButtons[0] as HTMLButtonElement).click();
    });
    await flushMicrotasks();

    const submitBtn = container.querySelector('form button[type="submit"]');
    expect(submitBtn).not.toBeNull();

    await act(async () => {
      submitBtn!.closest('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    await flushMicrotasks();

    expect(updateMock).toHaveBeenCalledWith('10', {
      title: 'GitHub',
      url: 'https://github.com',
    });
    expect(moveMock).not.toHaveBeenCalled();
  });

  it('auto-expands target folder after moving bookmark and persists expanded folders', async () => {
    const storageSetMock = vi.fn(async () => {});
    vi.stubGlobal('chrome', {
      bookmarks: {
        getTree: vi.fn(async () => sampleTree),
        update: updateMock,
        move: moveMock,
      },
      storage: {
        local: {
          get: vi.fn(async () => ({
            bcp_expanded_folders: ['1'],
          })),
          set: storageSetMock,
          remove: vi.fn(async () => {}),
        },
        onChanged: {
          addListener: vi.fn(),
          removeListener: vi.fn(),
        },
      },
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
      },
    });

    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const editButtons = container.querySelectorAll('button[title="编辑"]');
    await act(async () => {
      (editButtons[0] as HTMLButtonElement).click();
    });
    await flushMicrotasks();

    const tree = container.querySelector('[role="tree"][aria-label="书签目录树"]');
    const otherBookmarksItem = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    ).find((el) => el.textContent?.includes('其他书签'));
    const expandBtn = otherBookmarksItem?.querySelector(
      'button[aria-label="展开子目录"]',
    ) as HTMLButtonElement;
    await act(async () => {
      expandBtn.click();
    });

    const targetFolderItem = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    ).find((el) => el.textContent?.includes('工作归档'));
    await act(async () => {
      (targetFolderItem as HTMLElement).click();
    });

    const submitBtn = container.querySelector('form button[type="submit"]');
    await act(async () => {
      submitBtn!.closest('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    await flushMicrotasks();

    expect(storageSetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        bcp_expanded_folders: expect.arrayContaining(['1', '2', '21']),
      }),
    );
  });

  it('prevents duplicate submissions while saving and shows error toast when update fails', async () => {
    let rejectUpdate!: (err: Error) => void;
    const deferredUpdate = vi.fn(
      () =>
        new Promise((_, reject) => {
          rejectUpdate = reject;
        }),
    );

    vi.stubGlobal('chrome', {
      bookmarks: {
        getTree: vi.fn(async () => sampleTree),
        update: deferredUpdate,
        move: moveMock,
      },
      storage: {
        local: {
          get: vi.fn(async () => ({
            bcp_expanded_folders: ['1'],
          })),
          set: vi.fn(async () => {}),
          remove: vi.fn(async () => {}),
        },
        onChanged: {
          addListener: vi.fn(),
          removeListener: vi.fn(),
        },
      },
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
      },
    });

    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const editButtons = container.querySelectorAll('button[title="编辑"]');
    await act(async () => {
      (editButtons[0] as HTMLButtonElement).click();
    });
    await flushMicrotasks();

    const form = container.querySelector('form')!;
    const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement;

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(deferredUpdate).toHaveBeenCalledTimes(1);
    expect(submitBtn.disabled).toBe(true);

    await act(async () => {
      rejectUpdate(new Error('bookmark missing'));
    });
    await flushMicrotasks();

    expect(container.textContent).toContain('操作失败');
    expect(container.querySelector('form')).not.toBeNull();
    expect((container.querySelector('form button[type="submit"]') as HTMLButtonElement).disabled).toBe(false);
  });
});
