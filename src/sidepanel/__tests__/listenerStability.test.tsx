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

describe('SidePanelApp global listener stability', () => {
  let container: HTMLDivElement;
  let root: Root;
  let addMessageListener: ReturnType<typeof vi.fn>;
  let removeMessageListener: ReturnType<typeof vi.fn>;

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

    addMessageListener = vi.fn();
    removeMessageListener = vi.fn();

    vi.stubGlobal('chrome', {
      bookmarks: {
        getTree: vi.fn(async () => sampleTree),
        update: vi.fn(async () => ({})),
        move: vi.fn(async () => ({})),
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
        onMessage: {
          addListener: addMessageListener,
          removeListener: removeMessageListener,
        },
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

  it('does not re-bind runtime.onMessage or window listeners when opening and closing modal', async () => {
    await act(async () => {
      root.render(<SidePanelApp />);
    });
    await flushMicrotasks();

    const initialAddCalls = addMessageListener.mock.calls.length;
    expect(initialAddCalls).toBe(1);
    expect(removeMessageListener).not.toHaveBeenCalled();

    const editBtn = container.querySelector('button[title="编辑"]') as HTMLButtonElement;
    await act(async () => {
      editBtn.click();
    });
    await flushMicrotasks();

    const cancelBtn = Array.from(container.querySelectorAll('form button')).find(
      (b) => b.textContent === '取消',
    ) as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });
    await flushMicrotasks();

    expect(addMessageListener).toHaveBeenCalledTimes(1);
    expect(removeMessageListener).not.toHaveBeenCalled();
  });
});
