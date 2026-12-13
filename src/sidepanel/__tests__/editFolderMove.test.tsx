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
            id: '11',
            parentId: '1',
            title: '前端资料',
            syncing: false,
            children: [
              {
                id: '111',
                parentId: '11',
                title: 'React 文档',
                syncing: false,
                children: [],
              },
            ],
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

describe('SidePanelApp edit folder move', () => {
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
            bcp_expanded_folders: ['1', '11'],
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

  it('disables self and descendants in folder picker and moves folder to selected valid parent', async () => {
    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const editFolderBtns = container.querySelectorAll('button[title="编辑文件夹"]');
    expect(editFolderBtns.length).toBeGreaterThan(0);

    await act(async () => {
      (editFolderBtns[0] as HTMLButtonElement).click();
    });
    await flushMicrotasks();

    const tree = container.querySelector('[role="tree"][aria-label="书签目录树"]');
    expect(tree).not.toBeNull();

    const initialSelected = tree?.querySelector('[role="treeitem"][aria-selected="true"]');
    expect(initialSelected?.textContent).toContain('书签栏');

    const treeItems = Array.from(tree?.querySelectorAll('[role="treeitem"]') ?? []);
    const selfItem = treeItems.find((el) => el.textContent?.includes('前端资料'));
    expect(selfItem).toBeDefined();
    expect(selfItem?.getAttribute('aria-disabled')).toBe('true');

    // Expand self folder in picker to inspect descendant disabled state
    const expandSelfBtn = selfItem?.querySelector(
      'button[aria-label="展开子目录"]',
    ) as HTMLButtonElement | null;
    expect(expandSelfBtn).not.toBeNull();
    await act(async () => {
      expandSelfBtn!.click();
    });

    const descendantItem = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    ).find((el) => el.textContent?.includes('React 文档'));
    expect(descendantItem).toBeDefined();
    expect(descendantItem?.getAttribute('aria-disabled')).toBe('true');

    // Clicking disabled self/descendant should not change selection away from 书签栏
    await act(async () => {
      (selfItem as HTMLElement).click();
      (descendantItem as HTMLElement).click();
    });
    expect(
      tree?.querySelector('[role="treeitem"][aria-selected="true"]')?.textContent,
    ).toContain('书签栏');

    // Expand 其他书签 and pick 工作归档
    const otherItem = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    ).find((el) => el.textContent?.includes('其他书签'));
    const expandOtherBtn = otherItem?.querySelector(
      'button[aria-label="展开子目录"]',
    ) as HTMLButtonElement | null;
    expect(expandOtherBtn).not.toBeNull();
    await act(async () => {
      expandOtherBtn!.click();
    });

    const targetFolder = Array.from(
      tree?.querySelectorAll('[role="treeitem"]') ?? [],
    ).find((el) => el.textContent?.includes('工作归档'));
    expect(targetFolder).toBeDefined();

    await act(async () => {
      (targetFolder as HTMLElement).click();
    });

    const nameInput = container.querySelector('form input[type="text"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(nameInput, '前端精选');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushMicrotasks();

    expect(updateMock).toHaveBeenCalledWith('11', { title: '前端精选' });
    expect(moveMock).toHaveBeenCalledWith('11', { parentId: '21' });
  });

  it('updates title without moving when parent folder stays unchanged', async () => {
    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const editFolderBtns = container.querySelectorAll('button[title="编辑文件夹"]');
    expect(editFolderBtns.length).toBeGreaterThan(0);

    await act(async () => {
      (editFolderBtns[0] as HTMLButtonElement).click();
    });
    await flushMicrotasks();

    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushMicrotasks();

    expect(updateMock).toHaveBeenCalledWith('11', { title: '前端资料' });
    expect(moveMock).not.toHaveBeenCalled();
  });
});
